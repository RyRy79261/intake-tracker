import type { Warning } from "../types";
import type { RawChannel, RawMarker, RawRecording, RawRun } from "../raw";
import { moment, Refusal } from "../raw";
import type { Reader } from "../reader";
import { Source } from "../source";
import { kindFrom, leadFrom } from "../leads";
import { clockMs, compactDateTime, startTime } from "../start";
import { latin1, looseNumber, microvoltsPer, trimmed } from "../text";

/**
 * DICOM waveforms. The headers are walked through a small window and the samples are skipped, so a scan of many
 * gigabytes is turned away after its first few kilobytes and a long EKG opens at once.
 * Standard: dicom.nema.org, part 3 C.10.9 (waveforms), C.10.10 (marks), part 5 (encoding).
 */

const LONG = new Set("OB OD OF OL OV OW SQ SV UC UN UR UT UV".split(" "));
const KNOWN = new Set([..."AE AS AT CS DA DS DT FL FD IS LO LT PN SH SL SS ST TM UI UL US".split(" "), ...LONG]);
/** Sequences to step into when a file does not write types. */
const SEQUENCES = new Set(["54000100", "003a0200", "003a0208", "003a0211", "0040b020", "0040a043", "0040a168", "004008ea"]);
const UNDEFINED = 0xffffffff;
const BIG = 4096;
const WAVEFORM = "1.2.840.10008.5.1.4.1.1.9.";
const MODALITIES: Record<string, string> = { CT: "a CT scan", MR: "an MRI scan", PT: "a PET scan", US: "an ultrasound", CR: "an X-ray", DX: "an X-ray", XA: "an X-ray film", MG: "a mammogram", NM: "a nuclear medicine scan" };

interface Element { tag: string; vr: string; length: number; at: number; items?: Data[]; bytes?: Uint8Array }
type Data = Map<string, Element>;
interface Coding { explicit: boolean; little: boolean }

class Walker {
  private window: Uint8Array = new Uint8Array(0);
  private from = 0;
  private depth = 0;
  constructor(readonly source: Source) {}

  async at(position: number, length: number): Promise<DataView> {
    if (position < this.from || position + length > this.from + this.window.length) {
      this.window = await this.source.bytes(position, position + Math.max(length, 1 << 16));
      this.from = position;
    }
    const start = position - this.from;
    return new DataView(this.window.buffer, this.window.byteOffset + start, Math.max(0, Math.min(length, this.window.length - start)));
  }

  async element(p: number, end: number, { explicit, little }: Coding, stop?: (tag: string) => boolean): Promise<Element | null> {
    if (end - p < 8) return null;
    const v = await this.at(p, Math.min(12, end - p));
    if (v.byteLength < 8) return null;
    const group = v.getUint16(0, little);
    const tag = group.toString(16).padStart(4, "0") + v.getUint16(2, little).toString(16).padStart(4, "0");
    // Before the type is looked at: what follows the first part may be written in another way, or packed.
    if (stop?.(tag)) return null;
    if (group === 0xfffe || !explicit) return { tag, vr: "", length: v.getUint32(4, little), at: p + 8 };
    const vr = String.fromCharCode(v.getUint8(4), v.getUint8(5));
    if (!KNOWN.has(vr)) throw new RangeError(`bad type at ${p}`);
    if (!LONG.has(vr)) return { tag, vr, length: v.getUint16(6, little), at: p + 8 };
    return v.byteLength < 12 ? null : { tag, vr, length: v.getUint32(8, little), at: p + 12 };
  }

  /** Reads elements until `stop` says so or the end. Values over a few kilobytes are only noted. */
  async set(p: number, end: number, coding: Coding, stop?: (tag: string) => boolean): Promise<{ data: Data; next: number }> {
    if (++this.depth > 16) throw new RangeError("nested too deeply");
    const data: Data = new Map();
    while (p < end) {
      const e = await this.element(p, end, coding, stop);
      if (!e) break;
      if (e.tag === "fffee00d") { p = e.at; break; }
      const open = e.length === UNDEFINED;
      if (e.vr === "SQ" || (!e.vr && SEQUENCES.has(e.tag)) || open) {
        const inner = e.vr === "UN" ? { explicit: false, little: true } : coding;
        const last = open ? end : Math.min(end, e.at + e.length);
        e.items = [];
        let q = e.at;
        while (q < last) {
          const item = await this.element(q, last, inner);
          if (!item) break;
          q = item.at;
          if (item.tag === "fffee0dd") break;
          if (item.tag !== "fffee000") throw new RangeError(`item expected at ${q}`);
          const until = item.length === UNDEFINED ? last : Math.min(last, item.at + item.length);
          const read = await this.set(item.at, until, inner);
          e.items.push(read.data);
          q = item.length === UNDEFINED ? read.next : item.at + item.length;
        }
        p = open ? q : e.at + e.length;
      } else {
        if (e.length <= BIG && e.at + e.length <= end) { const v = await this.at(e.at, e.length); e.bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice(); }
        p = e.at + e.length;
      }
      data.set(e.tag, e);
    }
    this.depth--;
    return { data, next: p };
  }
}

const textOf = (d: Data | undefined, tag: string) => { const b = d?.get(tag)?.bytes; return b ? trimmed(latin1(b)) : ""; };
const numberOf = (d: Data | undefined, tag: string) => looseNumber(textOf(d, tag).split("\\")[0] ?? "");
const itemOf = (d: Data | undefined, tag: string) => d?.get(tag)?.items?.[0];
function integers(d: Data | undefined, tag: string, size: 2 | 4, little: boolean): number[] {
  const b = d?.get(tag)?.bytes;
  if (!b) return [];
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return Array.from({ length: Math.floor(b.length / size) }, (_, i) => (size === 2 ? v.getUint16(i * 2, little) : v.getUint32(i * 4, little)));
}

/** Where the data begins and how it is written. Some machines leave out the preamble or the whole first part. */
async function begin(source: Source): Promise<{ at: number; coding: Coding; syntax: string; kind: string } | null> {
  const w = new Walker(source);
  const head = await source.bytes(0, 132);
  let at = latin1(head.subarray(128, 132)) === "DICM" ? 132 : 0;
  const v = await w.at(at, 8);
  if (v.byteLength < 8) return null;
  let syntax = "";
  let kind = "";
  if (v.getUint16(0, true) === 2) {
    const meta = await w.set(at, source.size, { explicit: true, little: true }, (tag) => !tag.startsWith("0002"));
    syntax = textOf(meta.data, "00020010");
    kind = textOf(meta.data, "00020002");
    at = meta.next;
    if (syntax) return { at, syntax, kind, coding: { explicit: syntax !== "1.2.840.10008.1.2", little: syntax !== "1.2.840.10008.1.2.2" } };
  }
  const first = await w.at(at, 8);
  if (first.byteLength < 8) return null;
  const little = first.getUint16(0, true) === 8;
  if (!little && first.getUint16(0, false) !== 8) return null;
  return { at, syntax, kind, coding: { little, explicit: KNOWN.has(String.fromCharCode(first.getUint8(4), first.getUint8(5))) } };
}

function claims(head: Uint8Array): boolean {
  if (latin1(head.subarray(128, 132)) === "DICM") return true;
  // Without the preamble, it has to begin like a data set: group 2 or 8, a plausible element and type or length.
  if (head.length < 16) return false;
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const typed = KNOWN.has(String.fromCharCode(head[4]!, head[5]!));
  if (v.getUint16(0, true) === 2) return typed && v.getUint16(2, true) <= 0x16;
  if (v.getUint16(0, true) === 8) return v.getUint16(2, true) <= 0x18 && (typed || v.getUint32(4, true) <= 64);
  return v.getUint16(0, false) === 8 && v.getUint16(2, false) <= 0x18 && typed;
}

async function inflate(source: Source, from: number): Promise<Source> {
  const stream = source.stream(from).pipeThrough(new DecompressionStream("deflate-raw"));
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      if ((size += value.length) > 1 << 30) throw new Refusal("too-big", "This packed DICOM file is too big to open here. Export it without compression.");
    }
  } catch (error) {
    if (error instanceof Refusal || !parts.length) throw error; // a cut-off file still gives its first part
  }
  const blob = new Blob(parts);
  return new Source({ name: source.name, size: blob.size, slice: (a, b) => blob.slice(a, b) });
}

function turnAway(kind: string, modality: string): Refusal {
  const k = kind.startsWith(WAVEFORM) ? kind.slice(WAVEFORM.length) : null;
  if (k !== null) {
    const what = /^7\./.test(k) ? "a brain-wave or muscle recording" : /^4\./.test(k) ? "a sound recording" : /^5\./.test(k) ? "a pulse recording" : /^6\./.test(k) ? "a breathing recording" : "another kind of recording";
    return new Refusal("other-signal", `This DICOM file is ${what}, not an EKG.`);
  }
  if (/\.104\.\d+$/.test(kind)) return new Refusal("report", "This DICOM file is a report (a PDF), not the recording itself. Ask for the raw recording as EDF, or for a DICOM waveform export.");
  if (/^1\.2\.840\.10008\.1\.3\.10$/.test(kind)) return new Refusal("disc-index", "This is the index of a disc. Choose the whole folder, or the EKG files in it.");
  if (/\.1\.1\.88\./.test(kind)) return new Refusal("report", "This DICOM file is a written report, not a recording.");
  if (MODALITIES[modality]) return new Refusal("picture", `This is ${MODALITIES[modality]}, not an EKG.`);
  return new Refusal("picture", "This DICOM file holds a picture, not an EKG recording. Ask for the raw recording as EDF, or for a DICOM waveform export.");
}

const TYPES: Record<string, readonly [size: number, get: (v: DataView, at: number, little: boolean) => number]> = {
  SB: [1, (v, at) => v.getInt8(at)], UB: [1, (v, at) => v.getUint8(at)],
  SS: [2, (v, at, l) => v.getInt16(at, l)], US: [2, (v, at, l) => v.getUint16(at, l)],
  SL: [4, (v, at, l) => v.getInt32(at, l)], UL: [4, (v, at, l) => v.getUint32(at, l)],
};

interface Group { index: number; original: boolean; startSec: number; count: number; rate: number; trigger: number; stated: boolean; channels: RawChannel[] }

function readGroup(g: Data, index: number, source: Source, little: boolean, warnings: Warning[]): Group | null {
  const width = integers(g, "003a0005", 2, little)[0] ?? 0;
  const declared = integers(g, "003a0010", 4, little)[0] ?? 0;
  const rate = numberOf(g, "003a001a");
  const data = g.get("54001010");
  const type = TYPES[textOf(g, "54001006")];
  if (!width || !data || !(rate > 0)) return null;
  if (!type) { warnings.push({ code: "left-out", text: "Part of this file uses a sound encoding and was left out." }); return null; }
  const [size, get] = type;
  const frame = size * width;
  const length = data.length === UNDEFINED ? source.size - data.at : data.length;
  const count = Math.min(declared || Infinity, Math.floor(Math.min(length, source.size - data.at) / frame));
  if (count < declared) warnings.push({ code: "cut-off", text: `The file is cut off: ${Math.round((1 - count / declared) * 100) || "less than 1"} % of the recording is missing at the end.` });
  if (count < 1) return null;
  const pad = g.get("5400100a")?.bytes;
  const padding = pad && pad.length >= size ? get(new DataView(pad.buffer, pad.byteOffset, pad.byteLength), 0, little) : null;
  const offset = numberOf(g, "00181068") / 1000;
  const startSec = offset || 0;

  const channels = (g.get("003a0200")?.items ?? []).slice(0, width).map((c, k): RawChannel => {
    const code = itemOf(c, "003a0208");
    const name = textOf(code, "00080104") || textOf(c, "003a0203") || textOf(code, "00080100") || `Lead ${k + 1}`;
    const coded = /^5\.6\.3-9-(\d+)$/.exec(textOf(code, "00080100"))?.[1];
    const lead = leadFrom(name) ?? leadFrom(textOf(c, "003a0203")) ?? (coded === "1" ? "I" : coded === "2" ? "II" : null);
    const sensitivity = numberOf(c, "003a0210");
    const unit = textOf(itemOf(c, "003a0211"), "00080100");
    const micro = microvoltsPer(unit);
    const factor = micro ?? 1;
    const known = Number.isFinite(sensitivity) && micro !== null;
    const gain = (Number.isFinite(sensitivity) ? sensitivity : 1) * (numberOf(c, "003a0212") || 1) * factor;
    // The baseline is already in the unit of the channel. Several readers get this wrong.
    const zero = (numberOf(c, "003a0213") || 0) * factor;
    const skew = numberOf(c, "003a0214") || (numberOf(c, "003a0215") || 0) / rate;
    const kind = kindFrom(name);
    const run: RawRun = {
      startSec: startSec + skew, count, rate,
      async load(from, to) {
        const v = await source.view(data.at + from * frame, data.at + to * frame);
        const out = new Float32Array(to - from);
        for (let i = 0, p = k * size; i < out.length; i++, p += frame) {
          const x = get(v, p, little);
          out[i] = x === padding ? NaN : x * gain + zero;
        }
        return out;
      },
    };
    return { label: lead ?? name, lead, kind: lead ? "ecg" : kind === "unsure" ? (micro !== null ? "ecg" : "other") : kind, unit: micro === null ? unit : "uV", scale: known ? "stated" : "unknown", origin: "stored", runs: [run] };
  });
  return { index, original: textOf(g, "003a0004") !== "DERIVED", startSec, count, rate, stated: Number.isFinite(offset), trigger: integers(g, "0018106e", 4, little)[0] ?? 0, channels };
}

function readMarks(data: Data, groups: readonly Group[], channelAt: (group: number, channel: number) => number, startMs: number | null, little: boolean, warnings: Warning[]): RawMarker[] {
  const byGroup = new Map(groups.map((g) => [g.index, g]));
  const markers: { mark: RawMarker; group: Group; positions: number[] }[] = [];
  let outside = 0;
  for (const a of data.get("0040b020")?.items ?? []) {
    const named = itemOf(a, "0040a043");
    const words = textOf(a, "00700006") || textOf(named, "00080104");
    const value = textOf(itemOf(a, "0040a168"), "00080104");
    const text = [words, value].filter(Boolean).join(": ");
    const refs = integers(a, "0040a0b0", 2, little);
    const group = byGroup.get(refs[0] ?? 1);
    const type = textOf(a, "0040a130");
    if (!group || !type) continue; // about the whole recording: a statement, not a moment
    const positions = integers(a, "0040a132", 4, little);
    const seconds = positions.length ? positions.map((p) => (p - 1) / group.rate) // counted from 1
      : textOf(a, "0040a138") ? textOf(a, "0040a138").split("\\").map(looseNumber)
      : textOf(a, "0040a13a").split("\\").flatMap((t) => { const s = compactDateTime(t); return s.date && s.time && startMs !== null ? [(clockMs(s.date, s.time) - startMs) / 1000 - group.startSec] : []; });
    const channels = refs.flatMap((_, i) => (i % 2 || !refs[i + 1] ? [] : [channelAt(refs[i]!, refs[i + 1]!)])).filter((i) => i >= 0);
    const kind = /pac(ing|emaker)/i.test(words) ? "pacing" : /button|patient.*(event|marker)|event marker/i.test(words) ? "button" : /fiducial|\b(p|qrs|t|u)[ -]?(wave|onset|offset)|onset|offset/i.test(words) ? "wave" : "comment";
    const length = group.count / group.rate;
    const add = (from: number, to: number | null) => {
      if (!(from >= -1e-6 && from <= length + 1e-6)) { outside++; return; }
      markers.push({ group, positions, mark: moment(kind, group.startSec + from, text, `${type} ${positions.join(" ") || seconds.join(" ")}`, { untilSec: to === null ? null : group.startSec + to, channels, source: kind === "button" ? "patient" : "device" }) });
    };
    if (/SEGMENT$/.test(type)) for (let i = 0; i + 1 < seconds.length; i += 2) add(seconds[i]!, seconds[i + 1]!);
    else if (type === "BEGIN" && seconds.length) add(seconds[0]!, length);
    else if (type === "END" && seconds.length) add(0, seconds[0]!);
    else for (const s of seconds) add(s, null);
  }
  if (outside) warnings.push({ code: "marks-outside", text: `${outside} marks in the file lie outside the recording and were left out.` });

  // A real Mortara file marks its averaged beat first and says those marks belong to the recording. They are the ones
  // up to where positions jump back, and one of them is the averaged beat's own trigger position.
  const trigger = groups.find((g) => !g.original && g.trigger)?.trigger;
  if (trigger) {
    const points = markers.filter((m) => m.group.original && m.positions.length === 1);
    const back = points.findIndex((m, i) => i > 0 && m.positions[0]! < points[i - 1]!.positions[0]!);
    const early = back > 0 ? points.slice(0, back) : [];
    if (early.some((m) => m.positions[0] === trigger)) return markers.filter((m) => m.group.original && !early.includes(m)).map((m) => m.mark);
  }
  return markers.filter((m) => m.group.original).map((m) => m.mark);
}

async function open(file: Source): Promise<RawRecording> {
  const found = await begin(file);
  if (!found) throw new Refusal("damaged", "This DICOM file is damaged, so it cannot be read.");
  const { coding, syntax } = found;
  const deflated = syntax === "1.2.840.10008.1.2.1.99";
  // The kind is at the very front. A picture is turned away before anything big is touched.
  if (!deflated || !found.kind.startsWith(WAVEFORM)) {
    if (deflated) throw turnAway(found.kind, "");
    const gate = await new Walker(file).set(found.at, file.size, coding, (tag) => tag > "00080060");
    const kind = textOf(gate.data, "00080016") || found.kind;
    if (!kind.startsWith(WAVEFORM) || /^[4-7]\./.test(kind.slice(WAVEFORM.length))) throw turnAway(kind, textOf(gate.data, "00080060"));
  }
  const source = deflated ? await inflate(file, found.at) : file;
  const { data } = await new Walker(source).set(deflated ? 0 : found.at, source.size, coding);
  const kind = textOf(data, "00080016") || found.kind;
  const { little } = coding;
  const warnings: Warning[] = [];
  const groups = (data.get("54000100")?.items ?? []).flatMap((g, i) => readGroup(g, i + 1, source, little, warnings) ?? []);
  const originals = groups.filter((g) => g.original);
  const used = originals.length ? originals : groups.slice(0, 1);
  if (used.length > 1 && used.slice(1).some((g) => !g.stated)) {
    warnings.push({ code: "group-times", text: "The leads were recorded in groups, and the file does not say how the groups lie in time. They are drawn as if they started together." });
  }

  const channels: (RawChannel & { runs: RawRun[] })[] = [];
  const places = new Map<string, number>();
  for (const g of used) {
    g.channels.forEach((c, k) => {
      const run = c.runs[0]!;
      const at = channels.findIndex((o) => o.label === c.label && o.unit === c.unit && o.runs.every((r) => r.startSec + r.count / r.rate <= run.startSec + 1e-6));
      if (at >= 0) channels[at]!.runs.push(run);
      else channels.push({ ...c, runs: [run] });
      places.set(`${g.index}/${k + 1}`, at >= 0 ? at : channels.length - 1);
    });
  }
  if (!channels.some((c) => c.kind === "ecg")) throw groups.length ? turnAway(kind, "") : new Refusal("no-ecg", "There is no recording in this DICOM file.");

  let start = compactDateTime(textOf(data, "0008002a"));
  if (start.date === null) start = startTime(null, null);
  const zone = /^([-+])(\d\d)(\d\d)$/.exec(textOf(data, "00080201"));
  if (start.offsetMin === null && zone) start = { ...start, offsetMin: (zone[1] === "-" ? -1 : 1) * (+zone[2]! * 60 + +zone[3]!) };
  if (/^(MODIFIED|REMOVED)$/.test(textOf(data, "00280303")) || textOf(data, "00120062") === "YES") start = { ...start, doubt: "The file was made anonymous, so its date and time may have been changed." };
  const startMs = start.date && start.time ? clockMs(start.date, start.time) : null;
  const known = (tag: string) => textOf(data, tag).replace(/\^+/g, " ").trim() || null;
  return {
    name: file.name, format: "dicom", formatName: "DICOM", device: [known("00080070"), known("00081090")].filter(Boolean).join(" ") || null,
    start, channels, canShowGaps: false, buttonSupport: "unknown",
    markers: readMarks(data, groups, (g, c) => places.get(`${g}/${c}`) ?? -1, startMs, little, warnings), beatSets: [], warnings,
    person: { name: known("00100010"), id: known("00100020"), birthDate: known("00100030") },
    sources: [file],
  };
}

export const dicom: Reader = { claims, open: async (source) => [await open(source)] };
