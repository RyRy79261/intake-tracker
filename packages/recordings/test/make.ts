import { crc16 } from "../src/formats/ishne";

/** Small recordings written by the rules of their format, for cases no free sample shows. */

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
export function joined(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

export interface EdfPlan {
  bdf?: boolean;
  plus?: "C" | "D";
  /** Start of each record in seconds. */
  onsets: number[];
  recordSec?: number;
  declared?: number;
  start?: [date: string, time: string];
  recording?: string;
  patient?: string;
  signals: { label: string; unit?: string; n: number; phys?: [number, number]; dig?: [number, number]; value: (record: number, i: number) => number }[];
  notes?: (record: number) => string[];
}
export function makeEdf(plan: EdfPlan): Uint8Array<ArrayBuffer> {
  const { bdf = false, plus, onsets, recordSec = 1, signals, notes } = plan;
  const width = bdf ? 3 : 2;
  const NOTE_BYTES = 120;
  const all = [...signals, ...(plus ? [{ label: `${bdf ? "BDF" : "EDF"} Annotations`, unit: "", n: NOTE_BYTES / width, phys: [-1, 1], dig: [-32768, 32767] }] : [])];
  const f = (value: string | number, size: number) => String(value).padEnd(size).slice(0, size);
  const column = (size: number, get: (s: (typeof all)[number]) => string | number) => all.map((s) => f(get(s), size)).join("");
  const head =
    (bdf ? "\xffBIOSEMI" : f("0", 8)) + f(plan.patient ?? "X X X X", 80) + f(plan.recording ?? "Startdate X X X X", 80) + f(plan.start?.[0] ?? "02.03.26", 8) + f(plan.start?.[1] ?? "10.00.00", 8) +
    f(256 * (all.length + 1), 8) + f(plus ? `${bdf ? "BDF" : "EDF"}+${plus}` : "", 44) + f(plan.declared ?? onsets.length, 8) + f(recordSec, 8) + f(all.length, 4) +
    column(16, (s) => s.label) + column(80, () => "") + column(8, (s) => s.unit ?? "uV") + column(8, (s) => s.phys?.[0] ?? -32768) + column(8, (s) => s.phys?.[1] ?? 32767) +
    column(8, (s) => s.dig?.[0] ?? -32768) + column(8, (s) => s.dig?.[1] ?? 32767) + column(80, () => "") + column(8, (s) => s.n) + column(32, () => "");
  const records = onsets.map((onset, r) => {
    const data = signals.map((s) => {
      const out = new Uint8Array(s.n * width);
      for (let i = 0; i < s.n; i++) { const v = s.value(r, i); for (let b = 0; b < width; b++) out[i * width + b] = (v >> (8 * b)) & 255; }
      return out;
    });
    const note = new Uint8Array(NOTE_BYTES);
    note.set(new TextEncoder().encode([`+${onset}\x14\x14\0`, ...(notes?.(r) ?? []).map((n) => `${n}\0`)].join("")));
    return joined(...data, ...(plus ? [note] : []));
  });
  return joined(ascii(head), ...records);
}

export function makeIshne(leads: number[], frames: number, rate: number, value: (frame: number, lead: number) => number, more: { date?: [number, number, number]; time?: [number, number, number]; nanovolts?: number } = {}): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(522 + frames * leads.length * 2);
  const v = new DataView(out.buffer);
  out.set(ascii("ISHNE1.0"));
  v.setInt32(14, frames, true);
  v.setInt32(18, 522, true);
  v.setInt32(22, 522, true);
  v.setInt16(26, 1, true);
  (more.date ?? [2, 3, 2026]).forEach((n, i) => v.setInt16(138 + 2 * i, n, true));
  (more.time ?? [22, 15, 30]).forEach((n, i) => v.setInt16(150 + 2 * i, n, true));
  v.setInt16(156, leads.length, true);
  for (let i = 0; i < 12; i++) { v.setInt16(158 + 2 * i, leads[i] ?? -9, true); v.setInt16(206 + 2 * i, i < leads.length ? (more.nanovolts ?? 2500) : -9, true); }
  out.set(ascii("test recorder"), 232);
  v.setInt16(272, rate, true);
  v.setUint16(8, crc16(out.subarray(10, 522)), true);
  for (let i = 0; i < frames; i++) for (let k = 0; k < leads.length; k++) v.setInt16(522 + (i * leads.length + k) * 2, value(i, k), true);
  return out;
}
export function makeIshneBeats(rate: number, first: number, beats: [label: string, distance: number][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(526 + beats.length * 4);
  const v = new DataView(out.buffer);
  out.set(ascii("ANN  1.0"));
  v.setInt16(272, rate, true);
  v.setUint32(522, first, true);
  beats.forEach(([label, distance], i) => { out.set(ascii(label), 526 + 4 * i); v.setUint16(528 + 4 * i, distance, true); });
  return out;
}

/** DICOM, explicit little-endian. Arrays of elements are sequences with one item each. */
export type Dcm = [tag: number, vr: string, value: string | number | number[] | Uint8Array | Dcm[][]];
export function dcm(elements: Dcm[]): Uint8Array<ArrayBuffer> {
  return joined(...elements.map(([tag, vr, value]) => {
    let body: Uint8Array;
    if (vr === "SQ") body = joined(...(value as Dcm[][]).map((item) => { const inner = dcm(item); const h = new Uint8Array(8); const v = new DataView(h.buffer); v.setUint16(0, 0xfffe, true); v.setUint16(2, 0xe000, true); v.setUint32(4, inner.length, true); return joined(h, inner); }));
    else if (value instanceof Uint8Array) body = value;
    else if (vr === "US" || vr === "UL") {
      const list = [value].flat() as number[];
      const size = vr === "US" ? 2 : 4;
      body = new Uint8Array(list.length * size);
      const v = new DataView(body.buffer);
      list.forEach((n, i) => (size === 2 ? v.setUint16(i * 2, n, true) : v.setUint32(i * 4, n, true)));
    } else { const text = String(value); body = ascii(text.length % 2 ? `${text}${vr === "UI" ? "\0" : " "}` : text); }
    const long = ["SQ", "OW", "OB", "UT", "UN"].includes(vr);
    const h = new Uint8Array(long ? 12 : 8);
    const v = new DataView(h.buffer);
    v.setUint16(0, tag >>> 16, true);
    v.setUint16(2, tag & 0xffff, true);
    h.set(ascii(vr), 4);
    if (long) v.setUint32(8, body.length, true); else v.setUint16(6, body.length, true);
    return joined(h, body);
  }));
}
export const dicomFile = (kind: string, elements: Dcm[]) =>
  joined(new Uint8Array(128), ascii("DICM"), dcm([[0x00020010, "UI", "1.2.840.10008.1.2.1"], [0x00080016, "UI", kind], ...elements]));

/** A plain heartbeat in microvolts: a narrow peak with a low wave after it. */
export function heartbeat(sec: number, everySec: number): number {
  const t = ((sec % everySec) + everySec) % everySec;
  const bump = (at: number, wide: number, tall: number) => tall * Math.exp(-(((t - at) / wide) ** 2) / 2);
  return bump(0.3, 0.01, 1000) + bump(0.55, 0.04, 200);
}
