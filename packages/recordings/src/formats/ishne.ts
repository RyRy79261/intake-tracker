import type { LeadCode, Warning } from "../types";
import type { RawChannel, RawRecording } from "../raw";
import { beatSet, moment, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { startTime, validDate, validTime } from "../start";
import { latin1, trimmed } from "../text";

/**
 * ISHNE, the exchange format of many Holter systems: a 522-byte header, a free block, then all leads interleaved as
 * 16-bit numbers. Beats come in a second file (`.ann`). The layout was taken from two independent readers and one real
 * recording, which agree; no public multi-day file exists to test against.
 */

const FIXED = 522;
const LEADS: readonly (LeadCode | null)[] = [null, null, "X", "Y", "Z", "I", "II", "III", "aVR", "aVL", "aVF", "V1", "V2", "V3", "V4", "V5", "V6", "ES", "AS", "AI"];
const BEATS: Record<string, string> = { B: "L", P: "/" };

const isEcg = (head: Uint8Array) => /^ISHNE1\.0/i.test(latin1(head.subarray(0, 8)));
const isMarks = (head: Uint8Array) => /^ANN +1\.0/i.test(latin1(head.subarray(0, 8)));

export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

async function readMarks(source: Source, rate: number, durationSec: number): Promise<Pick<RawRecording, "markers" | "beatSets"> & { warnings: Warning[] }> {
  const head = await source.view(0, FIXED);
  const at = FIXED + Math.max(0, head.getInt32(10, true));
  const own = head.getInt16(272, true);
  const view = await source.view(at, source.size);
  if (view.byteLength < 8) return { markers: [], beatSets: [], warnings: [] };
  const beats: { atSec: number; code: string }[] = [];
  const markers = [];
  const warnings: Warning[] = [];
  let sample = view.getUint32(0, true);
  let lostFrom: number | null = null;
  for (let p = 4; p + 4 <= view.byteLength; p += 4) {
    const label = String.fromCharCode(view.getUint8(p));
    // The distance belongs to the beat it is stored with: it counts from the beat before.
    sample += view.getUint16(p + 2, true);
    const atSec = sample / rate;
    if (atSec > durationSec + 1) break;
    if (label === "!") { lostFrom ??= atSec; markers.push(moment("noise", atSec, "The analysis paused here", `${source.name}, sample ${sample}`, { source: "device" })); }
    else if (label === "X") markers.push(moment("noise", atSec, "Artifact", `${source.name}, sample ${sample}`, { source: "device" }));
    else if (label === "C") markers.push(moment("other", atSec, "Calibration pulse", `${source.name}, sample ${sample}`, { source: "device" }));
    else beats.push({ atSec, code: BEATS[label] ?? label });
  }
  if (own > 0 && own !== rate) warnings.push({ code: "marks-rate", text: "The beat file states another sampling rate than the recording. The beats may not fit." });
  if (lostFrom !== null) warnings.push({ code: "marks-uncertain", text: "The beat file has pauses in its analysis. Beats after the first pause may be out of place." });
  return { markers, beatSets: beats.length ? [beatSet(source.name, beats, "device")] : [], warnings };
}

async function open(source: Source, all: readonly Source[]): Promise<RawRecording> {
  const warnings: Warning[] = [];
  const head = await source.view(0, FIXED);
  if (head.byteLength < FIXED) throw new Refusal("damaged", "The start of this ISHNE file is damaged, so it cannot be read.");
  const text = (from: number, length: number) => trimmed(latin1(new Uint8Array(head.buffer, head.byteOffset + from, length)));
  const word = (at: number) => head.getInt16(at, true);
  const extra = Math.max(0, head.getInt32(10, true));
  const count = word(156);
  const rate = word(272);
  if (count < 1 || count > 12 || rate < 1) throw new Refusal("damaged", "The start of this ISHNE file is damaged, so it cannot be read.");
  const stated = head.getInt32(22, true);
  const at = stated >= FIXED && stated < source.size ? stated : FIXED + extra;
  // The stated number of samples counts one lead in some files and all leads in others. The file size cannot lie.
  const frames = Math.floor((source.size - at) / 2 / count);
  if (frames < 1) throw new Refusal("empty", "There is no recording in this file. It may have been cut off while it was copied.");
  const declared = head.getInt32(14, true);
  const allLeads = Math.abs(declared - frames * count) <= count;
  if (declared > 0 && !allLeads && frames < declared - rate) {
    // If even a count of all leads is too big, the missing share depends on which count it is.
    const share = declared / count > frames ? "its end" : `${Math.round((1 - frames / declared) * 100) || "less than 1"} % of the recording`;
    warnings.push({ code: "cut-off", text: `The file is cut off: ${share} is missing${share === "its end" ? "" : " at the end"}.` });
  }
  if (head.getUint16(8, true) !== crc16(await source.bytes(10, FIXED + extra))) warnings.push({ code: "checksum", text: "The checksum of the header is wrong. Another program may have changed the file. Compare the values with care." });

  const channels = Array.from({ length: count }, (_, k): RawChannel => {
    const lead = LEADS[word(158 + 2 * k)] ?? null;
    const step = word(206 + 2 * k); // nanovolts
    const gain = step > 0 ? step / 1000 : 1;
    return {
      label: lead ?? `Lead ${k + 1}`, lead, kind: "ecg", unit: step > 0 ? "uV" : "", scale: step > 0 ? "stated" : "unknown", origin: "stored",
      runs: [{
        startSec: 0, count: frames, rate,
        async load(from, to) {
          const view = await source.view(at + from * count * 2, at + to * count * 2);
          const out = new Float32Array(to - from);
          for (let i = 0; i < out.length; i++) {
            const v = view.getInt16((i * count + k) * 2, true);
            out[i] = v === -32768 ? NaN : v * gain;
          }
          return out;
        },
      }],
    };
  });
  if (channels.some((c) => c.scale === "unknown")) warnings.push({ code: "no-scale", text: "The file does not say how tall one millivolt is. The shape is right, the height is not known." });

  const known = (value: string) => (value && value !== "-9" ? value : null);
  const date = validDate(word(142), word(140), word(138));
  const time = validTime(word(150), word(152), word(154));
  const stem = source.name.replace(/\.[^.]*$/, "").toLowerCase();
  const marks = all.filter((s) => s !== source && s.name.replace(/\.[^.]*$/, "").toLowerCase() === stem);
  let found: Awaited<ReturnType<typeof readMarks>> = { markers: [], beatSets: [], warnings: [] };
  const sources = [source];
  for (const file of marks) {
    if (!isMarks(await file.bytes(0, 8))) continue;
    found = await readMarks(file, rate, frames / rate);
    sources.push(file);
    break;
  }
  const born = validDate(word(136), word(134), word(132));
  return {
    name: source.name, format: "ishne", formatName: "ISHNE", device: known(text(232, 40)),
    start: startTime(date, time, time && !time.hour && !time.minute && !time.second ? { doubt: "The start is stated as exactly midnight, which some recorders write when they do not know the time." } : {}),
    channels, canShowGaps: false, buttonSupport: "no",
    markers: found.markers, beatSets: found.beatSets, warnings: [...warnings, ...found.warnings],
    person: {
      name: [known(text(28, 40)), known(text(68, 40))].filter(Boolean).join(" ") || null, id: known(text(108, 20)),
      birthDate: born && born.year > 1880 ? `${born.year}-${String(born.month).padStart(2, "0")}-${String(born.day).padStart(2, "0")}` : null,
    },
    sources,
  };
}

export const ishne: Reader = {
  claims: isEcg,
  open: async (source, { all }) => [await open(source, all)],
};
