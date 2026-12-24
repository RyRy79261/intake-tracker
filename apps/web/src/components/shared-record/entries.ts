/**
 * Records into the entries a doctor reads. A meal is saved as many records at
 * one moment (each food, and the sugar, sodium, water... of each food). Read
 * one by one they say nothing, so they become one entry: what was eaten and
 * drunk, and one total per metric.
 */
import type { TimelineRow } from "@/lib/care/contract";
import { METRICS, METRIC_KEYS, type MetricKey } from "@/lib/care/metrics";

export interface Entry extends Pick<TimelineRow, "id" | "metric" | "at" | "zone" | "exact"> {
  lines: { title: string; detail: string }[];
  /** "Sodium 39 mg, Sugar 33 g". Empty when the lines say it all. */
  totals: string;
}

const UNIT: Partial<Record<MetricKey, string>> = {
  water: "ml",
  sodium: "mg",
  sugar: "g",
  potassium: "mg",
  caffeine: "mg",
  alcohol: "standard drinks",
};
/** These have a name of their own: the food or the drink. The others are only amounts. */
const NAMED: readonly MetricKey[] = ["eating", "alcohol", "caffeine"];
const isIntake = (row: TimelineRow) => row.metric === "eating" || row.metric in UNIT;

function amountText(metric: MetricKey, amount: number): string {
  const n = Number(amount.toFixed(1));
  return `${n} ${metric === "alcohol" && n === 1 ? "standard drink" : UNIT[metric]}`;
}

function intakeEntry(rows: readonly TimelineRow[]): Entry {
  const first = rows[0]!;
  const lines: Entry["lines"] = [];
  for (const metric of NAMED)
    for (const row of rows.filter((r) => r.metric === metric)) {
      // A drink with alcohol and caffeine is two records with one name; so is a food with either.
      const same = metric !== "eating" && rows.some((r) => r.title === row.title && NAMED.indexOf(r.metric) < NAMED.indexOf(metric));
      if (!same) lines.push({ title: row.title, detail: row.detail });
    }
  const sums = METRIC_KEYS.flatMap((metric) => {
    const amounts = rows.flatMap((r) => (r.metric === metric && r.amount !== null ? [r.amount] : []));
    return amounts.length ? [{ title: METRICS[metric].label, detail: amountText(metric, amounts.reduce((a, b) => a + b, 0)) }] : [];
  });
  return {
    id: first.id,
    metric: NAMED.find((m) => rows.some((r) => r.metric === m)) ?? first.metric,
    at: first.at,
    zone: first.zone,
    exact: first.exact,
    lines: lines.length ? lines : sums,
    totals: lines.length ? sums.map((s) => `${s.title} ${s.detail}`).join(", ") : "",
  };
}

/** One entry per moment for food, drink and what was in them; one per record for the rest. */
export function entriesOf(rows: readonly TimelineRow[]): Entry[] {
  const moments = new Map<string, TimelineRow[]>();
  for (const row of rows) {
    const key = isIntake(row) ? `${row.at} ${row.zone}` : row.id;
    const moment = moments.get(key);
    if (moment) moment.push(row);
    else moments.set(key, [row]);
  }
  return [...moments.values()].map((moment) => {
    const row = moment[0]!;
    return isIntake(row) ? intakeEntry(moment) : { ...row, lines: [{ title: row.title, detail: row.detail }], totals: "" };
  });
}

/** For the lanes: one mark per metric and moment, so no mark hides another. */
export function laneRows(rows: readonly TimelineRow[]): TimelineRow[] {
  return METRIC_KEYS.flatMap((metric) => entriesOf(rows.filter((r) => r.metric === metric)))
    .map(({ lines, totals, ...entry }) => {
      const [only] = lines;
      const single = lines.length === 1 && only;
      return {
        ...entry,
        amount: null,
        title: single ? only.title : METRICS[entry.metric].label,
        detail: [...(single ? [only.detail] : lines.map((l) => [l.title, l.detail].filter(Boolean).join(", "))), totals]
          .filter(Boolean)
          .join("\n"),
      };
    })
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
