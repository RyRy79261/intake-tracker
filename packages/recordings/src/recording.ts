import type { Block, Channel, DataType, Marker, Marks, OpenRecording, Overview, RecordingInfo, Run, Warning } from "./types";
import { Refusal, type RawChannel, type RawMarker, type RawRecording, type RawRun } from "./raw";
import { fingerprint } from "./source";
import { HeartFinder, HEART_BIN_SEC } from "./heart";
import { mainLead, withDerivedLeads } from "./leads";
import { shiftStart } from "./start";

const CELL_SEC = 0.2;
const CHUNK = 1 << 18;
const MOST_AT_ONCE = 1 << 25;
/** A signal at the end of the converter's range for longer than this is a loose electrode, not a tall beat. */
const RAIL_SEC = 0.1;
/** The baseline follows slow wandering but not a beat. */
const BASELINE_SEC = 0.6;

const endOf = (run: Run) => run.startSec + run.count / run.rate;

/** Loads samples and blanks the stretches where the converter sat at its limit. */
async function load(channel: RawChannel, run: RawRun, from: number, to: number): Promise<Float32Array> {
  const { rails } = channel;
  if (!rails) return run.load(from, to);
  const least = Math.max(3, Math.round(RAIL_SEC * run.rate));
  const a = Math.max(0, from - least);
  const values = await run.load(a, Math.min(run.count, to + least));
  const slack = Math.abs(rails.high - rails.low) * 1e-6;
  for (const [low, high] of [[-Infinity, rails.low + slack], [rails.high - slack, Infinity]] as const) {
    for (let i = 0, since = -1; i <= values.length; i++) {
      const stuck = i < values.length && values[i]! >= low && values[i]! <= high;
      if (stuck && since < 0) since = i;
      if (!stuck && since >= 0) {
        if (i - since >= least) values.fill(NaN, since, i);
        since = -1;
      }
    }
  }
  return values.subarray(from - a, to - a);
}

/** The outline and the heart rate of one lead, fed one uninterrupted stretch after the other. */
class Outline {
  readonly min: Float32Array;
  readonly max: Float32Array;
  private readonly heart: HeartFinder;
  private good = 0;
  private base = NaN;
  private at = 0;
  private startSec = 0;
  private rate = 1;
  private broken = true;

  constructor(private readonly durationSec: number) {
    const cells = Math.max(1, Math.ceil(durationSec / CELL_SEC - 1e-9));
    this.min = new Float32Array(cells).fill(NaN);
    this.max = new Float32Array(cells).fill(NaN);
    this.heart = new HeartFinder(durationSec);
  }

  begin(startSec: number, rate: number): void {
    this.startSec = startSec;
    this.rate = rate;
    this.at = 0;
    this.broken = true;
  }

  push(values: Float32Array): void {
    const { min, max, heart, rate, startSec } = this;
    const follow = 1 / (BASELINE_SEC * rate);
    const last = min.length - 1;
    let { base, at } = this;
    let good = 0;
    for (let i = 0; i < values.length; i++, at++) {
      const x = values[i]!;
      if (x !== x) { this.broken = true; continue; }
      if (this.broken) {
        this.broken = false;
        base = x;
        heart.begin(startSec + at / rate, rate);
      }
      good++;
      base += (x - base) * follow;
      const z = x - base;
      const cell = Math.min(last, Math.floor((startSec + at / rate) / CELL_SEC + 1e-9));
      if (!(min[cell]! <= z)) min[cell] = z;
      if (!(max[cell]! >= z)) max[cell] = z;
      heart.push(x);
    }
    this.good += good / rate;
    this.base = base;
    this.at = at;
  }

  finish(channel: string): Overview {
    const { beatsSec, heartRate } = this.heart.finish();
    return {
      channel, cellSec: CELL_SEC, min: this.min, max: this.max, heartBinSec: HEART_BIN_SEC, heartRate, beatsSec,
      lostSec: Math.max(0, this.durationSec - this.good),
    };
  }
}

/** Moves everything so that the first sample of any channel lies at zero, and leaves out channels without samples. */
function fromFirstSample(raw: RawRecording): RawRecording {
  const channels = raw.channels.filter((c) => c.runs.some((run) => run.count > 0));
  const first = Math.min(...channels.flatMap((c) => c.runs.filter((run) => run.count).map((run) => run.startSec)));
  if (!Number.isFinite(first) || first === 0) return { ...raw, channels };
  const moveRun = (run: RawRun): RawRun => ({ startSec: run.startSec - first, count: run.count, rate: run.rate, load: (from, to) => run.load(from, to) });
  const moveMark = (mark: RawMarker): RawMarker => ({ ...mark, atSec: mark.atSec - first, untilSec: mark.untilSec === null ? null : mark.untilSec - first });
  const { marksIn, tidyMarks } = raw;
  return {
    ...raw,
    channels: channels.map((c) => ({ ...c, runs: c.runs.map(moveRun) })),
    start: shiftStart(raw.start, first),
    markers: raw.markers.map(moveMark),
    beatSets: raw.beatSets.map((set) => ({ ...set, atSec: set.atSec.map((t) => t - first) })),
    ...(marksIn && { marksIn: async (from: number, to: number) => (await marksIn(from + first, to + first)).map(moveMark) }),
    ...(tidyMarks && { tidyMarks }),
  };
}

function uniqueIds(channels: readonly RawChannel[]): string[] {
  const seen = new Map<string, number>();
  return channels.map(({ label }) => {
    const name = label || "unnamed";
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : `${name} #${n}`;
  });
}

export async function finish(reader: RawRecording, type: DataType, more: readonly Warning[] = []): Promise<OpenRecording> {
  const moved = fromFirstSample({ ...reader, channels: withDerivedLeads(reader.channels) });
  const raw = { ...moved, channels: moved.channels.map((c) => ({ ...c, runs: c.runs.filter((run) => run.count > 0).sort((a, b) => a.startSec - b.startSec) })) };
  const ids = uniqueIds(raw.channels);
  const main = mainLead(raw.channels);
  if (!main) throw new Refusal("no-ecg", "There is no usable EKG in this file.");
  const durationSec = Math.max(...raw.channels.flatMap((c) => c.runs.map(endOf)));
  const info: RecordingInfo = {
    type,
    format: raw.format,
    formatName: raw.formatName,
    device: raw.device,
    files: raw.sources.map((s) => s.name),
    fingerprint: await fingerprint(raw.sources),
    start: raw.start,
    durationSec,
    channels: raw.channels.map((c, i): Channel => ({
      id: ids[i]!, label: c.label, lead: c.lead, kind: c.kind, unit: c.unit, scale: c.scale, origin: c.origin,
      runs: c.runs.map(({ startSec, count, rate }) => ({ startSec, count, rate })),
    })),
    mainChannel: ids[raw.channels.indexOf(main)]!,
    canShowGaps: raw.canShowGaps,
    buttonSupport: raw.buttonSupport,
    warnings: [...raw.warnings, ...more],
    person: raw.person,
  };

  const channelOf = (id: string): RawChannel => {
    const channel = raw.channels[ids.indexOf(id)];
    if (!channel) throw new RangeError(`There is no channel called ${id}.`);
    return channel;
  };
  const named = (mark: RawMarker): Marker => ({ ...mark, channels: mark.channels.flatMap((i) => ids[i] ?? []) });

  let known: Marks | null = null;
  const collect = (found: readonly RawMarker[]): Marks => {
    const all = [...raw.markers, ...found].sort((a, b) => a.atSec - b.atSec);
    const tidy = raw.tidyMarks?.(all, durationSec) ?? { markers: all, beatSets: [] };
    return { markers: tidy.markers.map(named), beatSets: [...raw.beatSets, ...tidy.beatSets] };
  };
  if (!raw.marksIn) known = collect([]);

  /** One pass over a channel in time order, collecting the marks stored in the same bytes on the way. */
  async function pass(channel: RawChannel, each: ((values: Float32Array) => void) | null, begin: (run: RawRun) => void, options: { progress?: (part: number) => void; signal?: AbortSignal }) {
    const total = channel.runs.reduce((sum, run) => sum + run.count, 0);
    const found: RawMarker[] = [];
    const marks = known ? undefined : raw.marksIn;
    let done = 0;
    for (const run of channel.runs) {
      begin(run);
      // The next stretch is fetched while this one is worked on: waiting for the disk is half of the time otherwise.
      let ahead: Promise<Float32Array> | null = null;
      for (let from = 0; from < run.count; from += CHUNK) {
        options.signal?.throwIfAborted();
        const to = Math.min(run.count, from + CHUNK);
        if (each) {
          const values = await (ahead ?? load(channel, run, from, to));
          ahead = to < run.count ? load(channel, run, to, Math.min(run.count, to + CHUNK)) : null;
          ahead?.catch(() => {}); // reported when it is awaited, or not needed any more
          each(values);
        }
        if (marks) found.push(...(await marks(run.startSec + from / run.rate, run.startSec + to / run.rate)));
        done += to - from;
        options.progress?.(done / total);
      }
    }
    known ??= collect(found);
  }

  return {
    info,
    async read(id, fromSec, toSec, signal) {
      const channel = channelOf(id);
      const blocks: Block[] = [];
      let budget = MOST_AT_ONCE;
      for (const run of channel.runs) {
        const from = Math.max(0, Math.ceil((fromSec - run.startSec) * run.rate - 1e-6));
        const to = Math.min(run.count, Math.ceil((toSec - run.startSec) * run.rate - 1e-6));
        if (to <= from) continue;
        if ((budget -= to - from) < 0) throw new RangeError("That is too much to read at once. Use overview() for long stretches.");
        signal?.throwIfAborted();
        blocks.push({ startSec: run.startSec + from / run.rate, rate: run.rate, values: await load(channel, run, from, to) });
      }
      return blocks;
    },
    async overview(id, options = {}) {
      const outline = new Outline(durationSec);
      await pass(channelOf(id), (values) => outline.push(values), (run) => outline.begin(run.startSec, run.rate), options);
      return outline.finish(id);
    },
    async marks(options = {}) {
      if (!known) await pass(main, null, () => {}, options);
      return known!;
    },
    close() {},
  };
}

/** Takes the slow wandering out of a block, the same way the outline does, so both sit on the same line. */
export function centred(block: Block): Float32Array {
  const follow = 1 / (BASELINE_SEC * block.rate);
  let base = NaN;
  // Start from the middle of the first second, so the trace does not slide in from an odd first sample.
  const first = Array.from(block.values.subarray(0, Math.ceil(block.rate))).filter((v) => v === v).sort((a, b) => a - b);
  if (first.length) base = first[first.length >> 1]!;
  return block.values.map((x) => {
    if (x !== x) return NaN;
    if (base !== base) base = x;
    base += (x - base) * follow;
    return x - base;
  });
}
