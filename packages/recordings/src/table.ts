import { microvoltsPer, trimmed } from "./text";

/**
 * Finds the table of numbers in a text file: where it begins, what splits the columns, which sign is the decimal point,
 * what the columns are called and which of them hold time. It looks at the first part of the file only.
 */

export type TimeKind = "moment" | "day" | "clock" | "unix-ns" | "unix-us" | "unix-ms" | "unix-s" | "excel" | "relative";
export interface Column {
  readonly name: string;
  readonly unit: string;
  readonly role: "signal" | "constant" | "flag" | "counter" | "words" | "empty" | TimeKind;
  /** The numbers of the first lines. NaN where the cell is empty. */
  readonly values: readonly number[];
  readonly cells: readonly string[];
}
export interface Table {
  /** Lines before the first line of data. */
  readonly skip: number;
  readonly header: readonly string[];
  readonly rows: readonly string[];
  readonly split: (line: string) => string[];
  readonly number: (cell: string) => number;
  readonly columns: readonly Column[];
}

const MOMENT = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}[T ]+\d{1,2}:\d\d/;
const DAY = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/;
const CLOCK = /^\d{1,2}:\d\d(:\d\d)?([.,]\d+)?$/;
const EMPTY = /^(nan|null|n\/a|na|-|--)?$/i;
const POINT = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
const COMMA = /^[-+]?(\d+,?\d*|,\d+)([eE][-+]?\d+)?$/;
const TIMEISH = /time|zeit|temps|tiempo|\bt\b|\bms\b|seconds?|sekunden/i;

const bare = (cell: string) => cell.replace(/^\s*"?\s*|\s*"?\s*$/g, "");
const timeOf = (cell: string) => (MOMENT.test(cell) ? "moment" : DAY.test(cell) ? "day" : CLOCK.test(cell) ? "clock" : null);

/** The unit in a heading such as `EKG I [mV]`, `ecg_mV` or `Zeit [s]`. */
export function unitIn(name: string): string {
  const inside = /[[(]\s*([^\])]+?)\s*[\])]/.exec(name)?.[1];
  if (inside) return inside;
  return /(?:^|[^a-z])([uµμ]v|mcv|mv|ms|sec|seconds?|hz)(?:$|[^a-z])/i.exec(name)?.[1] ?? "";
}

function splitter(sep: string | null): (line: string) => string[] {
  if (sep === null) return (line) => [bare(line)];
  return (line) => {
    const cells = (sep === " " ? line.trim().split(/ +/) : line.split(sep)).map(bare);
    // Many programs end each line with the separator.
    while (cells.length > 1 && cells[cells.length - 1] === "") cells.pop();
    return cells;
  };
}

/** The median step, and the typical one without the jumps. Clock times are rounded, so single steps say little. */
export function steps(times: readonly number[]): { typical: number; finest: number } {
  const d = times.slice(1).map((t, i) => t - times[i]!).filter((x) => x >= 0).sort((a, b) => a - b);
  const finest = d.find((x) => x > 0) ?? 0;
  const limit = Math.max(4 * (d[d.length >> 1] ?? 0), 2.5 * finest);
  const usual = d.filter((x) => x <= limit);
  return { typical: usual.reduce((sum, x) => sum + x, 0) / (usual.length || 1), finest };
}

function describe(name: string, unit: string, cells: readonly string[], number: Table["number"]): Column {
  const values = cells.map(number);
  const numbers = values.filter((v) => !Number.isNaN(v));
  const make = (role: Column["role"]): Column => ({ name, unit, role, values, cells });
  if (cells.every((c) => EMPTY.test(c))) return make("empty");
  const time = timeOf(cells.find((c) => !EMPTY.test(c))!);
  if (time) return make(time);
  if (numbers.length < cells.filter((c) => !EMPTY.test(c)).length * 0.9) return make("words");
  const kinds = new Set(numbers).size;
  if (kinds <= 1) return make("constant");
  const d = numbers.slice(1).map((v, i) => v - numbers[i]!);
  const up = d.filter((x) => x > 0).length / d.length;
  const down = d.filter((x) => x < 0).length;
  const first = numbers[0]!;
  const { typical } = steps(numbers);
  if (up > 0.97 || (up > 0.9 && down === 0) || (down === 0 && TIMEISH.test(name) && !microvoltsPer(unit))) {
    if (first > 1e17) return make("unix-ns");
    if (first > 1e14) return make("unix-us");
    if (first > 1e11) return make("unix-ms");
    if (first > 1e8) return make("unix-s");
    if (first > 30000 && first < 70000 && typical < 1e-3) return make("excel");
    return make(typical === 1 && !TIMEISH.test(name) && !unit ? "counter" : "relative");
  }
  if (kinds <= 256 && up > 0.9 && d.filter((x) => x === 1).length > d.length * 0.9) return make("counter"); // runs round
  return make(kinds <= 2 ? "flag" : "signal");
}

/** `lines` are whole lines from the start of the file. Null when there is no table of numbers. */
export function findTable(lines: readonly string[]): Table | null {
  const named = /^"?sep=(.)"?$/.exec(lines[0] ?? "")?.[1];
  let best: { sep: string | null; comma: boolean; at: number; rows: number; width: number } | null = null;
  for (const sep of named ? [named] : ["\t", ";", ",", "|", " ", null]) {
    for (const comma of [false, true]) {
      if (sep === "," && comma) continue;
      const split = splitter(sep);
      const shape = comma ? COMMA : POINT;
      let width = 0;
      let at = 0;
      const consider = (end: number) => {
        const rows = end - at;
        if (width && rows && (!best || rows > best.rows || (rows === best.rows && width > best.width))) best = { sep, comma, at, rows, width };
      };
      lines.forEach((line, i) => {
        const cells = split(line);
        let numbers = 0;
        let words = 0;
        let bad = false;
        for (const cell of cells) {
          if (shape.test(cell)) numbers++;
          else if (EMPTY.test(cell) || timeOf(cell)) continue;
          else if (/^[A-Za-z_+][\w .+-]{0,30}$/.test(cell)) words++;
          else bad = true;
        }
        const fits = !bad && numbers > 0 && words <= 2;
        // Rows may end early where the last columns are empty.
        if (fits && width && cells.length <= width && cells.length >= width - 2) return;
        consider(i);
        width = fits ? cells.length : 0;
        at = i;
      });
      consider(lines.length);
    }
  }
  if (!best || (best as { rows: number }).rows < 10) return null;
  let { sep, comma } = best as { sep: string | null; comma: boolean };
  const { at, rows } = best as { at: number; rows: number };
  const body = lines.slice(at, at + rows);
  if (sep === "," && (best as { width: number }).width === 2) {
    // "153,787" is one number on many phones. Two columns would have a heading, a rising first one or a minus after the comma.
    const pairs = body.map((l) => l.split(","));
    const rising = pairs.every((p, i) => !i || Number(p[0]) >= Number(pairs[i - 1]![0]));
    const heading = /,\s*"?[A-Za-z]/.test(lines[at - 1] ?? "");
    if (!heading && !rising && pairs.every((p) => /^[-+]?\d+$/.test(p[0]!) && /^\d+$/.test(p[1] ?? "0"))) [sep, comma] = [null, true];
  }
  const split = splitter(sep);
  const number = (cell: string) => (EMPTY.test(cell) ? NaN : Number(comma ? cell.replace(",", ".") : cell));
  const cells = body.map(split);
  const width = cells.reduce((most, c) => Math.max(most, c.length), 0);

  // Above the numbers there may be a line of names and below it one of units.
  const header = lines.slice(0, at);
  const title = (i: number) => {
    const line = header[i];
    if (line === undefined) return null;
    const names = split(line);
    return names.length >= width - (width > 2 ? 1 : 0) && names.some((n) => /[A-Za-z]/.test(n)) && !names.some((n) => timeOf(n)) ? names : null;
  };
  let names = width > 1 || header.length <= 1 ? title(at - 1) : null;
  let units: string[] | null = null;
  const isUnit = (n: string) => microvoltsPer(n) !== null || /^(ms|s|sec|m?g|ohms?|kohms?|%|no_units|n\.?u\.?|yyyy.*|cal)$/i.test(n);
  if (names?.every((n) => !n || isUnit(n)) && title(at - 2)) [units, names] = [names, title(at - 2)];
  const used = units ? 2 : names ? 1 : 0;
  const columns = Array.from({ length: width }, (_, k) => {
    const name = trimmed(names?.[k] ?? "").replace(/^#\s*/, "");
    return describe(name, units?.[k] ?? unitIn(name), cells.map((c) => c[k] ?? ""), number);
  });
  return { skip: at, header: header.slice(0, header.length - used), rows: body, split, number, columns };
}
