import type { Warning } from "../types";
import type { RawChannel, RawMarker, RawRecording } from "../raw";
import { beatSet, memoryRun, moment, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { leadFrom } from "../leads";
import { startTime, validDate, validTime } from "../start";
import { base64, child, crc32, descendants, parseXml, rootName, textAt } from "../xml";

/** The XML of resting EKG machines: GE MUSE and Philips PageWriter. Always seconds long, so it is unpacked at once. */

const clock = (text: string) => { const t = text.split(":").map(Number); return validTime(t[0] ?? NaN, t[1] ?? NaN, t[2] ?? 0); };
const int16 = (bytes: Uint8Array) => { const view = new DataView(bytes.buffer, bytes.byteOffset); return Float32Array.from({ length: bytes.length >> 1 }, (_, i) => view.getInt16(i * 2, true)); };
const nobodyKnown = (value: string) => value || null;

async function openMuse(source: Source): Promise<RawRecording> {
  const { root, cut } = await parseXml(source);
  const warnings: Warning[] = [];
  const wave = root.children.find((c) => c.name === "Waveform" && textAt(c, "WaveformType") === "Rhythm");
  const rate = Number(textAt(wave, "SampleBase")) * 10 ** Number(textAt(wave, "SampleExponent") || 0);
  if (!wave || !(rate > 0)) throw new Refusal("no-ecg", "There is no EKG strip in this MUSE file, only an averaged beat or text.");
  const channels = wave.children.filter((c) => c.name === "LeadData").flatMap((lead): RawChannel[] => {
    const id = textAt(lead, "LeadID");
    const data = textAt(lead, "WaveFormData");
    if (!data) return [];
    const bytes = base64(data);
    const sum = Number(textAt(lead, "LeadDataCRC32") || NaN);
    if (sum >= 0 && sum >>> 0 !== crc32(bytes) && !cut) warnings.push({ code: "checksum", text: `The checksum of lead ${id} is wrong. It may have been changed or damaged. Compare the values with care.` });
    const unit = textAt(lead, "LeadAmplitudeUnits");
    const gain = Number(textAt(lead, "LeadAmplitudeUnitsPerBit")) * (/^MILLIVOLTS$/i.test(unit) ? 1000 : 1);
    if (Number(textAt(lead, "FirstSampleBaseline")) && !warnings.some((w) => w.code === "baseline")) warnings.push({ code: "baseline", text: "The file states a baseline whose meaning is not documented. It was not used." });
    const known = gain > 0;
    return [{
      label: id, lead: leadFrom(id), kind: "ecg", unit: known ? "uV" : "", scale: known ? "stated" : "unknown", origin: "stored",
      runs: [memoryRun(int16(bytes).map((v) => v * (known ? gain : 1)), Number(textAt(lead, "LeadTimeOffset")) / 1000 || 0, rate)],
    }];
  });
  if (!channels.length) throw new Refusal("no-ecg", "There is no EKG strip in this MUSE file, only an averaged beat or text.");
  if (cut) warnings.push({ code: "cut-off", text: "The file is cut off. What could be read of it was opened." });
  // Times are milliseconds from the start of the strip. They mark where the machine triggered, a little after the peak.
  const beats = [...descendants(child(root, "QRSTimesTypes") ?? root, "QRS")].flatMap((q) => {
    const ms = Number(textAt(q, "Time") || NaN);
    return Number.isFinite(ms) ? [{ atSec: ms / 1000, code: textAt(q, "Type") || "beat" }] : [];
  });
  const test = child(root, "TestDemographics");
  const d = textAt(test, "AcquisitionDate").split(/[-/]/).map(Number); // month first
  const patient = child(root, "PatientDemographics");
  return {
    name: source.name, format: "muse-xml", formatName: "GE MUSE", device: nobodyKnown(textAt(test, "AcquisitionDevice")),
    start: startTime(validDate(d[2] ?? NaN, d[0] ?? NaN, d[1] ?? NaN), clock(textAt(test, "AcquisitionTime"))),
    channels, canShowGaps: false, buttonSupport: "no", markers: [], beatSets: beats.length ? [beatSet("Beats marked by the machine", beats, "device")] : [], warnings,
    person: { name: nobodyKnown([textAt(patient, "PatientFirstName"), textAt(patient, "PatientLastName")].filter(Boolean).join(" ")), id: nobodyKnown(textAt(patient, "PatientID")), birthDate: nobodyKnown(textAt(patient, "DateofBirth")) },
    sources: [source],
  };
}

/** Philips packs each lead with LZW in ten-bit codes, then as high bytes, low bytes and second differences. */
function lzw(bytes: Uint8Array): Uint8Array {
  const table: Uint8Array[] = Array.from({ length: 256 }, (_, i) => Uint8Array.of(i));
  const out: number[] = [];
  let before: Uint8Array | null = null;
  for (let bit = 0; bit + 10 <= bytes.length * 8; bit += 10) {
    const p = bit >> 3;
    const code = ((((bytes[p]! << 16) | ((bytes[p + 1] ?? 0) << 8) | (bytes[p + 2] ?? 0)) >> (14 - (bit & 7))) & 1023);
    if (code === 1023) break;
    let entry: Uint8Array | undefined = table[code];
    if (!entry && code === table.length && before) entry = Uint8Array.of(...before, before[0]!);
    if (!entry) throw new RangeError("bad code");
    for (const b of entry) out.push(b);
    if (before && table.length < 1023) table.push(Uint8Array.of(...before, entry[0]!));
    before = entry;
  }
  return Uint8Array.from(out);
}

export function unpackXli(raw: Uint8Array): Int16Array[] {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const leads: Int16Array[] = [];
  for (let at = 0; at + 8 <= raw.length; ) {
    const size = view.getInt32(at, true);
    const begin = view.getInt16(at + 6, true);
    if (size <= 0 || at + 8 + size > raw.length) break;
    const bytes = lzw(raw.subarray(at + 8, at + 8 + size));
    const n = bytes.length >> 1;
    const v = new Int16Array(n);
    for (let i = 0; i < n; i++) v[i] = (bytes[i]! << 8) | bytes[n + i]!;
    let x = v[0] ?? 0;
    let y = v[1] ?? 0;
    let last = begin;
    for (let i = 2; i < n; i++) {
      const next = 2 * y - x - last;
      last = v[i]! - 64;
      v[i] = next; // wraps at 16 bits, as the machine does
      x = y;
      y = v[i]!;
    }
    leads.push(v);
    at += 8 + size;
  }
  return leads;
}

/** Four limb leads are stored as what is left after predicting them from I and II. */
function rebuild(leads: Int16Array[]): Int16Array[] {
  const [I, II, r3, rR, rL, rF] = leads as [Int16Array, Int16Array, Int16Array, Int16Array, Int16Array, Int16Array];
  const III = I.map((v, i) => II[i]! - v - r3[i]!);
  return [
    I, II, III,
    I.map((v, i) => -rR[i]! - Math.floor((v + II[i]!) / 2)),
    I.map((v, i) => Math.floor((v - III[i]!) / 2) - rL[i]!),
    I.map((_, i) => Math.floor((II[i]! + III[i]!) / 2) - rF[i]!),
    ...leads.slice(6),
  ];
}

const PHILIPS_LEADS = ["I", "II", "III", "aVR", "aVL", "aVF", "V1", "V2", "V3", "V4", "V5", "V6"];

async function openPhilips(source: Source): Promise<RawRecording> {
  const { root } = await parseXml(source);
  const warnings: Warning[] = [];
  const got = child(root, "dataacquisition");
  const traits = child(got, "signalcharacteristics");
  const rate = Number(textAt(traits, "samplingrate"));
  const step = Number(textAt(traits, "signalresolution"));
  const wave = [...descendants(root, "parsedwaveforms")][0];
  if (!wave || !(rate > 0)) throw new Refusal("no-ecg", "There is no EKG strip in this Philips file.");
  const raw = base64(wave.text);
  const packed = /XLI/i.test(wave.attrs["compressmethod"] ?? wave.attrs["compression"] ?? "");
  const count = Number(textAt(traits, "numberchannelsvalid")) || PHILIPS_LEADS.length;
  let leads: Int16Array[];
  if (packed) leads = unpackXli(raw).slice(0, count);
  else {
    const n = Math.floor(raw.length / 2 / count);
    const all = Int16Array.from(int16(raw));
    leads = Array.from({ length: count }, (_, k) => all.slice(k * n, (k + 1) * n));
  }
  if (!leads.length || !leads[0]!.length) throw new Refusal("no-ecg", "There is no EKG strip in this Philips file.");
  // Some leads are made from others, so a part of them is not enough.
  if (leads.length < count) throw new Refusal("damaged", "This Philips file is damaged or cut off, so it cannot be read.");
  const length = Math.min(...leads.map((l) => l.length));
  leads = leads.map((l) => l.subarray(0, length));
  // Uncompressed files are not documented. If III already equals II minus I, nothing was taken out of it.
  const whole = !packed && leads.length >= 6 && leads[0]!.every((v, i) => Math.abs(leads[1]![i]! - v - leads[2]![i]!) <= 2);
  const rebuilt = leads.length >= 6 && !whole;
  if (rebuilt) leads = rebuild(leads);
  // Some machines add a test pulse after the recording, the same in every lead. Drawn, it would look like a pause.
  let end = length;
  while (end > 0 && leads.every((l) => l[end - 1] === leads[0]![end - 1])) end--;
  if (length - end < rate / 5 || !end) end = length;
  else warnings.push({ code: "test-pulse", text: "The machine's own test pulse at the end was left out." });
  const names = (wave.attrs["leadlabels"] ?? "").trim().split(/\s+/).filter(Boolean);
  const channels = leads.map((values, k): RawChannel => {
    const label = names.length === leads.length ? names[k]! : (PHILIPS_LEADS[k] ?? `Lead ${k + 1}`);
    return {
      label, lead: leadFrom(label), kind: "ecg", unit: step > 0 ? "uV" : "", scale: step > 0 ? "stated" : "unknown",
      origin: rebuilt && k >= 2 && k < 6 ? "rebuilt" : "stored", runs: [memoryRun(Float32Array.from(values.subarray(0, end), (v) => v * (step > 0 ? step : 1)), 0, rate)],
    };
  });
  const measured = child(root, "measurements", "globalmeasurements");
  const at = (name: string) => { const t = textAt(measured, name); return /^\d+$/.test(t) ? Number(t) / 1000 : null; };
  const markers: RawMarker[] = [];
  for (const [text, from, to] of [["P wave", "pon", "poff"], ["QRS", "qrson", "qrsoff"], ["T wave", "ton", "toff"]] as const) {
    const a = at(from);
    if (a !== null) markers.push(moment("wave", a, text, `${from} ${a * 1000} ms`, { untilSec: at(to), source: "device" }));
  }
  const d = (got?.attrs["date"] ?? "").split("-").map(Number);
  const patient = child(root, "patient", "generalpatientdata");
  return {
    name: source.name, format: "philips-xml", formatName: "Philips XML", device: nobodyKnown(textAt(got, "machine")),
    start: startTime(validDate(d[0] ?? NaN, d[1] ?? NaN, d[2] ?? NaN), clock(got?.attrs["time"] ?? "")),
    channels, canShowGaps: false, buttonSupport: "no", markers, beatSets: [], warnings,
    person: { name: nobodyKnown([textAt(patient, "name", "firstname"), textAt(patient, "name", "lastname")].filter(Boolean).join(" ")), id: nobodyKnown(textAt(patient, "patientid")), birthDate: nobodyKnown(textAt(patient, "age", "dateofbirth")) },
    sources: [source],
  };
}

export const muse: Reader = { claims: (head) => rootName(head) === "RestingECG", open: async (source) => [await openMuse(source)] };
export const philips: Reader = { claims: (head) => rootName(head) === "restingecgdata", open: async (source) => [await openPhilips(source)] };

/** Kinds we recognise but have never seen a real file of. Guessing at an EKG is worse than saying so. */
const UNTESTED: Record<string, string> = { ECG: "a Mortara XML", CardiologyXML: "a GE CardioSoft XML", SchillerEDI: "a Schiller XML" };
export function untestedXml(head: Uint8Array): string | null {
  const name = rootName(head);
  return name ? (UNTESTED[name] ?? null) : null;
}
