import type { LeadCode, Warning } from "../types";
import type { RawChannel, RawMarker, RawRecording } from "../raw";
import { beatSet, memoryRun, moment, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { startTime, validDate, validTime } from "../start";
import { decodeLoosely, latin1, trimmed } from "../text";
import { crc16 } from "./ishne";

/**
 * SCP-ECG (EN 1064), versions 1 and 2: a resting EKG of seconds. The samples are packed three deep: codes of varying
 * length, then differences, then an average beat that was subtracted from every normal beat. Skipping the last step
 * gives a picture that looks fine and is wrong, so anything not understood here is refused, never guessed.
 */

const LEADS: Record<number, LeadCode> = { 1: "I", 2: "II", 3: "V1", 4: "V2", 5: "V3", 6: "V4", 7: "V5", 8: "V6", 61: "III", 62: "aVR", 63: "aVL", 64: "aVF" };
const STANDARD_TABLE = 19999;
const MOST_SAMPLES = 1 << 26;

function claims(head: Uint8Array, source: Source): boolean {
  if (head.length < 48 || source.size > 1 << 28) return false;
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const length = v.getUint32(10, true);
  return v.getUint16(8, true) === 0 && length >= 26 && (length - 16) % 10 === 0 && v.getUint16(22, true) === 0 && v.getUint32(28, true) === 7
    && v.getUint32(2, true) >= length;
}

/** The standard table: k ones, a zero and a sign for small numbers, longer codes for 8-bit and 16-bit ones. */
function decodeStandard(bytes: Uint8Array, count: number): Int32Array {
  const out = new Int32Array(count);
  let bit = 0;
  const end = bytes.length * 8;
  const next = () => (bytes[bit >> 3]! >> (7 - (bit++ & 7))) & 1;
  const take = (n: number) => { if (bit + n > end) throw new RangeError("cut"); let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | next(); return v; };
  for (let i = 0; i < count; i++) {
    let ones = 0;
    while (ones < 10) { if (bit >= end) throw new RangeError("cut"); if (!next()) break; ones++; }
    if (ones === 0) out[i] = 0;
    else if (ones < 9) out[i] = take(1) ? -ones : ones;
    else if (ones === 9) out[i] = (take(8) << 24) >> 24;
    else out[i] = (take(16) << 16) >> 16;
  }
  return out;
}

function undoDifferences(x: Int32Array, order: number): Int32Array {
  if (order === 1) for (let i = 1; i < x.length; i++) x[i]! += x[i - 1]!;
  else if (order === 2) for (let i = 2; i < x.length; i++) x[i]! += 2 * x[i - 1]! - x[i - 2]!;
  else if (order) throw new Refusal("scp-packing", "This SCP file is packed in a way that is not supported here. Ask for the recording as EDF or DICOM.");
  return x;
}

async function open(source: Source): Promise<RawRecording> {
  const bytes = await source.bytes(0, source.size);
  const all = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const warnings: Warning[] = [];
  const stated = all.getUint32(2, true);
  if (stated > bytes.length) warnings.push({ code: "cut-off", text: "The file is cut off. What could be read of it was opened." });
  else if (all.getUint16(0, true) !== crc16(bytes.subarray(2, stated))) warnings.push({ code: "checksum", text: "The checksum of this file is wrong. It may have been changed or damaged. Compare the values with care." });

  const sections = new Map<number, DataView>();
  for (let p = 22; p + 10 <= 6 + all.getUint32(10, true); p += 10) {
    const id = all.getUint16(p, true);
    const length = all.getUint32(p + 2, true);
    const at = all.getUint32(p + 6, true) - 1;
    // A bad optional section must not cost the recording: a real Burdick file has an empty one.
    if (length > 16 && at >= 0 && at + length <= bytes.length && all.getUint16(at + 2, true) === id) sections.set(id, new DataView(bytes.buffer, bytes.byteOffset + at, length));
  }
  if (sections.has(12) && !sections.has(6)) {
    throw new Refusal("scp-long", "This is a long-term SCP recording, a new kind that has not been tested here. Ask for the recording as EDF or ISHNE.");
  }
  const leadsPart = sections.get(3);
  const rhythm = sections.get(6);
  if (!leadsPart || !rhythm) throw new Refusal("no-ecg", "There is no EKG strip in this SCP file.");

  const tags = new Map<number, Uint8Array>();
  const about = sections.get(1);
  for (let p = 16; about && p + 3 <= about.byteLength; ) {
    const tag = about.getUint8(p);
    const n = about.getUint16(p + 1, true);
    if (tag === 255 || p + 3 + n > about.byteLength) break;
    if (!tags.has(tag)) tags.set(tag, new Uint8Array(about.buffer, about.byteOffset + p + 3, n));
    p += 3 + n;
  }

  const count = leadsPart.getUint8(16);
  const subtracted = (leadsPart.getUint8(17) & 1) === 1;
  const leads = Array.from({ length: count }, (_, i) => ({ first: leadsPart.getUint32(18 + 9 * i, true), last: leadsPart.getUint32(22 + 9 * i, true), code: leadsPart.getUint8(26 + 9 * i) }));
  const packing = sections.get(2);
  const table = packing ? packing.getUint16(16, true) : null;
  if (table !== null && table !== STANDARD_TABLE) throw new Refusal("scp-packing", "This SCP file uses its own packing table, which has not been tested here. Ask for the recording as EDF or DICOM.");

  /** Sections 5 (average beat) and 6 (strip) share one layout. */
  const unpack = (part: DataView, lengths: readonly number[]) => {
    const step = part.getUint16(16, true) / 1000;
    const interval = part.getUint16(18, true);
    const order = part.getUint8(20);
    if (part === rhythm && part.getUint8(21) === 1) throw new Refusal("scp-packing", "This SCP file stores parts of the strip at a lower rate, which has not been tested here. Ask for the recording as EDF or DICOM.");
    let at = 22 + 2 * count;
    const values = lengths.map((n, k) => {
      if (!(n >= 0 && n <= MOST_SAMPLES)) throw new RangeError("length");
      const size = part.getUint16(22 + 2 * k, true);
      const data = new Uint8Array(part.buffer, part.byteOffset + at, Math.min(size, part.byteLength - at));
      at += size;
      if (table === null) { const view = new DataView(data.buffer, data.byteOffset, data.byteLength); return undoDifferences(Int32Array.from({ length: n }, (_, i) => view.getInt16(2 * i, true)), order); }
      return undoDifferences(decodeStandard(data, n), order);
    });
    return { step, interval, values };
  };
  const strip = unpack(rhythm, leads.map((l) => l.last - l.first + 1));
  if (!(strip.interval > 0)) throw new Refusal("damaged", "This SCP file states no sampling rate, so it cannot be read.");
  const rate = 1e6 / strip.interval;
  const values = strip.values.map((v) => Float32Array.from(v, (x) => x * strip.step));

  const beats: { type: number; first: number; peak: number; last: number }[] = [];
  const beatPart = sections.get(4);
  if (beatPart) {
    const n = beatPart.getUint16(20, true);
    for (let i = 0; i < n && 22 + 14 * (i + 1) <= beatPart.byteLength; i++) {
      const p = 22 + 14 * i;
      beats.push({ type: beatPart.getUint16(p, true), first: beatPart.getUint32(p + 2, true), peak: beatPart.getUint32(p + 6, true), last: beatPart.getUint32(p + 10, true) });
    }
  }
  if (subtracted) {
    const model = sections.get(5);
    if (!model || !beatPart) throw new Refusal("scp-packing", "In this SCP file an average beat was taken out of the strip, but the beat is missing. The strip cannot be rebuilt.");
    const interval = model.getUint16(18, true);
    if (interval !== strip.interval) throw new Refusal("scp-packing", "This SCP file stores its average beat at another rate, which has not been tested here. Ask for the recording as EDF or DICOM.");
    const length = Math.round((beatPart.getUint16(16, true) * 1000) / interval);
    const peakInBeat = beatPart.getUint16(18, true);
    const average = unpack(model, leads.map(() => length));
    // Only beats of type 0 were subtracted. All positions count from 1.
    for (const { type, first, peak, last } of beats) {
      if (type !== 0) continue;
      values.forEach((v, k) => {
        const beat = average.values[k]!;
        for (let n = Math.max(1, first); n <= Math.min(last, v.length); n++) {
          const i = peakInBeat + (n - peak) - 1;
          if (i >= 0 && i < beat.length) v[n - 1]! += beat[i]! * average.step;
        }
      });
    }
  }

  const early = Math.min(...leads.map((l) => l.first));
  const channels = leads.map((lead, k): RawChannel => {
    const name = LEADS[lead.code] ?? null;
    return { label: name ?? `Lead ${k + 1}`, lead: name, kind: "ecg", unit: "uV", scale: "stated", origin: "stored", runs: [memoryRun(values[k]!, (lead.first - early) / rate, rate)] };
  });

  const markers: RawMarker[] = [];
  const global = sections.get(7);
  if (global) {
    const from = 22 + 16 * global.getUint8(16);
    for (let i = 0; i < global.getUint8(17) && from + 4 * i + 4 <= global.byteLength; i++) {
      const ms = global.getUint16(from + 4 * i, true);
      markers.push(moment("pacing", ms / 1000, "Pacemaker pulse", `section 7, ${ms} ms`, { source: "device" }));
    }
  }

  const tag = (id: number) => tags.get(id);
  const text = (id: number) => { const t = tag(id); return t ? trimmed(decodeLoosely(t)) || null : null; };
  const day = tag(25);
  const hour = tag(26);
  const zone = tag(34);
  const offset = zone && zone.length >= 2 ? new DataView(zone.buffer, zone.byteOffset).getInt16(0, true) : 0x7fff;
  const born = tag(5);
  const two = (n: number) => String(n).padStart(2, "0");
  const device = tag(14);
  return {
    name: source.name, format: "scp", formatName: "SCP-ECG",
    device: device && device.length > 13 ? trimmed(latin1(device.subarray(8, 13))).replace(/[^\x20-\x7e]/g, "") || null : null,
    start: startTime(
      day && day.length >= 4 ? validDate(day[0]! | (day[1]! << 8), day[2]!, day[3]!) : null,
      hour && hour.length >= 3 ? validTime(hour[0]!, hour[1]!, hour[2]!) : null,
      { offsetMin: Math.abs(offset) <= 15 * 60 ? offset : null },
    ),
    channels, canShowGaps: false, buttonSupport: "no", markers,
    beatSets: beats.length ? [beatSet("Beats marked by the machine", beats.filter((b) => b.peak > 0).map((b) => ({ atSec: (b.peak - early) / rate, code: `type ${b.type}` })), "device")] : [],
    warnings,
    person: {
      name: [text(1), text(0)].filter(Boolean).join(" ") || null, id: text(2),
      birthDate: born && born.length >= 4 && (born[0]! | born[1]!) ? `${born[0]! | (born[1]! << 8)}-${two(born[2]!)}-${two(born[3]!)}` : null,
    },
    sources: [source],
  };
}

export const scp: Reader = { claims, open: async (source) => [await open(source)] };
