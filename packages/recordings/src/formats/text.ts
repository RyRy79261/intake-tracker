import type { Answers, LeadCode, Question, StartTime, Warning } from "../types";
import type { RawMarker, RawRecording, RawRun } from "../raw";
import { moment, NeedsAnswers, NOBODY, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { kindFrom, leadFrom } from "../leads";
import { clockMs, NO_START, shiftStart, startTime, validDate, validTime } from "../start";
import { findTable, steps, type Column, type Table } from "../table";
import { microvoltsPer, trimmed } from "../text";

/**
 * Text and CSV. There is no standard, so what a file says is used, what it shows is measured, and the rest is asked.
 * Known shapes: Apple Watch, OpenSignals (BITalino, biosignalsplux), Shimmer and tables with a line of names.
 */

const RATES = ["125", "128", "130", "200", "250", "256", "300", "500", "512", "1000"];
/** An EKG needs at least this many samples a second. Tables of heart rates have one. */
const SLOWEST = 10;

function encodingOf(head: Uint8Array): string | null {
  if (head[0] === 0xff && head[1] === 0xfe) return "utf-16le";
  if (head[0] === 0xfe && head[1] === 0xff) return "utf-16be";
  if (head.subarray(0, 4096).some((b) => b < 9 || (b > 13 && b < 32))) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
    return "utf-8";
  } catch {
    return "windows-1252";
  }
}

function firstLines(head: Uint8Array, whole: boolean): string[] | null {
  const encoding = encodingOf(head);
  if (!encoding) return null;
  const text = new TextDecoder(encoding).decode(head);
  if (/^\s*[<{%]/.test(text)) return null;
  const lines = text.split(/\r\n|\n|\r/);
  if (!whole) lines.pop();
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  return lines;
}

/** A date and time as people and programs write it. `order` says which number is the day in 03/02/2026. */
export function readMoment(text: string, order: string | undefined): { start: StartTime; unclear: boolean } | null {
  const m = /(?:(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})[T ]*)?(?:(\d{1,2}):(\d\d?)(?::(\d\d?(?:[.,]\d+)?))?\s*([AP]M)?\s*(Z\b|[-+]\d\d:?\d\d\b)?)?/i;
  let best: RegExpExecArray | null = null;
  for (const match of text.matchAll(new RegExp(m, "gi"))) if (match[0].length > (best?.[0].length ?? 4)) best = match as RegExpExecArray;
  if (!best) return null;
  const [, a, mark, b, c, hh, mm, ss, half, zone] = best;
  let date: StartTime["date"] = null;
  let unclear = false;
  if (a && b && c) {
    if (a.length === 4) date = validDate(+a, +b, +c);
    else {
      const year = +c + (c.length === 2 ? 2000 : 0);
      const dayFirst = mark === "." || +a > 12 || (+b <= 12 && order === "day");
      unclear = mark !== "." && +a <= 12 && +b <= 12 && a !== b && !order;
      date = dayFirst ? validDate(year, +b, +a) : validDate(year, +a, +b);
    }
  }
  const second = Number((ss ?? "0").replace(",", "."));
  const hour = hh ? (half ? (+hh % 12) + (/^p/i.test(half) ? 12 : 0) : +hh) : NaN;
  const time = hh ? validTime(hour, +mm!, second) : null;
  if (!date && !time) return null;
  const fraction = /[.,](\d+)/.exec(ss ?? "")?.[1];
  const offset = !zone ? null : /z/i.test(zone) ? 0 : (zone[0] === "-" ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(-2));
  return { unclear, start: startTime(date, time, { offsetMin: offset, resolutionSec: !ss ? 60 : fraction ? 10 ** -fraction.length : 1 }) };
}

interface Plan {
  formatName: string;
  device: string | null;
  start: StartTime;
  rate: number | null;
  signals: { index: number; label: string; lead: LeadCode | null; unit: string; knownRaw: boolean }[];
  inputs: { index: number; name: string }[];
  name: string | null;
  birthDate: string | null;
  dateUnclear: boolean;
}

const after = (line: string) => trimmed(line.replace(/^[^,;:=\t]*[,;:=\t]\s*/, "").replace(/"/g, ""));
const isBirth = (line: string) => /birth|geburt|naissance|nacimiento|nascita|nasc/i.test(line);

const nameLead = (name: string): LeadCode | null => {
  const text = name.replace(/[[(].*?[\])]/g, " ").replace(/_/g, " ").replace(/\b(uv|mcv|mv|cal|raw|data|signal|\d+bit|value)\b/gi, " ").trim();
  return leadFrom(text) ?? (/\bLA-RA\b/.test(text) ? "I" : /\bLL-RA\b/.test(text) ? "II" : /\bLL-LA\b/.test(text) ? "III" : null);
};

/** What the lines above the numbers say. */
function readHeader(table: Table, answers: Answers): Plan {
  const plan: Plan = { formatName: "Text", device: null, start: NO_START, rate: null, signals: [], inputs: [], name: null, birthDate: null, dateUnclear: false };
  const signal = (index: number, name: string, unit: string, knownRaw = false) => {
    const lead = nameLead(name);
    plan.signals.push({ index, label: lead ?? (name || "EKG"), lead, unit, knownRaw });
  };

  const json = table.header.find((line) => /^#\s*\{/.test(line));
  if (json && /OpenSignals/i.test(table.header[0] ?? "")) {
    const devices = Object.values(JSON.parse(json.replace(/^#\s*/, "")) as Record<string, Record<string, unknown>>);
    const first = devices[0] ?? {};
    const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
    plan.formatName = "OpenSignals";
    plan.device = typeof first["device"] === "string" ? first["device"] : null;
    plan.rate = Number(first["sampling rate"]) || null;
    plan.start = readMoment(`${String(first["date"] ?? "")} ${String(first["time"] ?? "")}`, answers.dateOrder)?.start ?? NO_START;
    let at = 0;
    for (const device of devices) {
      const columns = list(device["column"]);
      const sensors = list(device["sensor"]);
      // The sensors belong to the last columns. Those before are a counter and the digital lines.
      sensors.forEach((sensor, i) => {
        if (/ecg|ekg/i.test(sensor)) signal(at + columns.length - sensors.length + i, "ECG", Number(device["convertedValues"]) === 1 ? "mV" : "", Number(device["convertedValues"]) !== 1);
      });
      columns.forEach((name, i) => { if (/^(I\d|DI)$/.test(name)) plan.inputs.push({ index: at + i, name }); });
      at += columns.length;
    }
    return plan;
  }

  let unit = "";
  let lead: LeadCode | null = null;
  const moments: { rank: number; found: NonNullable<ReturnType<typeof readMoment>> }[] = [];
  table.header.forEach((line, i) => {
    const value = after(line);
    const rate = /(\d+(?:[.,]\d+)?)\s*(?:hertz|hz\b|samples?\s*(?:\/|per)\s*s|sps\b)/i.exec(line) ?? /(?:sampl\w*\s*(?:rate|freq\w*)|abtastrate|\bfs)\D*(\d+(?:[.,]\d+)?)/i.exec(line);
    if (rate) plan.rate ??= Number(rate[1]!.replace(",", ".")) || null;
    if (value && microvoltsPer(value) !== null) unit = value;
    lead ??= /^\W*(lead|ableitung|d[ée]rivation|derivaci)/i.test(line) ? leadFrom(value) : null;
    if (/watch\s?\d+,\d+/i.test(line)) { plan.device = value; plan.formatName = "Apple Watch"; }
    if (isBirth(line)) { plan.birthDate = value || null; return; }
    if (/^\W*(patient ?)?name\b/i.test(line)) { plan.name = value && value !== line ? value : null; return; }
    const found = readMoment(line, answers.dateOrder);
    if (found) moments.push({ found, rank: (/start|begin|record|aufnahme|aufzeichnung/i.test(line) ? 10 : /date|datum|time|zeit/i.test(line) ? 5 : 0) + (found.start.date ? 2 : 0) + (found.start.time ? 2 : 0) - i / 1000 });
  });
  if (plan.device && !plan.rate && table.header.some((line) => /\b512\b/.test(line))) plan.rate = 512; // other languages
  const top = moments.sort((a, b) => b.rank - a.rank)[0];
  if (top) [plan.start, plan.dateUnclear] = [top.found.start, top.found.unclear];

  const usable = table.columns.flatMap((c, index) => (c.role === "signal" ? [{ c, index, kind: kindFrom(c.name.replace(/_/g, " ")) }] : []));
  const asked = answers.channel === undefined ? undefined : usable.find((u) => String(u.index) === answers.channel);
  const named = usable.filter((u) => u.kind === "ecg");
  const chosen = asked ? [asked] : named.length ? named : usable.length === 1 && usable[0]!.kind === "unsure" ? usable : [];
  for (const { c, index } of chosen) {
    signal(index, c.name, c.unit || (chosen.length === 1 ? unit : ""));
    if (lead && chosen.length === 1) Object.assign(plan.signals[0]!, { lead, label: lead });
  }
  table.columns.forEach((c, index) => { if ((c.role === "flag" || c.role === "constant") && /button|event|marker|trigger|taste/i.test(c.name)) plan.inputs.push({ index, name: c.name }); });
  return plan;
}

const mostly = (values: readonly number[]) => values.filter((v) => !Number.isNaN(v));
/** Beat-to-beat times look like a signal but jump from value to value around 0.8 s. */
function isBeatList(c: Column): boolean {
  if (/\b(rr|r-r|nn|ibi)\b/i.test(c.name.replace(/_/g, " "))) return true;
  const v = mostly(c.values);
  if (c.name || v.length < 10) return false;
  const [low, high] = [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))];
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const rough = v.slice(1).reduce((sum, x, i) => sum + Math.abs(x - v[i]!), 0) / (v.length - 1) / (high - low || 1);
  const [a, b, c1, d] = high < 10 ? [0.15, 4, 0.3, 2] : [150, 4000, 300, 2000];
  return low > a && high < b && mean > c1 && mean < d && rough > 0.08;
}

const stem = (name: string) => name.toLowerCase().replace(/time_?stamp|time|data|value|_cal\b|[\s_[\]().-]+|\b(ms|uv|mv)\b/g, "");
const isTime = (c: Column) => /^(moment|clock|day|unix|excel|relative)/.test(c.role);

/** Each signal can have its own time column. Otherwise they share the first one. */
function timeFor(table: Table, signal: number): number | null {
  const times = table.columns.flatMap((c, i) => (isTime(c) && c.role !== "day" ? [i] : []));
  return times.find((i) => stem(table.columns[i]!.name) !== "" && stem(table.columns[i]!.name) === stem(table.columns[signal]!.name)) ?? times[0] ?? null;
}

/** Turns cells of a time column into seconds. Large numbers are taken from the first one, so no digit is lost. */
function timeReader(table: Table, index: number, scale: number, order: string | undefined): { read(cells: readonly string[]): number; first(): StartTime } {
  const { role } = table.columns[index]!;
  const day = role === "clock" ? table.columns.findIndex((c) => c.role === "day") : -1;
  if (role === "moment" || role === "clock") {
    let first: StartTime | null = null;
    let known = "";
    let base = 0;
    let offset: number | null = null;
    return {
      read(cells) {
        const text = day >= 0 ? `${cells[day] ?? ""} ${cells[index] ?? ""}` : (cells[index] ?? "");
        // Everything up to the seconds stays the same for a minute. Reading it again for each line is slow.
        const cut = text.lastIndexOf(":") + 1;
        const zone = /(?:Z|[-+]\d\d:?\d\d|[AP]M)$/i.exec(text);
        if (cut < 1) return NaN;
        const head = zone ? text : text.slice(0, cut);
        if (head !== known || !first) {
          const found = readMoment(text, order)?.start;
          if (!found?.time) return NaN;
          first ??= found;
          if (zone) {
            offset = found.offsetMin;
            return clockMs(found.date ?? { year: 2000, month: 1, day: 1 }, found.time) / 1000 - (offset ?? 0) * 60;
          }
          known = head;
          base = clockMs(found.date ?? { year: 2000, month: 1, day: 1 }, { ...found.time, second: 0 }) / 1000;
          if ((text.slice(text.search(/\d{1,2}:\d/)).match(/:/g) ?? []).length < 2) return base;
        }
        return base + Number(text.slice(cut).replace(",", "."));
      },
      first: () => first ?? NO_START,
    };
  }
  let zero: number | null = null;
  return {
    read(cells) {
      const v = table.number(cells[index] ?? "");
      if (Number.isNaN(v)) return NaN;
      zero ??= v;
      return (v - zero) * scale;
    },
    first() {
      if (zero === null) return NO_START;
      const ms = role === "excel" ? (zero - 25569) * 86400e3 : zero * scale * 1000;
      if (role === "relative") return NO_START;
      const at = new Date(Math.floor(ms));
      const second = at.getUTCSeconds() + Math.round(ms % 1000) / 1000;
      return startTime(validDate(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate()), validTime(at.getUTCHours(), at.getUTCMinutes(), Math.min(second, 59.999)), {
        offsetMin: role === "excel" ? null : 0, resolutionSec: role === "unix-s" && Number.isInteger(zero) ? 1 : 0.001,
      });
    },
  };
}

const SCALE: Partial<Record<Column["role"], number>> = { "unix-ns": 1e-9, "unix-us": 1e-6, "unix-ms": 1e-3, "unix-s": 1, excel: 86400, moment: 1, clock: 1 };

/** Seconds per unit of a time column that counts from zero. The heading says it, or only one reading makes an EKG. */
function relativeScale(c: Column, answer: string | undefined): number | null {
  if (answer) return Number(answer) || null;
  const unit = c.unit.toLowerCase();
  if (/^(s|sec|seconds?|sekunden)$/.test(unit)) return 1;
  if (/^(ms|msec|milliseconds?|millisekunden)$/.test(unit)) return 1e-3;
  if (/^(us|µs|μs)$/.test(unit)) return 1e-6;
  const step = steps(mostly(c.values)).typical;
  if (step === 1) return null; // milliseconds or a count of samples
  return [1, 1e-3, 1e-6].find((s) => step * s >= 0.00025 && step * s <= 0.02) ?? 1;
}

/** Numbers that keep coming, in parts, so that no array has to be copied as it grows. */
class Samples {
  private static readonly PART = 1 << 18;
  private readonly parts: Float32Array[] = [];
  length = 0;
  push(value: number): void {
    const at = this.length % Samples.PART;
    if (!at) this.parts.push(new Float32Array(Samples.PART));
    this.parts[this.parts.length - 1]![at] = value;
    this.length++;
  }
  dropMissingEnd(): void {
    while (this.length && Number.isNaN(this.parts[Math.floor((this.length - 1) / Samples.PART)]![(this.length - 1) % Samples.PART]!)) this.length--;
  }
  slice(from: number, to: number): Float32Array {
    const out = new Float32Array(to - from);
    for (let i = 0; i < out.length; ) {
      const at = (from + i) % Samples.PART;
      const part = this.parts[Math.floor((from + i) / Samples.PART)]!.subarray(at, at + out.length - i);
      out.set(part, i);
      i += part.length;
    }
    return out;
  }
}

/** Follows one time column and cuts it into runs where time jumps. */
class Timeline {
  readonly runs: { from: number; count: number; first: number; last: number }[] = [];
  jumpsBack = 0;
  hours = 0;
  private shift = 0;
  constructor(private readonly gap: number, private readonly step: number, private readonly clockOnly: boolean) {}
  /** False when this line has no time, so its sample does not count. */
  add(time: number, index: number): boolean {
    if (Number.isNaN(time)) return false;
    const run = this.runs[this.runs.length - 1];
    if (!run) { this.runs.push({ from: index, count: 1, first: time, last: time }); return true; }
    let t = time + this.shift;
    if (this.clockOnly && t < run.last - 43200) { this.shift += 86400; t += 86400; } // past midnight
    if (t < run.last - this.gap) { this.jumpsBack++; this.shift += run.last + this.step - t; t = run.last + this.step; }
    else if (t - run.last <= this.gap) { run.count++; run.last = Math.max(run.last, t); return true; }
    if (Math.abs(t - run.last - 3600) < 5) this.hours++;
    this.runs.push({ from: index, count: 1, first: t, last: t });
    return true;
  }
}

async function open(source: Source, answers: Answers): Promise<RawRecording> {
  const head = await source.bytes(0, 1 << 18);
  const table = findTable(firstLines(head, head.length === source.size) ?? []);
  if (!table) throw new Refusal("no-table", "There is no table of measurements in this text file. Ask for the recording as EDF.");
  const plan = readHeader(table, answers);
  if (FAROS_TEXT.test(source.name) && !plan.signals.some((s) => kindFrom(table.columns[s.index]!.name) === "ecg")) throw new Refusal(...farosText);
  const signals = table.columns.filter((c) => c.role === "signal");
  const timed = table.columns.find((c) => isTime(c) && c.role !== "day");
  if (!plan.signals.some((s) => s.lead || kindFrom(table.columns[s.index]!.name) === "ecg") && signals.some(isBeatList)) {
    throw new Refusal("beat-list", "This is a list of the times between heartbeats, not an EKG. The curve itself is in another file. Ask for it as EDF.");
  }
  if (timed && SCALE[timed.role] && plan.formatName !== "OpenSignals") {
    const shared = timeReader(table, table.columns.indexOf(timed), SCALE[timed.role]!, answers.dateOrder);
    if (steps(mostly(table.rows.map((line) => shared.read(table.split(line))))).typical > 1 / SLOWEST) throw new Refusal(...tooSlow);
  }

  // Everything that is missing is asked at once.
  const questions: Question[] = [];
  const ask = (id: Question["id"], text: string, options: Question["options"], number = false, suggestion: string | null = null) => questions.push({ id, text, options, number, suggestion });
  if (!plan.signals.length) {
    if (!signals.length) throw new Refusal("no-ecg", "No column of this file looks like an EKG.");
    ask("channel", "Which column is the EKG?", table.columns.flatMap((c, i) => (c.role === "signal" ? [{ value: String(i), label: c.name || `Column ${i + 1}` }] : [])));
  }
  const timeline = new Map<number, number>(); // signal column to time column
  const scales = new Map<number, number>();
  const rate = Number(answers.rate) || plan.rate;
  for (const { index } of plan.signals) {
    const at = plan.formatName === "OpenSignals" ? null : timeFor(table, index);
    if (at === null) continue;
    const column = table.columns[at]!;
    const scale = SCALE[column.role] ?? (answers.time === "count" ? null : relativeScale(column, answers.time));
    if (scale === null) {
      if (rate || answers.time === "count") continue;
      if (!questions.some((q) => q.id === "time")) {
        ask("time", `The column "${column.name || at + 1}" goes up by one. What does it count?`, [{ value: "0.001", label: "Milliseconds" }, { value: "count", label: "Samples" }]);
      }
      continue;
    }
    timeline.set(index, at);
    scales.set(at, scale);
  }
  const needsRate = plan.signals.some((s) => !timeline.has(s.index)) && !rate && !questions.some((q) => q.id === "time");
  if (needsRate) ask("rate", "How many samples per second does this file have?", RATES.map((value) => ({ value, label: value })), true);
  if (plan.signals.some((s) => !s.unit && !s.knownRaw) && !answers.unit) {
    const values = mostly(table.columns[plan.signals[0]!.index]!.values);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const reach = values.reduce((most, v) => Math.max(most, Math.abs(v - mean)), 0);
    ask("unit", "What unit are the values in?", [{ value: "mV", label: "Millivolts" }, { value: "uV", label: "Microvolts" }, { value: "raw", label: "Not known" }], false, reach < 15 ? "mV" : null);
  }
  const unclear = plan.dateUnclear || [...timeline.values()].some((at) => {
    const c = table.columns[at]!;
    const cell = c.role === "moment" ? c.cells.find(Boolean) : table.columns.find((o) => o.role === "day")?.cells.find(Boolean);
    return cell ? readMoment(cell, answers.dateOrder)?.unclear : false;
  });
  if (unclear) ask("dateOrder", "Which number is the day in the dates of this file?", [{ value: "day", label: "The first" }, { value: "month", label: "The second" }]);
  if (questions.length) {
    const shown = plan.signals[0]?.index ?? table.columns.findIndex((c) => c.role === "signal");
    throw new NeedsAnswers(plan.formatName === "Text" ? "Text file" : plan.formatName, questions, { lines: table.rows.slice(0, 5), values: Float32Array.from(table.columns[shown]!.values) });
  }

  // One pass over the whole file.
  const readers = [...new Set(timeline.values())].map((at) => {
    const reader = timeReader(table, at, scales.get(at)!, answers.dateOrder);
    const probe = timeReader(table, at, scales.get(at)!, answers.dateOrder);
    const { typical, finest } = steps(mostly(table.rows.map((line) => probe.read(table.split(line)))));
    if (typical > 1 / SLOWEST) throw new Refusal(...tooSlow);
    const c = table.columns[at]!;
    const line = new Timeline(Math.max(3 * typical, 2.5 * finest, 0.004) + 1e-9, typical, c.role === "clock" && !table.columns.some((o) => o.role === "day"));
    return { at, reader, line, finest, users: plan.signals.filter((s) => timeline.get(s.index) === at).map((s) => ({ index: s.index, samples: new Samples() })) };
  });
  const untimed = plan.signals.filter((s) => !timeline.has(s.index)).map((s) => ({ index: s.index, samples: new Samples() }));
  const words = table.columns.flatMap((c, index) => (c.role === "words" ? [{ index, name: c.name }] : []));
  const changes: { index: number; name: string; row: number; until: number; value: string; at: number; end: number; input: boolean }[] = [];
  const now = new Map<number, (typeof changes)[number]>();
  const rest = new Map<number, string>();
  let row = 0;
  let bad = 0;
  const watch = [...plan.inputs.map((w) => ({ ...w, input: true })), ...words.map((w) => ({ ...w, input: false }))];
  const elapsed = () => (readers[0] ? (readers[0].line.runs.at(-1)?.last ?? 0) : row / rate!);

  const take = (text: string) => {
    if (!text.trim()) return;
    const cells = table.split(text);
    for (const { reader, line, users } of readers) {
      if (!line.add(reader.read(cells), users[0]!.samples.length)) continue;
      for (const { index, samples } of users) { const v = table.number(cells[index] ?? ""); if (Number.isNaN(v)) bad++; samples.push(v); }
    }
    for (const { index, samples } of untimed) { const v = table.number(cells[index] ?? ""); if (Number.isNaN(v)) bad++; samples.push(v); }
    for (const { index, name, input } of watch) {
      const value = cells[index] ?? "";
      if (!rest.has(index)) rest.set(index, input ? value : "");
      const open = now.get(index);
      if (open?.value === value) { open.end = elapsed(); open.until = row; continue; }
      now.delete(index);
      if (value === rest.get(index) || value === "" || changes.length >= 5000) continue;
      const change = { index, name, input, value, row, until: row, at: elapsed(), end: elapsed() };
      changes.push(change);
      now.set(index, change);
    }
    row++;
  };
  const decoder = new TextDecoder(encodingOf(head)!);
  const stream = source.stream().getReader();
  let kept = "";
  let skip = table.skip;
  for (;;) {
    const { done, value } = await stream.read();
    kept += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = kept.split(/\r\n|\n|\r(?!$)/);
    kept = done ? "" : lines.pop()!;
    for (const line of lines) if (skip > 0) skip--; else take(line);
    if (done) break;
  }

  const warnings: Warning[] = [];
  const zero = Math.min(...readers.map((r) => r.line.runs[0]?.first ?? Infinity));
  const channels = plan.signals.map((s) => {
    const reader = readers.find((r) => r.at === timeline.get(s.index));
    const { samples } = (reader?.users ?? untimed).find((u) => u.index === s.index)!;
    let runs: RawRun[];
    if (reader) {
      const long = reader.line.runs.filter((r) => r.count > 1 && r.last > r.first);
      const shared = long.reduce((sum, r) => sum + r.count - 1, 0) / long.reduce((sum, r) => sum + r.last - r.first, 0);
      if (!(shared > 0)) throw new Refusal("no-ecg", "The times in this file do not move on, so the curve cannot be drawn.");
      runs = reader.line.runs.map((r) => {
        // A short run is rounded too much to measure. A long one shows how fast the recorder's clock really was.
        const own = (r.count - 1) / (r.last - r.first);
        const off = Math.abs((r.count - 1) / shared - (r.last - r.first));
        return { startSec: r.first - zero, count: r.count, rate: off > 2 * reader.finest && own > 0 && Number.isFinite(own) ? own : shared, load: async (from, to) => samples.slice(r.from + from, r.from + to) };
      });
    } else {
      samples.dropMissingEnd();
      runs = samples.length ? [{ startSec: 0, count: samples.length, rate: rate!, load: async (from, to) => samples.slice(from, to) }] : [];
    }
    const unit = s.unit || (s.knownRaw || answers.unit === "raw" ? "" : (answers.unit ?? ""));
    const micro = microvoltsPer(unit);
    const known = micro !== null;
    return {
      label: s.label, lead: s.lead, kind: "ecg" as const, unit: known ? "uV" : unit, scale: known ? ("stated" as const) : ("unknown" as const), origin: "stored" as const,
      runs: known && micro !== 1 ? runs.map((r): RawRun => ({ ...r, load: async (a, b) => (await r.load(a, b)).map((v) => v * micro) })) : runs,
    };
  });
  if (!channels.some((c) => c.runs.length)) throw new Refusal("no-ecg", "The EKG column of this file is empty.");

  const back = readers.reduce((sum, r) => sum + r.line.jumpsBack, 0);
  if (back) warnings.push({ code: "clock-jump", text: `The clock in this file jumps back ${back === 1 ? "once" : `${back} times`}. The curve goes on without a gap there, so clock times after it can be off.` });
  if (readers.some((r) => r.line.hours)) warnings.push({ code: "clock-jump", text: "There is a gap of exactly one hour. The recorder's clock may have been changed to summer time instead." });
  const total = channels.reduce((sum, c) => sum + c.runs.reduce((n, r) => n + r.count, 0), 0);
  if (bad > total * 0.01) warnings.push({ code: "bad-cells", text: `${Math.round((bad / (total + bad)) * 100)} % of the values could not be read and were left empty.` });

  const main = readers[0];
  let start = plan.start;
  if (main) {
    const { role } = table.columns[main.at]!;
    if (role === "relative") {
      const first = mostly(table.columns[main.at]!.values)[0]! * scales.get(main.at)!;
      if (first > 0 && first < 86400) start = shiftStart(start, first);
    } else {
      const own = main.reader.first();
      const early = readers.reduce((a, b) => ((b.line.runs[0]?.first ?? Infinity) < (a.line.runs[0]?.first ?? Infinity) ? b : a), main);
      start = role === "clock" && !own.date ? { ...own, date: plan.start.date } : early.reader.first();
    }
  }
  const markers = changes.map((c): RawMarker => {
    const at = c.at - (readers.length ? zero : 0);
    const more = { untilSec: c.until > c.row ? c.end - (readers.length ? zero : 0) : null };
    return c.input
      ? moment("button", at, "", `${c.name} = ${c.value} in line ${table.skip + c.row + 1}`, { ...more, doubt: `This is the input "${c.name}" of the recorder. The file does not say what was connected to it.` })
      : moment("comment", at, c.value, `${c.name} in line ${table.skip + c.row + 1}`, more);
  });
  return {
    name: source.name, format: "text", formatName: plan.formatName === "Text" && /shimmer/i.test(table.columns.map((c) => c.name).join()) ? "Shimmer" : plan.formatName,
    device: plan.device, start, channels, canShowGaps: readers.length > 0, buttonSupport: plan.inputs.length ? "yes" : plan.formatName === "Apple Watch" ? "no" : "unknown",
    markers, beatSets: [], warnings, person: { ...NOBODY, name: plan.name, birthDate: plan.birthDate }, sources: [source],
  };
}

const tooSlow = ["other-signal", "This table has less than ten values a second, so it is not an EKG. It may hold heart rates."] as const;
const FAROS_TEXT = /\.(asc|sdf)$/i;
const farosText = ["faros-text", "Text files from a Faros hold movement (ASC) or times between beats (SDF), not the EKG. Choose the .EDF file from the recorder."] as const;

export const text: Reader = {
  claims(head, source) {
    const lines = firstLines(head, head.length === source.size);
    return lines !== null && (findTable(lines) !== null || FAROS_TEXT.test(source.name));
  },
  open: async (source, { answers }) => {
    if (FAROS_TEXT.test(source.name) && !findTable(firstLines(await source.bytes(0, 1 << 16), source.size <= 1 << 16) ?? [])) throw new Refusal(...farosText);
    return [await open(source, answers)];
  },
};
