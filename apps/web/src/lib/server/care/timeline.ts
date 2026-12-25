/**
 * What a doctor reads, built from the synced copy in Neon.
 *
 * Two rules:
 *  - Only the metrics in the scope are queried, so nothing else is ever in
 *    memory to leak.
 *  - Every row is written field by field below. Notes (except a food's own
 *    description), the text sent to an AI, skip reasons, device ids and AI
 *    reports are never selected.
 */
import "server-only";
import { and, count, desc, eq, gt, inArray, isNull, lt, max, not, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@intake/db/client";
import {
  bloodPressureRecords,
  defecationRecords,
  doseLogs,
  eatingRecords,
  intakeRecords,
  journalEntries,
  prescriptions,
  substanceRecords,
  urinationRecords,
  weightRecords,
} from "@intake/db/schema";
import { placeLabel, severityWord } from "@intake/core/journal";
import type { Period, Timeline, TimelineRow } from "@/lib/care/contract";
import type { MetricCounts, MetricKey } from "@/lib/care/metrics";
import { cutsDay } from "@/lib/care/period";
import { decryptRowFields } from "@/lib/server/field-vault";

/** The most rows one answer holds. The page asks again for older ones. */
export const PAGE_ROWS = 5000;

/** The stored intake types ("salt" is sodium in mg). */
const INTAKE_TYPE = { water: "water", sodium: "salt", sugar: "sugar", potassium: "potassium" } as const;
const INTAKE_KEYS = Object.keys(INTAKE_TYPE) as (keyof typeof INTAKE_TYPE)[];
const SUBSTANCE_KEYS = ["caffeine", "alcohol"] as const;

/** When a dose was taken or skipped. Very old logs have no such time. */
const doseAt = sql<number>`COALESCE(${doseLogs.actionTimestamp}, ${doseLogs.createdAt})`.mapWith(Number);
const doseLogged = inArray(doseLogs.status, ["taken", "skipped"]);

const num = (n: number, digits = 1): string => String(Number(n.toFixed(digits)));
const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const joined = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(", ");

function safeZone(zone: string): string {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

/**
 * An entry saved without a title got the start of its words as one
 * (`titleFromWords`). Then the words are the title: a cut-off line above the
 * same text says nothing.
 */
function journalTitle(finding: string, words: string): string {
  const start = finding.match(/^(.*?)(?:…|\.\.\.)$/s)?.[1];
  return start && words.replace(/\s+/g, " ").startsWith(start) ? words : finding;
}

/** Milliseconds, `from` included and `to` not. A record dated after now is not shown yet. */
interface Span {
  from: number;
  to: number;
  /** Which journal entries that have only a day may be shown (`wholeDays`). */
  days: SQL | undefined;
  period: Period;
}
const spanOf = (p: Period, days: SQL | undefined, now: number, before?: number | null): Span => ({
  days,
  period: p,
  from: p.dataFrom,
  to: Math.min(p.dataTo ?? Infinity, now + 1, before ?? Infinity),
});

type RowFields = Pick<TimelineRow, "title" | "detail"> & Partial<Pick<TimelineRow, "exact" | "amount">>;
const row = (
  metric: MetricKey,
  r: { id: string; timestamp: number; timezone: string },
  fields: RowFields,
): TimelineRow => ({ id: `${metric}-${r.id}`, metric, at: r.timestamp, zone: safeZone(r.timezone), exact: "exact", amount: null, ...fields });

/** Live rows of one person inside the span. */
const live = (t: { userId: PgColumn; deletedAt: PgColumn }, userId: string) =>
  and(eq(t.userId, userId), isNull(t.deletedAt));
const within = (at: PgColumn | SQL<number>, span: Span) => sql`${at} >= ${span.from} AND ${at} < ${span.to}`;

type Reader = (userId: string, span: Span, scope: ReadonlySet<MetricKey>) => Promise<TimelineRow[]>;

const readIntake: Reader = async (userId, span, scope) => {
  const keys = INTAKE_KEYS.filter((k) => scope.has(k));
  if (!keys.length) return [];
  const t = intakeRecords;
  const rows = await db
    .select({ id: t.id, type: t.type, amount: t.amount, timestamp: t.timestamp, timezone: t.timezone })
    .from(t)
    .where(and(live(t, userId), within(t.timestamp, span), inArray(t.type, keys.map((k) => INTAKE_TYPE[k]))))
    .orderBy(desc(t.timestamp))
    .limit(PAGE_ROWS + 1);
  return rows.flatMap((r) => {
    const key = keys.find((k) => INTAKE_TYPE[k] === r.type);
    if (!key) return [];
    const unit = { water: "ml", sodium: "mg", sugar: "g", potassium: "mg" }[key];
    return [row(key, r, { title: sentence(key), detail: `${num(r.amount)} ${unit}`, amount: r.amount })];
  });
};

const readSubstances: Reader = async (userId, span, scope) => {
  const keys = SUBSTANCE_KEYS.filter((k) => scope.has(k));
  if (!keys.length) return [];
  const t = substanceRecords;
  const rows = await db
    .select({
      id: t.id,
      type: t.type,
      amountMg: t.amountMg,
      drinks: t.amountStandardDrinks,
      abvPercent: t.abvPercent,
      volumeMl: t.volumeMl,
      description: t.description,
      timestamp: t.timestamp,
      timezone: t.timezone,
    })
    .from(t)
    .where(and(live(t, userId), within(t.timestamp, span), inArray(t.type, keys)))
    .orderBy(desc(t.timestamp))
    .limit(PAGE_ROWS + 1);
  return rows.flatMap((r) => {
    const key = keys.find((k) => k === r.type);
    if (!key) return [];
    const volume = r.volumeMl ? `${num(r.volumeMl)} ml` : null;
    const amount = key === "caffeine" ? r.amountMg : r.drinks;
    const abv = key === "alcohol" && r.abvPercent ? `${num(r.abvPercent)}% alcohol` : null;
    return [row(key, r, { title: r.description.trim() || sentence(key), detail: joined(volume, abv), amount })];
  });
};

const readEating: Reader = async (userId, span, scope) => {
  if (!scope.has("eating")) return [];
  const t = eatingRecords;
  // `note` here is the food's own description ("Lentil soup").
  const rows = await db
    .select({ id: t.id, food: t.note, grams: t.grams, timestamp: t.timestamp, timezone: t.timezone })
    .from(t)
    .where(and(live(t, userId), within(t.timestamp, span)))
    .orderBy(desc(t.timestamp))
    .limit(PAGE_ROWS + 1);
  return rows.map((r) => row("eating", r, { title: r.food?.trim() || "Food", detail: r.grams ? `${num(r.grams)} g` : "" }));
};

const readWeight: Reader = async (userId, span, scope) => {
  if (!scope.has("weight")) return [];
  const t = weightRecords;
  const rows = await db
    .select({ id: t.id, weight: t.weight, timestamp: t.timestamp, timezone: t.timezone })
    .from(t)
    .where(and(live(t, userId), within(t.timestamp, span)))
    .orderBy(desc(t.timestamp))
    .limit(PAGE_ROWS + 1);
  return rows.map((r) => row("weight", r, { title: `${num(r.weight, 2)} kg`, detail: "" }));
};

/** Blood pressure and the heart rate saved with it: two metrics, each only when allowed. */
const readBloodPressure: Reader = async (userId, span, scope) => {
  const [bp, hr] = [scope.has("bp"), scope.has("hr")];
  if (!bp && !hr) return [];
  const t = bloodPressureRecords;
  const rows = await db
    .select({
      id: t.id,
      timestamp: t.timestamp,
      timezone: t.timezone,
      ...(bp && { systolic: t.systolic, diastolic: t.diastolic, position: t.position, arm: t.arm }),
      ...(hr && { heartRate: t.heartRate, irregular: t.irregularHeartbeat }),
    })
    .from(t)
    .where(and(live(t, userId), within(t.timestamp, span), bp ? undefined : hasPulse))
    .orderBy(desc(t.timestamp))
    .limit(PAGE_ROWS + 1);
  return rows.flatMap((r) => [
    ...(r.systolic !== undefined
      ? [row("bp", r, { title: `${r.systolic}/${r.diastolic} mmHg`, detail: joined(sentence(r.position ?? ""), `${r.arm} arm`) })]
      : []),
    ...(r.heartRate != null
      ? [row("hr", r, { title: `${r.heartRate} bpm`, detail: r.irregular ? "The monitor showed an irregular heartbeat" : "" })]
      : []),
  ]);
};
const hasPulse = sql`${bloodPressureRecords.heartRate} IS NOT NULL`;

const readBathroom =
  (metric: "urination" | "defecation", t: typeof urinationRecords | typeof defecationRecords): Reader =>
  async (userId, span, scope) => {
    if (!scope.has(metric)) return [];
    const rows = await db
      .select({ id: t.id, amount: t.amountEstimate, timestamp: t.timestamp, timezone: t.timezone })
      .from(t)
      .where(and(live(t, userId), within(t.timestamp, span)))
      .orderBy(desc(t.timestamp))
      .limit(PAGE_ROWS + 1);
    return rows.map((r) => row(metric, r, { title: sentence(metric), detail: sentence(r.amount?.trim() ?? "") }));
  };

const readDoses: Reader = async (userId, span, scope) => {
  if (!scope.has("meds")) return [];
  const t = doseLogs;
  const rows = await db
    .select({
      id: t.id,
      // An unlisted medicine (no prescription) carries its own name.
      medicine: sql<string | null>`COALESCE(${prescriptions.genericName}, ${t.medicineName})`,
      timestamp: doseAt,
      actionTimestamp: t.actionTimestamp,
      timezone: t.timezone,
      status: t.status,
      kind: t.kind,
      scheduledTime: t.scheduledTime,
      doseAmount: t.doseAmount,
      doseUnit: t.doseUnit,
      doseMg: t.doseMg,
    })
    .from(t)
    // The name of a deleted prescription still belongs to the doses taken from
    // it. Scoped to the person, so a dose never resolves to someone else's.
    .leftJoin(prescriptions, and(eq(t.prescriptionId, prescriptions.id), eq(prescriptions.userId, userId)))
    .where(and(live(t, userId), doseLogged, within(doseAt, span)))
    .orderBy(desc(doseAt))
    .limit(PAGE_ROWS + 1);
  return rows.map((r) => {
    const amount = r.doseAmount ?? r.doseMg;
    const dose = amount !== null && `${num(amount, 3)} ${r.doseUnit ?? "mg"}`;
    const what = r.kind === "prn" ? `${r.status} as needed` : `${r.status} (due ${r.scheduledTime})`;
    return row("meds", r, {
      title: r.medicine ?? "Medicine",
      detail: sentence(joined(dose, what)),
      exact: r.actionTimestamp === null ? "about" : "exact",
    });
  });
};

const readJournal: Reader = async (userId, span, scope) => {
  if (!scope.has("journal")) return [];
  const t = journalEntries;
  const rows = await db
    .select({
      id: t.id,
      words: t.words,
      finding: t.finding,
      places: t.places,
      severity: t.severity,
      timePrecision: t.timePrecision,
      timestamp: t.timestamp,
      timezone: t.timezone,
    })
    .from(t)
    .where(and(live(t, userId), within(t.timestamp, span), span.days))
    .orderBy(desc(t.timestamp))
    .limit(PAGE_ROWS + 1);
  // Checked again on what was read: an entry can change after `wholeDays` looked.
  const shown = rows.filter((r) => r.timePrecision !== "day" || !cutsDay(span.period, r.timestamp, safeZone(r.timezone)));
  return shown.map((stored) => {
    const r = decryptRowFields("journalEntries", stored, userId);
    const where = r.places.map(placeLabel).join("; ");
    const strength = r.severity !== null && `${r.severity}/10 ${severityWord(r.severity)}`;
    const words = r.words.trim();
    const about = joined(where, strength);
    const title = journalTitle(r.finding.trim(), words) || "Entry";
    return row("journal", r, {
      title,
      detail: [words && words !== title && `“${words}”`, about].filter(Boolean).join(" "),
      exact: r.timePrecision === "approx" ? "about" : r.timePrecision === "day" ? "day" : "exact",
    });
  });
};

/**
 * Leaves out the journal entries that have only a day, when the period starts
 * or ends in the middle of it. Near a limit only the ones checked here are let
 * through, so one that arrives later is neither shown nor counted.
 */
async function wholeDays(userId: string, period: Period, scope: readonly MetricKey[]): Promise<SQL | undefined> {
  const limits = [period.dataFrom, period.dataTo].filter((limit) => limit !== null && limit > 0) as number[];
  if (!period.zone || !limits.length || !scope.includes("journal")) return undefined;
  const t = journalEntries;
  // The longest day has 25 hours.
  const near = and(
    eq(t.timePrecision, "day"),
    or(...limits.map((limit) => and(gt(t.timestamp, limit - 90_000_000), lt(t.timestamp, limit + 90_000_000)))),
  )!;
  const rows = await db.select({ id: t.id, timestamp: t.timestamp, timezone: t.timezone }).from(t).where(and(live(t, userId), near));
  const whole = rows.filter((r) => !cutsDay(period, r.timestamp, safeZone(r.timezone))).map((r) => r.id);
  return whole.length ? or(not(near), inArray(t.id, whole)) : not(near);
}

const READERS: Reader[] = [
  readIntake,
  readSubstances,
  readEating,
  readWeight,
  readBloodPressure,
  readBathroom("urination", urinationRecords),
  readBathroom("defecation", defecationRecords),
  readDoses,
  readJournal,
];

/** How many records each metric has in the span, and when the newest of them last changed. */
interface Tally {
  counts: Partial<MetricCounts>;
  newest: number | null;
}

type Counted = PgTable & { userId: PgColumn; deletedAt: PgColumn; serverUpdatedAt: PgColumn };

/**
 * The live rows of a table in the span, and the newest server stamp among
 * them. Not of the others: when those changed is not the doctor's business.
 */
async function tally(
  table: Counted,
  userId: string,
  inSpan: SQL | undefined,
  type?: { column: PgColumn; values: readonly string[] },
): Promise<{ type: string | null; n: number; newest: number | null }[]> {
  const typeOf = type ? sql<string | null>`${type.column}` : sql<string | null>`NULL`;
  const query = db
    .select({
      type: typeOf,
      n: count(),
      newest: max(table.serverUpdatedAt),
    })
    .from(table as PgTable)
    .where(and(live(table, userId), inSpan, type && inArray(type.column, [...type.values])));
  const rows = await (type ? query.groupBy(type.column) : query);
  return rows.map((r) => ({ ...r, newest: r.newest === null ? null : Number(r.newest) }));
}

async function tallyAll(userId: string, span: Span, scope: ReadonlySet<MetricKey>): Promise<Tally> {
  const counts: Partial<MetricCounts> = {};
  for (const key of scope) counts[key] = 0;
  const stamps: number[] = [];
  const jobs: Promise<void>[] = [];
  const add = (
    table: Counted,
    inSpan: SQL | undefined,
    keyOf: (type: string | null) => MetricKey | undefined,
    type?: { column: PgColumn; values: readonly string[] },
  ) =>
    jobs.push(
      tally(table, userId, inSpan, type).then((rows) => {
        for (const r of rows) {
          const key = keyOf(r.type);
          if (!key) continue;
          counts[key] = r.n;
          if (r.newest !== null) stamps.push(r.newest);
        }
      }),
    );

  const intake = INTAKE_KEYS.filter((k) => scope.has(k));
  if (intake.length)
    add(intakeRecords, within(intakeRecords.timestamp, span), (t) => intake.find((k) => INTAKE_TYPE[k] === t), {
      column: intakeRecords.type,
      values: intake.map((k) => INTAKE_TYPE[k]),
    });
  const substances = SUBSTANCE_KEYS.filter((k) => scope.has(k));
  if (substances.length)
    add(substanceRecords, within(substanceRecords.timestamp, span), (t) => substances.find((k) => k === t), {
      column: substanceRecords.type,
      values: substances,
    });
  for (const [key, table] of [
    ["eating", eatingRecords],
    ["weight", weightRecords],
    ["bp", bloodPressureRecords],
    ["urination", urinationRecords],
    ["defecation", defecationRecords],
  ] as const)
    if (scope.has(key)) add(table, within(table.timestamp, span), () => key);
  if (scope.has("journal")) add(journalEntries, and(within(journalEntries.timestamp, span), span.days), () => "journal");
  if (scope.has("hr")) add(bloodPressureRecords, and(within(bloodPressureRecords.timestamp, span), hasPulse), () => "hr");
  if (scope.has("meds")) add(doseLogs, and(within(doseAt, span), doseLogged), () => "meds");

  await Promise.all(jobs);
  return { counts, newest: stamps.length ? Math.max(...stamps) : null };
}

/** How many records each metric has in a period: the numbers on the Filter buttons. */
export async function countRecords(
  userId: string,
  period: Period,
  scope: readonly MetricKey[],
  now = Date.now(),
): Promise<Partial<MetricCounts>> {
  return (await tallyAll(userId, spanOf(period, await wholeDays(userId, period, scope), now), new Set(scope))).counts;
}

/** The newest rows of the period (or the newest before `before`), oldest first. */
export async function readTimeline(
  userId: string,
  period: Period,
  scope: readonly MetricKey[],
  { before, now = Date.now(), pageRows = PAGE_ROWS }: { before?: number | null | undefined; now?: number; pageRows?: number } = {},
): Promise<Timeline> {
  const allowed = new Set(scope);
  const days = await wholeDays(userId, period, scope);
  const [{ counts, newest }, ...parts] = await Promise.all([
    tallyAll(userId, spanOf(period, days, now), allowed),
    ...READERS.map((read) => read(userId, spanOf(period, days, now, before), allowed)),
  ] as const);
  const all = (parts as TimelineRow[][]).flat().sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  let rows = all.slice(0, pageRows);
  let cut: number | null = null;
  const next = all[pageRows];
  if (next) {
    // Rows of one moment stay together: the next page starts at that moment.
    const whole = rows.filter((r) => r.at > next.at);
    if (whole.length) rows = whole;
    cut = whole.length ? next.at + 1 : next.at;
  }
  return { rows: rows.reverse(), before: cut, counts, dataUpTo: newest };
}
