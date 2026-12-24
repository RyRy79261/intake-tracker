import type { StartTime, Warning } from "../types";
import type { RawChannel, RawMarker, RawRecording, RawRun } from "../raw";
import { beatSet, moment, NeedsAnswers, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { isElectrode, kindFrom, leadFrom } from "../leads";
import { startTime, validDate, validTime } from "../start";
import { decodeLoosely, latin1, looseNumber, microvoltsPer, trimmed } from "../text";

/**
 * EDF, EDF+ (with or without gaps), BDF and BDF+. One layout: a text header, then records that all have the same size,
 * so any moment can be read by arithmetic. BDF stores three bytes per sample where EDF stores two.
 * Specs: edfplus.info/specs, biosemi.com/faq/file_format.htm.
 */

interface Signal {
  label: string; note: string; unit: string; low: number; high: number; dlow: number; dhigh: number;
  /** Samples per record, and where they start inside it. */
  n: number; at: number;
}

const FIELDS = [["label", 16], ["note", 80], ["unit", 8], ["low", 8], ["high", 8], ["dlow", 8], ["dhigh", 8], ["filter", 80], ["n", 8]] as const;
const MOST_SIGNALS = 4096;
const LARGEST_READ = 8 << 20;
/** Steps in the record times smaller than this are rounding, not a pause. */
const PAUSE_SEC = 0.002;
const MOST_PROBES = 20000;

const isBdf = (head: Uint8Array) => head[0] === 0xff && latin1(head.subarray(1, 8)) === "BIOSEMI";
const isEdf = (head: Uint8Array) => /^0 {7}$/.test(latin1(head.subarray(0, 8)).replace(/\0/g, " "));

/** Time-stamped notes: `+12.5<21>duration<20>text<20>text<20><0>`. The first one in a record is its clock. */
function* notes(bytes: Uint8Array): Generator<{ at: number; lasts: number | null; texts: string[]; raw: string }> {
  for (let i = 0; i < bytes.length; ) {
    if (bytes[i] === 0) { i++; continue; }
    let end = bytes.indexOf(0, i);
    if (end < 0) end = bytes.length;
    const text = decodeLoosely(bytes.subarray(i, end));
    i = end + 1;
    const [stamp = "", ...texts] = text.split("\x14");
    const [onset = "", lasts] = stamp.split("\x15");
    // "+-0.001" is not allowed, but BESA writes it.
    const at = looseNumber(onset.replace(/^\+-/, "-"));
    if (!Number.isFinite(at) || !/^[-+]/.test(onset)) continue;
    const seconds = lasts === undefined ? NaN : looseNumber(lasts);
    yield { at, lasts: Number.isFinite(seconds) ? seconds : null, texts: texts.filter((t) => t !== ""), raw: onset };
  }
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function readStart(date: string, time: string, recording: string, plus: boolean): StartTime {
  const d = trimmed(date).split(/[.\-/: ]+/).map(Number);
  const t = trimmed(time).split(/[.: ]+/).map(Number);
  const year = d[2] === undefined ? NaN : d[2] > 99 ? d[2] : d[2] + (d[2] < 85 ? 2000 : 1900);
  let day = validDate(year, d[1] ?? NaN, d[0] ?? NaN);
  // The second date has the full year, and the short one runs out in 2084.
  const full = /Startdate\s+(\d\d?)-([A-Z]{3})-(\d{4})/i.exec(recording);
  if (full) day = validDate(+full[3]!, MONTHS.indexOf(full[2]!.toUpperCase()) + 1, +full[1]!) ?? day;
  const clock = validTime(t[0] ?? NaN, t[1] ?? NaN, t[2] ?? NaN);
  const zone = /TZ=([-+]\d{4})/.exec(recording)?.[1] ?? null;
  const faros = /DEVTYPE=Faros/i.test(recording);
  return startTime(day, clock, {
    resolutionSec: plus ? 0.001 : 1,
    zoneHint: zone,
    ...(faros && day && { doubt: "A Faros recorder can lose its clock when the battery runs empty, and it leaves the factory on Finnish time. Check the start." }),
  });
}

async function open(source: Source, answers: Parameters<Reader["open"]>[1]["answers"]): Promise<RawRecording> {
  const warnings: Warning[] = [];
  const head = await source.bytes(0, 256);
  const width = isBdf(head) ? 3 : 2;
  const family = width === 3 ? "BDF" : "EDF";
  const field = (from: number, length: number) => trimmed(latin1(head.subarray(from, from + length)));
  const ns = looseNumber(field(252, 4));
  const headerBytes = 256 * (ns + 1);
  if (!(Number.isInteger(ns) && ns > 0 && ns <= MOST_SIGNALS) || source.size < headerBytes) {
    throw new Refusal("damaged", `The start of this ${family} file is damaged, so it cannot be read.`);
  }
  if (looseNumber(field(184, 8)) !== headerBytes) warnings.push({ code: "header-size", text: "The file states a wrong header size. It was worked out from the number of signals." });
  const reserved = field(192, 44);
  const plus = /^(EDF|BDF)\+/i.test(reserved);
  const recordSec = looseNumber(field(244, 8));
  const recording = field(88, 80);

  const text = latin1(await source.bytes(256, headerBytes));
  const signals: Signal[] = Array.from({ length: ns }, () => ({ label: "", note: "", unit: "", low: NaN, high: NaN, dlow: NaN, dhigh: NaN, n: 0, at: 0 }));
  let offset = 0;
  for (const [key, size] of FIELDS) {
    signals.forEach((signal, i) => {
      const value = trimmed(text.slice(offset + i * size, offset + (i + 1) * size));
      if (key === "label" || key === "note" || key === "unit") signal[key] = value;
      else if (key !== "filter") signal[key] = looseNumber(value);
    });
    offset += ns * size;
  }
  let perRecord = 0;
  for (const signal of signals) {
    if (!(Number.isInteger(signal.n) && signal.n >= 0)) throw new Refusal("damaged", `The start of this ${family} file is damaged, so it cannot be read.`);
    signal.at = perRecord;
    perRecord += signal.n;
  }
  const recordBytes = perRecord * width;
  if (!(recordSec > 0) || !recordBytes) throw new Refusal("no-signal", `This ${family} file holds notes but no signal.`);

  const declared = looseNumber(field(236, 8));
  const present = Math.floor((source.size - headerBytes) / recordBytes);
  const records = declared >= 0 ? Math.min(declared, present) : present;
  if (!records) throw new Refusal("empty", "There is no recording in this file. It may have been cut off while it was copied.");
  if (declared > present) warnings.push({ code: "cut-off", text: `The file is cut off: ${Math.round((1 - present / declared) * 100) || "less than 1"} % of the recording is missing at the end.` });
  if (declared === -1) warnings.push({ code: "unfinished", text: "The recorder did not finish this file. What is there was opened." });

  const isNotes = (s: Signal) => /^(EDF|BDF) Annotations$/i.test(s.label);
  const noteSignals = signals.filter(isNotes);
  const clockSignal = noteSignals[0];

  // Where each record starts. Only EDF+ says so; otherwise they follow each other.
  const stamp = async (record: number): Promise<number> => {
    if (clockSignal) {
      const at = headerBytes + record * recordBytes + clockSignal.at * width;
      const first = notes(await source.bytes(at, at + clockSignal.n * width)).next();
      if (!first.done) return first.value.at;
    }
    return record * recordSec;
  };
  interface Part { first: number; records: number; startSec: number }
  const parts: Part[] = [];
  if (clockSignal) {
    // The time that records run behind an even pace only grows at a pause. Equal at both ends means no pause between,
    // so halving finds every pause with a handful of small reads.
    const behind = async (record: number) => (await stamp(record)) - record * recordSec;
    const breaks: number[] = [];
    let probes = 0;
    const search = async (a: number, fa: number, b: number, fb: number): Promise<void> => {
      if (Math.abs(fb - fa) <= PAUSE_SEC || probes > MOST_PROBES) return;
      if (b - a === 1) { breaks.push(b); return; }
      probes++;
      const mid = (a + b) >> 1;
      const fm = await behind(mid);
      await search(a, fa, mid, fm);
      await search(mid, fm, b, fb);
    };
    const last = records - 1;
    if (last > 0) await search(0, await behind(0), last, await behind(last));
    if (probes > MOST_PROBES) warnings.push({ code: "pauses-unchecked", text: "This file states so many pauses that not all of them could be checked. Times may be off." });
    let first = 0;
    for (const next of [...breaks, records]) {
      parts.push({ first, records: next - first, startSec: await stamp(first) });
      first = next;
    }
    for (let i = 1; i < parts.length; i++) {
      const before = parts[i - 1]!;
      if (parts[i]!.startSec < before.startSec + before.records * recordSec - PAUSE_SEC) {
        warnings.push({ code: "overlap", text: "Parts of this file claim the same moment. The times in it cannot all be right." });
        break;
      }
    }
  } else parts.push({ first: 0, records, startSec: 0 });

  const samples = async (signal: Signal, first: number, from: number, to: number, gain: number, zero: number): Promise<Float32Array> => {
    const out = new Float32Array(to - from);
    let filled = 0;
    const perRead = Math.max(1, Math.floor(LARGEST_READ / recordBytes));
    const lastRecord = Math.ceil(to / signal.n);
    for (let record = Math.floor(from / signal.n); record < lastRecord; record += perRead) {
      const count = Math.min(perRead, lastRecord - record);
      const base = headerBytes + (first + record) * recordBytes;
      // One record on its own: fetch only this signal. Several: take them whole.
      const alone = count === 1;
      const view = await source.view(base + (alone ? signal.at * width : 0), base + (alone ? (signal.at + signal.n) * width : count * recordBytes));
      for (let r = 0; r < count; r++) {
        const start = (record + r) * signal.n;
        const at = alone ? 0 : r * recordBytes + signal.at * width;
        const a = Math.max(from, start) - start;
        const b = Math.min(to, start + signal.n) - start;
        if (width === 2) for (let i = a; i < b; i++) out[filled++] = view.getInt16(at + i * 2, true) * gain + zero;
        else for (let i = a, p = at + a * 3; i < b; i++, p += 3) out[filled++] = (view.getUint16(p, true) | (view.getInt8(p + 2) << 16)) * gain + zero;
      }
    }
    return out;
  };

  const isPress = (s: Signal) => /^(event )?marker$/i.test(s.label);
  const press = signals.find(isPress);
  const usable = signals.filter((s) => !isNotes(s) && !isPress(s) && s.n > 0);
  const kinds = new Map(usable.map((s) => [s, kindFrom(s.label, s.note)]));
  let found = usable.filter((s) => kinds.get(s) === "ecg");
  if (!found.length) {
    const could = usable.filter((s) => s.n / recordSec >= 50 && kinds.get(s) !== "motion");
    const chosen = answers.channel === undefined ? undefined : could[Number(answers.channel)];
    if (!could.length) throw new Refusal("no-ecg", `There is no EKG in this file. It holds: ${usable.map((s) => s.label || "a signal without a name").join(", ")}.`);
    if (!chosen) {
      throw new NeedsAnswers(family, [{
        id: "channel", text: "No signal in this file is named as an EKG. Which one is it?", number: false, suggestion: could.length === 1 ? "0" : null,
        options: could.map((s, i) => ({ value: String(i), label: s.label || `Signal ${i + 1}` })),
      }]);
    }
    kinds.set(chosen, "ecg");
    found = [chosen];
  }

  const channels = usable.map((signal): RawChannel => {
    const kind = kinds.get(signal);
    const range = signal.dhigh - signal.dlow;
    const micro = microvoltsPer(signal.unit);
    const calibrated = range !== 0 && Number.isFinite(range) && signal.high !== signal.low && Number.isFinite(signal.high - signal.low);
    const factor = micro ?? 1;
    const gain = calibrated ? ((signal.high - signal.low) / range) * factor : 1;
    const zero = calibrated ? signal.low * factor - signal.dlow * gain : 0;
    const rate = signal.n / recordSec;
    const runs = parts.map((part): RawRun => ({
      startSec: part.startSec, count: part.records * signal.n, rate,
      load: (from, to) => samples(signal, part.first, from, to, gain, zero),
    }));
    const ends = [signal.dlow * gain + zero, signal.dhigh * gain + zero];
    return {
      label: signal.label, lead: kind === "ecg" ? leadFrom(signal.label) : null, kind: kind === "unsure" ? "other" : kind!,
      unit: micro !== null && calibrated ? "uV" : calibrated ? signal.unit : "",
      scale: micro !== null && calibrated ? "stated" : "unknown", origin: isElectrode(signal.label) ? "electrode" : "stored", runs,
      ...(kind === "ecg" && calibrated && { rails: { low: Math.min(...ends), high: Math.max(...ends) } }),
    };
  });
  if (found.some((s) => microvoltsPer(s.unit) === null)) warnings.push({ code: "no-scale", text: "The file does not say how tall one millivolt is. The shape is right, the height is not known." });

  const spread = noteSignals.length > 0 || press !== undefined;
  const device = /DEVTYPE=([^_\s]+)/.exec(recording)?.[1];
  const patient = field(8, 80);
  const [id, , born, name] = patient.split(/\s+/);
  const known = (value: string | undefined) => (value && value !== "X" ? value.replace(/_/g, " ") : null);
  return {
    name: source.name, format: "edf", formatName: family + (plus ? "+" : ""),
    device: device ? `Bittium ${device.replace(/(\d)/, " $1")}` : null,
    start: readStart(field(168, 8), field(176, 8), recording, plus && clockSignal !== undefined),
    channels, canShowGaps: /^(EDF|BDF)\+D/i.test(reserved), buttonSupport: spread ? "yes" : "no",
    markers: [], beatSets: [],
    ...(spread && {
      async marksIn(fromSec: number, toSec: number) {
        const marks: RawMarker[] = [];
        for (const part of parts) {
          // Both ends are rounded the same way, so stretches that meet neither skip nor repeat a record.
          const a = Math.max(0, Math.ceil((fromSec - part.startSec) / recordSec - 1e-6));
          const b = Math.min(part.records, Math.ceil((toSec - part.startSec) / recordSec - 1e-6));
          const perRead = Math.max(1, Math.floor(LARGEST_READ / recordBytes));
          for (let record = a; record < b; record += perRead) {
            const count = Math.min(perRead, b - record);
            const base = headerBytes + (part.first + record) * recordBytes;
            const bytes = await source.bytes(base, base + count * recordBytes);
            const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            for (let r = 0; r < count; r++) {
              const at = r * recordBytes;
              if (press) {
                for (let i = 0; i < press.n; i++) {
                  const p = at + (press.at + i) * width;
                  if ((width === 2 ? view.getInt16(p, true) : view.getInt8(p + 2) << 16 | view.getUint16(p, true)) <= 0) continue;
                  const sec = part.startSec + (record + r) * recordSec + (i * recordSec) / press.n;
                  marks.push(moment("button", sec, "", `${press.label}, record ${part.first + record + r}`, { source: "patient", spreadSec: 2, untilSec: sec + recordSec / press.n }));
                }
              }
              noteSignals.forEach((signal, s) => {
                const from = at + signal.at * width;
                let clock = s === 0;
                for (const note of notes(bytes.subarray(from, from + signal.n * width))) {
                  const texts = note.texts;
                  if (clock && !texts.length) { clock = false; continue; }
                  clock = false;
                  for (const words of texts) {
                    marks.push(moment("comment", note.at, words, note.raw, { untilSec: note.lasts ? note.at + note.lasts : null }));
                  }
                }
              });
            }
          }
        }
        return marks;
      },
      tidyMarks: (all: readonly RawMarker[], durationSec: number) => tidy(all, durationSec, recordSec),
    }),
    warnings,
    person: { id: known(id), birthDate: known(born), name: known(name) },
    sources: [source],
  };
}

const BEAT = /^(QRS|R|R-?peak|beat|heart ?beat)$/i;
const BUTTON = /\b(button|patient (event|marker|trigger)|event marker|user marker|knopf|taste|patientenereignis)\b/i;
/** Presses this close to the end are usually the eight-second hold that stops a Faros. */
const STOPPING_SEC = 30;
const FITTING_SEC = 80;

function tidy(all: readonly RawMarker[], durationSec: number, recordSec: number): ReturnType<NonNullable<RawRecording["tidyMarks"]>> {
  const beats: { atSec: number; code: string }[] = [];
  const markers: RawMarker[] = [];
  let held = -1;
  for (const mark of all) {
    if (mark.kind === "comment" && BEAT.test(mark.text)) { beats.push({ atSec: mark.atSec, code: mark.text }); continue; }
    if (mark.kind !== "button") {
      markers.push(BUTTON.test(mark.text) ? { ...mark, kind: "button", source: "patient" } : mark);
      continue;
    }
    // A button held down fills several samples. That is one press.
    const before = held >= 0 ? markers[held]! : null;
    if (before && mark.atSec <= before.untilSec! + 1e-6) { markers[held] = { ...before, untilSec: mark.untilSec }; continue; }
    held = markers.length;
    markers.push(mark);
  }
  return {
    markers: markers.map((mark) => {
      if (mark.kind !== "button" || !mark.stored.includes("record")) return mark;
      const long = mark.untilSec! - mark.atSec > Math.max(recordSec, 1) + 1e-6;
      const doubt =
        mark.atSec < FITTING_SEC ? "In the first minute or so: this may have been a test while the recorder was fitted."
        : durationSec - mark.atSec < STOPPING_SEC ? "Just before the end: this may have been the press that stopped the recorder."
        : null;
      return { ...mark, untilSec: long ? mark.untilSec : null, doubt };
    }),
    beatSets: beats.length ? [beatSet("Beats marked in the file", beats)] : [],
  };
}

export const edf: Reader = {
  claims: (head, source) => (isBdf(head) || isEdf(head)) && source.size >= 256,
  open: async (source, { answers }) => [await open(source, answers)],
};
