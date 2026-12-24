/**
 * An EKG file opened with the lanes. It is read on this computer and never
 * uploaded: the page streams it once for an outline and a heart rate, then
 * reads only the seconds on screen (@intake/recordings).
 *
 * One object holds the open file. The page subscribes to its state, which is
 * replaced and never changed in place.
 */
import type {
  Answers,
  BeatSet,
  Channel,
  Clock,
  Marker,
  OpenRecording,
  Outcome,
  Overview,
  RecordingInfo,
} from "@intake/recordings";
import type * as EkgLibrary from "@/components/shared-record/ekg-library";
import { offsetMs, plural } from "@/components/shared-record/time";

type Library = typeof EkgLibrary;
type Questions = Extract<Outcome<OpenRecording>, { status: "questions" }>;

/** A mark from the file: a button press, a rhythm note, a comment. */
export interface EkgMark {
  id: string;
  sec: number;
  /** Unix ms, once the clock is known. */
  at: number;
  until: number | null;
  title: string;
  detail: string;
  marker: Marker;
}

/** The start put right by hand (`mark: null`), or a mark matched to a log entry. */
interface Fix {
  mark: string | null;
  sec: number;
  at: number;
}

/** Samples of one uninterrupted stretch around its middle. */
export interface Trace {
  startSec: number;
  rate: number;
  z: Float32Array;
}

/** What the chart shows. One at a time: beats a minute, millivolts and movement have no scale in common. */
export type View = "rate" | "lead" | "motion";

/** One thing the recorder wrote, or that follows from it. */
export interface Series {
  /** "rate", "motion", or the id of a lead. */
  id: string;
  name: string;
  kind: View;
  /** The channels it is read from. */
  channels: readonly string[];
}
/** A series once it has been read: lowest and highest per cell, and the height it is drawn to. */
export interface Outline {
  cellSec: number;
  min: Float32Array;
  max: Float32Array;
  height: number;
}

export interface OpenEkg {
  status: "open";
  name: string;
  info: RecordingInfo;
  /** The main lead, with the heart rate filled in from the other leads where it is not clear. */
  overview: Overview;
  series: readonly Series[];
  view: View;
  /** The ids of the leads that are switched on. */
  on: readonly string[];
  /** The outlines read so far, by series id. */
  outlines: Readonly<Record<string, Outline>>;
  marks: readonly EkgMark[];
  beats: readonly BeatSet[];
  /** Null when the file does not say when it was recorded. */
  clock: Clock | null;
  /** Unix ms of the first and last sample. 0 without a clock. */
  from: number;
  to: number;
  fixes: readonly Fix[];
  /** The samples around the window, when zoomed in far enough. */
  raw: { from: number; to: number; traces: Readonly<Record<string, readonly Trace[]>> } | null;
}

export type EkgState =
  | { status: "none"; problem: string | null }
  | { status: "reading"; name: string; progress: number }
  | { status: "asking"; name: string; ask: Questions }
  | OpenEkg;

const UNREADABLE = "This file could not be read. Check that it copied completely and try again.";
const LOST = "The EKG file can no longer be read. Open it again.";

const KINDS: Record<Marker["kind"], string> = {
  button: "Button pressed",
  rhythm: "Rhythm",
  comment: "Note",
  noise: "Noise",
  pacing: "Pacing",
  wave: "Mark",
  other: "Mark",
};
/** A page with thousands of marks would be slow. Button presses always stay. */
const MOST_MARKS = 1500;
/** An entry in the log is only exact to the minute. */
const MATCH_WITHIN_SEC = 60;

export function toMarks(markers: readonly Marker[]): EkgMark[] {
  const shown = markers.filter((m) => m.kind !== "wave");
  return [...shown.filter((m) => m.kind === "button"), ...shown.filter((m) => m.kind !== "button")]
    .slice(0, MOST_MARKS)
    .sort((a, b) => a.atSec - b.atSec)
    .map((marker, i) => {
      const kind = KINDS[marker.kind];
      const [title, detail] = marker.kind === "button" ? [kind, marker.text] : [marker.text || kind, marker.text ? kind : ""];
      return { id: `ekg-${i}`, sec: marker.atSec, at: 0, until: null, title, detail, marker };
    });
}

export const VIEWS: Record<View, string> = { rate: "Heart rate", lead: "EKG", motion: "Movement" };

/** With more leads than this each strip is too low to read: the rest starts switched off. */
const LEADS_ON = 3;

export function seriesOf({ channels, mainChannel }: RecordingInfo): { series: Series[]; on: string[] } {
  const leads = channels.filter((c) => c.kind === "ecg").sort((a, b) => Number(b.id === mainChannel) - Number(a.id === mainChannel));
  const motion = channels.filter((c) => c.kind === "motion").map((c) => c.id);
  const calculated = (c: Channel) => c.origin === "derived" || c.origin === "rebuilt";
  const series: Series[] = [
    { id: "rate", name: VIEWS.rate, kind: "rate", channels: [] },
    ...leads.map((c): Series => ({
      id: `lead ${c.id}`,
      name: `${c.label || c.id}${calculated(c) ? " (calculated)" : ""}`,
      kind: "lead",
      channels: [c.id],
    })),
    ...(motion.length ? [{ id: "motion", name: VIEWS.motion, kind: "motion", channels: motion } as const] : []),
  ];
  const first = leads.filter((c) => c.id === mainChannel || !calculated(c)).slice(0, LEADS_ON).map((c) => `lead ${c.id}`);
  return { series, on: first };
}

/** How much the wearer moved: the swing of all directions together, from zero up. */
export function movement(directions: readonly Overview[]): Outline {
  const { cellSec, min } = directions[0]!;
  const max = new Float32Array(min.length).fill(NaN);
  for (let i = 0; i < max.length; i++) {
    let sum = NaN;
    for (const d of directions) {
      const swing = d.max[i]! - d.min[i]!;
      if (!Number.isNaN(swing)) sum = (Number.isNaN(sum) ? 0 : sum) + swing * swing;
    }
    max[i] = Math.sqrt(sum);
  }
  const still = max.map((v) => (Number.isNaN(v) ? NaN : 0));
  return { cellSec, min: still, max, height: usualHeight({ min: still, max }, 0.97) };
}

/** Where the heart rate of one lead is not clear, that of another may be. */
export const fillRate = (rate: Float32Array, other: Float32Array): Float32Array =>
  rate.map((v, i) => (Number.isNaN(v) ? (other[i] ?? NaN) : v));

/** The height of a usual beat: tall cells, without the few that are only noise. */
function usualHeight({ min, max }: Pick<Overview, "min" | "max">, share = 0.93): number {
  const tall: number[] = [];
  const step = Math.max(1, Math.ceil(min.length / 20_000));
  for (let i = 0; i < min.length; i += step) {
    const v = max[i]! - min[i]!;
    if (!Number.isNaN(v)) tall.push(v);
  }
  tall.sort((a, b) => a - b);
  return tall[Math.floor(tall.length * share)] || 1000;
}

/** Heart rate at a moment: null outside the recording, 0 where it is not clear. */
export function heartRateAt(ekg: OpenEkg, t: number): number | null {
  if (!ekg.clock) return null;
  const sec = ekg.clock.toElapsed(t);
  const { heartBinSec, heartRate } = ekg.overview;
  const i = Math.floor(sec / heartBinSec);
  if (sec < 0 || sec >= ekg.info.durationSec || i >= heartRate.length) return null;
  return Math.round(heartRate[i]!) || 0;
}

const isOn = (state: EkgState, id: string) => state.status === "open" && state.on.includes(id);
const hasOutline = (state: EkgState, id: string) => state.status === "open" && id in state.outlines;
/** The leads that are switched on, in the order of their buttons. */
export const leadsOn = ({ series, on }: OpenEkg): Series[] => series.filter((s) => s.kind === "lead" && on.includes(s.id));

export class Ekg {
  private state: EkgState = { status: "none", problem: null };
  private readonly listeners = new Set<() => void>();
  private halt: AbortController | null = null;
  private recording: OpenRecording | null = null;
  private library: Library | null = null;
  private files: readonly File[] = [];
  private answers: Answers = {};
  private wanted = 0;
  private filling = false;

  constructor(
    /** The zone the log is read in: a recorder's clock names none. */
    readonly zone: string,
    private readonly loadLibrary: () => Promise<Library> = () => import("@/components/shared-record/ekg-library"),
  ) {}

  readonly get = (): EkgState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private set(state: EkgState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  /** Let go of the file. */
  close(problem: string | null = null): void {
    this.halt?.abort();
    this.recording?.close();
    this.halt = null;
    this.recording = null;
    this.filling = false;
    if (this.state.status !== "none" || this.state.problem !== problem) this.set({ status: "none", problem });
  }

  async open(files: readonly File[], answers: Answers = {}): Promise<void> {
    if (!files.length) return;
    this.close();
    const halt = (this.halt = new AbortController());
    this.files = files;
    this.answers = answers;
    const name = files.length > 1 ? plural(files.length, "file") : files[0]!.name;
    const stale = () => this.halt !== halt;
    this.set({ status: "reading", name, progress: 0 });
    try {
      const library = (this.library ??= await this.loadLibrary());
      const got = await library.openInBackground(files, "ecg", answers);
      if (stale()) {
        if (got.status === "ready") got.recording.close();
        return;
      }
      if (got.status === "questions") return this.set({ status: "asking", name, ask: got });
      if (got.status !== "ready") return this.close(got.text);
      const recording = (this.recording = got.recording);
      const progress = (part: number) => {
        if (!stale()) this.set({ status: "reading", name, progress: part });
      };
      const overview = await recording.overview(recording.info.mainChannel, { progress, signal: halt.signal });
      if (stale()) return;
      const { markers, beatSets } = await recording.marks({ signal: halt.signal });
      if (stale()) return;
      this.set(
        this.timed({
          status: "open",
          name,
          info: recording.info,
          overview,
          ...seriesOf(recording.info),
          view: "rate",
          outlines: { [`lead ${overview.channel}`]: { ...overview, height: usualHeight(overview) } },
          marks: toMarks(markers),
          beats: beatSets,
          clock: null,
          from: 0,
          to: 0,
          fixes: [],
          raw: null,
        }),
      );
      void this.fill();
    } catch (error) {
      if (stale()) return;
      console.warn("[ekg]", error);
      this.close(UNREADABLE);
    }
  }

  /** Try again with what the person said about the file. */
  answer(more: Answers): Promise<void> {
    return this.open(this.files, { ...this.answers, ...more });
  }

  show(view: View): void {
    if (this.state.status === "open") this.set({ ...this.state, view });
  }

  /** Switch a lead on or off. */
  toggle(id: string): void {
    const { state } = this;
    if (state.status !== "open") return;
    this.set({ ...state, on: state.on.includes(id) ? state.on.filter((s) => s !== id) : [...state.on, id] });
    void this.fill();
  }

  /** Reads the leads that are switched on and the movement, one after the other, while the rest can be used. */
  private async fill(): Promise<void> {
    const { recording, halt } = this;
    if (this.filling || !recording || !halt) return;
    this.filling = true;
    const missing = () =>
      this.state.status === "open" ? this.state.series.find((s) => (s.kind === "motion" || isOn(this.state, s.id)) && !hasOutline(this.state, s.id)) : undefined;
    try {
      for (let next = missing(); next; next = missing()) {
        const read: Overview[] = [];
        for (const channel of next.channels) read.push(await recording.overview(channel, { signal: halt.signal }));
        const now = this.state;
        if (this.halt !== halt || now.status !== "open") return;
        const [first] = read;
        const outline = next.kind === "motion" ? movement(read) : { ...first!, height: usualHeight(first!) };
        const overview =
          next.kind === "lead" ? { ...now.overview, heartRate: fillRate(now.overview.heartRate, first!.heartRate) } : now.overview;
        this.set({ ...now, overview, outlines: { ...now.outlines, [next.id]: outline } });
      }
    } catch {
      if (this.halt === halt) this.close(LOST);
    } finally {
      if (this.halt === halt) this.filling = false;
    }
  }

  /** Every time on the page comes from the one clock made here. */
  private timed(open: OpenEkg): OpenEkg {
    const clock = this.library!.makeClock(
      open.info.start,
      this.zone,
      open.fixes.map((f) => ({ elapsedSec: f.sec, at: f.at, withinSec: f.mark ? MATCH_WITHIN_SEC : 1 })),
    );
    if (!clock) return { ...open, clock: null, from: 0, to: 0 };
    return {
      ...open,
      clock,
      from: clock.toTime(0),
      to: clock.toTime(open.info.durationSec),
      marks: open.marks.map((m) => ({
        ...m,
        at: clock.toTime(m.sec),
        until: m.marker.untilSec === null ? null : clock.toTime(m.marker.untilSec),
      })),
    };
  }

  /** The recording started at this moment. */
  startAt(at: number): void {
    if (this.state.status === "open") this.set(this.timed({ ...this.state, fixes: [{ mark: null, sec: 0, at }] }));
  }

  /** Back to the time the file gives. */
  useFileTime(): void {
    if (this.state.status === "open") this.set(this.timed({ ...this.state, fixes: [] }));
  }

  /**
   * This mark and that log entry are the same moment (null: they are not).
   * False when it would put two matched marks in the wrong order.
   */
  match(markId: string, at: number | null): boolean {
    const { state } = this;
    const mark = state.status === "open" && state.marks.find((m) => m.id === markId);
    if (state.status !== "open" || !mark) return false;
    // A start set by hand is only a first guess: a match replaces it.
    const fixes = state.fixes.filter((f) => f.mark !== null && f.mark !== markId);
    if (at !== null) fixes.push({ mark: markId, sec: mark.sec, at });
    try {
      this.set(this.timed({ ...state, fixes }));
      return true;
    } catch {
      return false;
    }
  }

  /** Get the samples around a window of the recording, with room to move. */
  async want(fromSec: number, spanSec: number): Promise<void> {
    const { state, recording, halt } = this;
    if (state.status !== "open" || !recording || !halt) return;
    const leads = leadsOn(state);
    const from = Math.max(0, fromSec - spanSec / 2);
    const to = Math.min(state.info.durationSec, fromSec + spanSec * 1.5);
    if (to <= from || !leads.length) return;
    const n = ++this.wanted;
    try {
      const blocks = await Promise.all(leads.map((l) => recording.read(l.channels[0]!, from, to, halt.signal)));
      const now = this.state;
      if (this.halt !== halt || n !== this.wanted || now.status !== "open") return;
      const { centred } = this.library!;
      const traces = Object.fromEntries(
        leads.map((l, i) => [l.id, blocks[i]!.map((b) => ({ startSec: b.startSec, rate: b.rate, z: centred(b) }))]),
      );
      this.set({ ...now, raw: { from, to, traces } });
    } catch {
      if (this.halt === halt) this.close(LOST);
    }
  }

  /** What to say about how exact the times are, or "". */
  doubt(open: OpenEkg): string {
    if (!open.clock) return "";
    const sec = Math.max(open.clock.uncertaintySec(0), open.clock.uncertaintySec(open.info.durationSec));
    if (sec < 5) return "";
    const why =
      open.clock.basis === "file" || !open.fixes.some((f) => f.mark)
        ? "recorder clocks run a little fast or slow"
        : "log entries are only exact to the minute";
    return `Times on the EKG can be off by up to ${sec < 90 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`}: ${why}.`;
  }
}

/** For the start field: the wall clock of the recording's first sample. */
export const startField = (open: OpenEkg, zone: string): string =>
  open.clock ? new Date(open.from + offsetMs(open.from, zone)).toISOString().slice(0, 19) : "";
