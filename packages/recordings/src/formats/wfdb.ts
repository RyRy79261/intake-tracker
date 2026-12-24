import type { BeatSet, StartTime, Warning } from "../types";
import type { RawChannel, RawMarker, RawRecording, RawRun } from "../raw";
import { beatSet, memoryRun, MissingFiles, moment, NOBODY, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { kindFrom, leadFrom } from "../leads";
import { startTime, validDate, validTime } from "../start";
import { decodeLoosely, latin1, microvoltsPer } from "../text";

/**
 * MIT / WFDB, the format of PhysioNet that some Holter software exports: a small text header (`.hea`), one or more
 * sample files and any number of files with marks. Spec: github.com/wfdb/wfdb-spec.
 */

interface SignalLine {
  file: string; format: number; perFrame: number; skew: number; offset: number;
  gain: number; baseline: number; unit: string; stated: boolean; first: number; label: string;
}
interface Header {
  name: string; rate: number; frames: number; start: StartTime;
  signals: SignalLine[]; segments: { name: string; frames: number }[] | null;
}

const NUM = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?";
const RATE = new RegExp(`^(${NUM})(?:/${NUM}(?:\\(${NUM}\\))?)?$`);
const SIGNAL = /^(\S+)\s+(\d+)(?:x(\d+))?(?::(\d+))?(?:\+(\d+))?(?:\s+(\S+))?(?:\s+(-?\d+))?(?:\s+(-?\d+))?(?:\s+(-?\d+))?(?:\s+(-?\d+))?(?:\s+(-?\d+))?(?:\s+(.*))?$/;
const GAIN = new RegExp(`^(${NUM})(?:\\((-?\\d+)\\))?(?:/(\\S*))?$`);
const FORMATS = new Set([0, 8, 16, 24, 32, 61, 80, 160, 212, 310, 311, 508, 516, 524]);

const last = (path: string) => path.split(/[\\/]/).pop()!;
const base = (path: string) => last(path).toLowerCase();
const stem = (name: string) => name.replace(/\.[^.]*$/, "").toLowerCase();

function parseStart(time: string | undefined, date: string | undefined): StartTime {
  const t = time?.split(":").map(Number) ?? [];
  while (t.length && t.length < 3) t.unshift(0);
  const d = date?.split("/").map(Number) ?? [];
  const decimals = /\.(\d+)$/.exec(time ?? "")?.[1];
  return startTime(
    d.length === 3 ? validDate(d[2]!, d[1]!, d[0]!) : null, // day first
    t.length === 3 ? validTime(t[0]!, t[1]!, t[2]!) : null,
    { resolutionSec: decimals && /[1-9]/.test(decimals) ? 10 ** -decimals.length : 1 },
  );
}

/** Null when the text is not a WFDB header: other makers use the ending `.hea` too. */
export function parseHeader(text: string): Header | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() && !/^\s*#/.test(line));
  const record = lines[0]?.trim().split(/\s+/);
  if (!record || record.length < 2 || !/^\d+$/.test(record[1]!)) return null;
  const [, name = "", segments] = /^(.*?)(?:\/(\d+))?$/.exec(record[0]!) ?? [];
  const rate = record[2] ? Number(RATE.exec(record[2])?.[1] ?? NaN) : 250;
  const frames = Number(record[3] ?? 0);
  if (!(rate > 0) || !(frames >= 0)) return null;
  const header: Header = { name: last(name), rate, frames, start: parseStart(record[4], record[5]), signals: [], segments: null };
  if (segments !== undefined) {
    header.segments = [];
    for (const line of lines.slice(1, 1 + Number(segments))) {
      const [segment, count, ...rest] = line.trim().split(/\s+/);
      if (!segment || !/^\d+$/.test(count ?? "") || rest.length) return null;
      header.segments.push({ name: segment, frames: Number(count) });
    }
    return header.segments.length ? header : null;
  }
  const count = Number(record[1]);
  if (!count || lines.length < 1 + count) return null;
  for (const line of lines.slice(1, 1 + count)) {
    const m = SIGNAL.exec(line.trim());
    if (!m || !FORMATS.has(Number(m[2]))) return null;
    const g = GAIN.exec(m[6] ?? "0");
    if (!g) return null;
    const zero = Number(m[8] ?? 0);
    const gain = Number(g[1]);
    header.signals.push({
      file: m[1]!, format: Number(m[2]), perFrame: Number(m[3] ?? 1) || 1, skew: Number(m[4] ?? 0), offset: Number(m[5] ?? 0),
      gain: gain || 200, stated: gain !== 0, baseline: g[2] === undefined ? zero : Number(g[2]), unit: g[3] || "mV",
      first: Number(m[9] ?? zero), label: (m[12] ?? "").trim(),
    });
  }
  return header;
}

/** Samples and bytes per packed group, and the value that means "no sample". */
const LAYOUT: Record<number, readonly [samples: number, bytes: number, missing: number]> = {
  8: [1, 1, NaN], 16: [1, 2, -32768], 24: [1, 3, -8388608], 32: [1, 4, -2147483648], 61: [1, 2, -32768],
  80: [1, 1, -128], 160: [1, 2, -32768], 212: [2, 3, -2048], 310: [3, 4, -512], 311: [3, 4, -512],
};

function sampleAt(format: number, view: DataView, p: number, k: number): number {
  switch (format) {
    case 8: return view.getInt8(p);
    case 16: return view.getInt16(p, true);
    case 24: return view.getUint16(p, true) | (view.getInt8(p + 2) << 16);
    case 32: return view.getInt32(p, true);
    case 61: return view.getInt16(p, false);
    case 80: return view.getUint8(p) - 128;
    case 160: return view.getUint16(p, true) - 32768;
    case 212: {
      const middle = view.getUint8(p + 1);
      const v = k ? view.getUint8(p + 2) | ((middle & 0xf0) << 4) : view.getUint8(p) | ((middle & 0x0f) << 8);
      return (v << 20) >> 20;
    }
    case 310: {
      const a = view.getUint16(p, true);
      if (k === 0) return ((a >> 1) << 22) >> 22;
      const b = view.getUint16(p + 2, true);
      return ((k === 1 ? b >> 1 : (a >> 11) | ((b >> 11) << 5)) << 22) >> 22;
    }
    default: return ((view.getUint32(p, true) >>> (10 * k)) << 22) >> 22;
  }
}

/** How many whole samples fit in this many bytes. Packed groups can end early. */
function samplesIn(format: number, bytes: number): number {
  const [samples, size] = LAYOUT[format]!;
  const rest = bytes % size;
  const tail = format === 212 ? (rest === 2 ? 1 : 0) : samples === 3 ? Math.max(0, rest - 1) - (rest === 3 ? 1 : 0) : 0;
  return Math.floor(bytes / size) * samples + tail;
}

interface Piece { signal: SignalLine; startSec: number; frames: number; source: Source; at: number; width: number }

function rawRun({ signal, startSec, frames, source, at, width }: Piece, rate: number): RawRun {
  const [group, size, missing] = LAYOUT[signal.format]!;
  const factor = (microvoltsPer(signal.unit) ?? 1) / signal.gain;
  const have = samplesIn(signal.format, Math.max(0, source.size - signal.offset));
  const count = Math.min(frames, Math.floor(have / width)) * signal.perFrame;
  return {
    startSec, count, rate: rate * signal.perFrame,
    async load(from, to) {
      const out = new Float32Array(to - from).fill(NaN);
      const place = (k: number) => Math.floor(k / signal.perFrame) * width + at + (k % signal.perFrame);
      // Samples are packed across leads, so whole groups are read.
      const first = Math.floor(place(from + signal.skew) / group);
      const lastGroup = Math.floor(place(to - 1 + signal.skew) / group) + 1;
      const bytes = await source.bytes(signal.offset + first * size, signal.offset + lastGroup * size);
      const padded = new Uint8Array((lastGroup - first) * size);
      padded.set(bytes);
      const view = new DataView(padded.buffer);
      for (let i = 0; i < out.length; i++) {
        const k = place(from + i + signal.skew);
        if (k >= have) break;
        const v = sampleAt(signal.format, view, (Math.floor(k / group) - first) * size, k % group);
        if (v !== missing) out[i] = (v - signal.baseline) * factor;
      }
      return out;
    },
  };
}

/** Format 8 stores differences, so nothing can be read without everything before it. It is unpacked once. */
async function unpacked(piece: Piece, rate: number): Promise<RawRun> {
  const { signal, source, at, width, frames, startSec } = piece;
  const bytes = await source.view(signal.offset, source.size);
  const n = Math.min(frames, Math.floor(bytes.byteLength / width)) * signal.perFrame;
  const factor = (microvoltsPer(signal.unit) ?? 1) / signal.gain;
  const values = new Float32Array(n).fill(NaN);
  let sum = signal.first;
  const place = (k: number) => Math.floor(k / signal.perFrame) * width + at + (k % signal.perFrame);
  for (let k = 0; k < n + signal.skew; k++) {
    if (place(k) >= bytes.byteLength) break;
    sum += bytes.getInt8(place(k));
    if (k >= signal.skew) values[k - signal.skew] = (sum - signal.baseline) * factor;
  }
  return memoryRun(values, startSec, rate * signal.perFrame);
}

const SYMBOLS: Record<number, string> = {
  1: "N", 2: "L", 3: "R", 4: "a", 5: "V", 6: "F", 7: "J", 8: "A", 9: "S", 10: "E", 11: "j", 12: "/", 13: "Q", 14: "~", 16: "|",
  18: "s", 19: "T", 20: "*", 21: "D", 22: '"', 23: "=", 24: "p", 25: "B", 26: "^", 27: "t", 28: "+", 29: "u", 30: "?", 31: "!",
  32: "[", 33: "]", 34: "e", 35: "n", 36: "@", 37: "x", 38: "f", 39: "(", 40: ")", 41: "r",
};
const BEATS = new Set("NLRaVFJASEj/QB?rfen".split(""));
const WAVES = new Set("ptu()".split(""));
const RHYTHMS: Record<string, string> = {
  N: "Normal rhythm", AFIB: "Atrial fibrillation", AFL: "Atrial flutter", AB: "Atrial bigeminy", B: "Ventricular bigeminy",
  T: "Ventricular trigeminy", BII: "Second-degree block", IVR: "Idioventricular rhythm", NOD: "Nodal rhythm", P: "Paced rhythm",
  PREX: "Pre-excitation", SBR: "Sinus bradycardia", SVTA: "Supraventricular tachycardia", VFL: "Ventricular flutter", VT: "Ventricular tachycardia",
};

interface Note { tick: number; symbol: string; channel: number; aux: string }

/** Null when these bytes are not annotations. The format has no signature, so every rule is checked. */
export function parseAnnotations(bytes: Uint8Array): { notes: Note[]; ticksPerSec: number | null } | null {
  if (bytes.length < 2 || bytes.length % 2) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const notes: Note[] = [];
  let ticksPerSec: number | null = null;
  let tick = 0;
  let channel = 0;
  let current: Note | null = null;
  const done = () => {
    if (!current) return;
    const resolution = /^## time resolution: ([\d.]+)/.exec(current.aux);
    if (resolution) ticksPerSec = Number(resolution[1]);
    if (!(current.tick === 0 && current.symbol === '"' && current.aux.startsWith("##"))) notes.push(current);
    current = null;
  };
  for (let p = 0; p + 2 <= bytes.length; ) {
    const word = view.getUint16(p, true);
    p += 2;
    const code = word >> 10;
    const low = word & 0x3ff;
    if (!word) { done(); return p === bytes.length || bytes.subarray(p).every((b) => !b) ? { notes, ticksPerSec } : null; }
    if (code === 59) {
      if (p + 4 > bytes.length) return null;
      done();
      tick += (view.getInt16(p, true) << 16) | view.getUint16(p + 2, true);
      p += 4;
    } else if (code === 63) {
      if (!current || p + low > bytes.length) return null;
      current.aux = decodeLoosely(bytes.subarray(p, p + low)).replace(/[\0-\x1f]/g, "").trim();
      p += low + (low & 1);
    } else if (code === 62) { channel = (low << 24) >> 24; if (current) current.channel = channel; }
    else if (code === 60 || code === 61) { /* number and subtype: not shown */ }
    else if (code > 49) return null;
    else {
      done();
      tick += low;
      if (code) current = { tick, symbol: SYMBOLS[code] ?? `#${code}`, channel, aux: "" };
    }
  }
  return null; // no end mark: cut off, or something else
}

/** One lead of the record line up, whatever the segments call it. */
interface Assembled { channels: RawChannel[]; used: Source[]; warnings: Warning[] }

async function assemble(header: Header, headerSource: Source, find: (name: string) => Source | undefined): Promise<Assembled> {
  const warnings: Warning[] = [];
  const used = new Set<Source>([headerSource]);
  const pieces = new Map<string, { model: SignalLine; runs: RawRun[] }>();
  const missing: string[] = [];
  const lost: string[] = [];
  let shorter = false;

  const add = async (part: Header, startSec: number, frames: number, byIndex: boolean) => {
    const widths = new Map<string, number>();
    const spots = part.signals.map((signal) => {
      const at = widths.get(signal.file) ?? 0;
      widths.set(signal.file, at + signal.perFrame);
      return at;
    });
    for (const [i, signal] of part.signals.entries()) {
      const key = byIndex || !signal.label ? `${i}` : signal.label;
      const entry = pieces.get(key) ?? { model: signal, runs: [] };
      pieces.set(key, entry);
      if (!signal.format) continue; // stored nowhere: this lead was not recorded here
      if (signal.format > 500) {
        throw new Refusal("flac", "This recording is packed with FLAC, which cannot be read here yet. Ask for it as EDF, or as MIT format 16.");
      }
      const source = find(signal.file);
      if (!source) { missing.push(last(signal.file)); continue; }
      used.add(source);
      const width = widths.get(signal.file)!;
      const total = Math.floor(samplesIn(signal.format, source.size - signal.offset) / width);
      const length = frames || part.frames || total;
      if (total < length) shorter = true;
      const piece: Piece = { signal, startSec, frames: length, source, at: spots[i]!, width };
      entry.runs.push(signal.format === 8 ? await unpacked(piece, header.rate) : rawRun(piece, header.rate));
    }
  };

  if (header.segments) {
    const variable = header.segments[0]!.frames === 0;
    let frame = 0;
    for (const segment of header.segments) {
      if (segment.name !== "~") {
        const source = find(`${segment.name}.hea`);
        const part = source && parseHeader(latin1(await source.bytes(0, 1 << 20)));
        if (!source || !part) lost.push(segment.name);
        else {
          used.add(source);
          await add(part, frame / header.rate, segment.frames, !variable);
        }
      }
      frame += segment.frames;
    }
    missing.push(...lost.map((name) => `${name}.hea`));
  } else await add(header, 0, header.frames, true);

  const names = [...new Set(missing)];
  if (![...pieces.values()].some((piece) => piece.runs.length)) {
    const list = names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(" and ");
    throw new MissingFiles(`${headerSource.name} needs ${list}. Choose all of them together.`, names);
  }
  if (names.length) warnings.push({ code: "files-missing", text: `${names.length} ${names.length === 1 ? "file is" : "files are"} missing (${names.slice(0, 3).join(", ")}${names.length > 3 ? ", …" : ""}). Those stretches are left empty.` });
  if (shorter) warnings.push({ code: "cut-off", text: "A sample file is shorter than the header says. The end of the recording is missing." });

  const channels = [...pieces.entries()].map(([key, { model, runs }]): RawChannel => {
    const label = model.label || `Lead ${Number(key) + 1}`;
    const micro = microvoltsPer(model.unit);
    let kind = kindFrom(label);
    if (kind === "unsure") kind = micro !== null && header.rate * model.perFrame >= 50 ? "ecg" : "other";
    return {
      label, kind, lead: kind === "ecg" ? leadFrom(label) : null, unit: micro === null ? model.unit : "uV",
      scale: model.stated ? "stated" : "assumed", origin: "stored", runs,
    };
  });
  if (channels.some((c) => c.kind === "ecg" && c.scale === "assumed")) {
    warnings.push({ code: "assumed-scale", text: "The file does not say how tall one millivolt is. The usual 200 steps were assumed." });
  }
  return { channels, used: [...used], warnings };
}

function sortNotes(notes: readonly Note[], perSec: number, name: string): { markers: RawMarker[]; beats: BeatSet[] } {
  const ordered = [...notes].sort((a, b) => a.tick - b.tick);
  const beats: { atSec: number; code: string }[] = [];
  const markers: RawMarker[] = [];
  let rhythm = -1;
  let noise = -1;
  const close = (i: number, atSec: number) => { if (i >= 0) markers[i] = { ...markers[i]!, untilSec: atSec }; };
  for (const { tick, symbol, aux } of ordered) {
    const atSec = tick / perSec;
    const stored = `${name}, ${tick}`;
    if (BEATS.has(symbol)) beats.push({ atSec, code: symbol });
    if (symbol === "+") {
      // A rhythm lasts until the next one is named.
      close(rhythm, atSec);
      const code = aux.replace(/^\(/, "");
      rhythm = markers.length;
      markers.push(moment("rhythm", atSec, RHYTHMS[code] ?? code, stored));
    } else if (symbol === "~") {
      close(noise, atSec);
      noise = markers.length;
      markers.push(moment("noise", atSec, aux || "Signal quality changes", stored));
    } else if (symbol === "[" || symbol === "]") markers.push(moment("rhythm", atSec, symbol === "[" ? "Ventricular flutter or fibrillation starts" : "Ventricular flutter or fibrillation ends", stored));
    else if (symbol === "|" || symbol === "x" || symbol === "!") markers.push(moment("other", atSec, symbol === "|" ? "Looks like a beat but is not" : symbol === "x" ? "Blocked beat" : "Flutter wave", stored));
    else if (!BEATS.has(symbol) && !WAVES.has(symbol) ) markers.push(moment("comment", atSec, aux || `Mark ${symbol}`, stored));
    else if (aux) markers.push(moment("comment", atSec, aux, stored));
  }
  return { markers, beats: beats.length ? [beatSet(name, beats)] : [] };
}

export const wfdb: Reader = {
  claims: (head, source) => source.size < 1 << 22 && !head.subarray(0, 512).includes(0) && parseHeader(latin1(head)) !== null || (/\.hea$/i.test(source.name) && parseHeader(latin1(head)) !== null),
  async open(source, { all }) {
    const header = parseHeader(latin1(await source.bytes(0, 1 << 22)))!;
    const own = stem(source.name);
    for (const other of all) {
      if (other === source || !/\.hea$/i.test(other.name)) continue;
      const master = parseHeader(latin1(await other.bytes(0, 1 << 20)));
      if (master?.segments?.some((segment) => base(segment.name) === own)) return []; // a part of another record
    }
    const find = (name: string) => {
      const wanted = last(name);
      return all.find((s) => s.name === wanted) ?? all.find((s) => s.name.toLowerCase() === wanted.toLowerCase());
    };
    const { channels, used, warnings } = await assemble(header, source, find);
    if (!channels.some((c) => c.kind === "ecg")) throw new Refusal("no-ecg", `There is no EKG in this recording. It holds: ${channels.map((c) => c.label).join(", ")}.`);
    const markers: RawMarker[] = [];
    const beatSets: BeatSet[] = [];
    for (const file of all) {
      if (used.includes(file) || stem(file.name) !== own || /\.(hea|dat)$/i.test(file.name) || file.size > 1 << 26) continue;
      const found = parseAnnotations(await file.bytes(0, file.size));
      if (!found) continue;
      used.push(file);
      const sorted = sortNotes(found.notes, found.ticksPerSec ?? header.rate, file.name);
      markers.push(...sorted.markers);
      beatSets.push(...sorted.beats);
    }
    const raw: RawRecording = {
      name: header.name, format: "wfdb", formatName: "MIT (WFDB)", device: null, start: header.start, channels,
      canShowGaps: header.segments !== null, buttonSupport: "unknown", markers, beatSets, warnings, person: NOBODY, sources: used,
    };
    return [raw];
  },
};
