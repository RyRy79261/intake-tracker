/**
 * Periods as people write them: a day, first and last included, or a day with
 * a time ("2027-01-12T08:00"). On the wire they are instants, and the end is
 * the first moment that is no longer in it (contract.ts), so "to 12:00" ends
 * just before 12:00.
 *
 * The zone they were set in is kept with them. Without it, midnight in one
 * place and 18:00 in another are the same moment. Periods from before that
 * have none: they are always whole days.
 */
import type { Period, Timeline } from "@/lib/care/contract";
import { formatInstantInTimezone, getTimezoneOffsetAt, zonedWallClockToInstant } from "@/lib/timezone";
import { shiftDayKey } from "@intake/core/logical-day";

const DAY = 86_400_000;
type Edge = "start" | "end";

const dayAt = (t: number, zone: string): string => new Date(t + getTimezoneOffsetAt(t, zone) * 60_000).toISOString().slice(0, 10);
export const startOfDay = (day: string, zone: string): number | null => zonedWallClockToInstant(day, "00:00", zone);
/** The first moment after the day. */
export const endOfDay = (day: string, zone: string): number | null => startOfDay(shiftDayKey(day, 1), zone);
const isMidnight = (t: number, zone: string): boolean => startOfDay(dayAt(t, zone), zone) === t;

/**
 * A day, or a day with a time, as an instant. When the clocks go back a time
 * comes twice: the later one starts a period and the earlier one ends it, so
 * less is shared. Null: the clocks skip it that day.
 */
export function instantOf(moment: string, zone: string, edge: Edge): number | null {
  const [day, time] = moment.split("T") as [string, string?];
  if (!time) return edge === "start" ? startOfDay(day, zone) : endOfDay(day, zone);
  const wall = Date.parse(`${day}T${time}:00Z`);
  const found = [wall - DAY, wall + DAY]
    .map((near) => getTimezoneOffsetAt(near, zone))
    .filter((offset) => getTimezoneOffsetAt(wall - offset * 60_000, zone) === offset)
    .map((offset) => wall - offset * 60_000);
  if (!found.length) return null;
  return edge === "start" ? Math.max(...found) : Math.min(...found);
}

/** Back to a day, or a day with a time when it is not midnight. `own` is the zone it was set in, if known. */
export function momentOf(t: number, own: string | null | undefined, viewer: string, edge: Edge): string {
  // The noon of the day is what counts, so it reads as the same day a few hours away.
  if (!own) return dayAt(edge === "start" ? t + DAY / 2 : t - DAY / 2, viewer);
  const day = dayAt(t, own);
  if (!isMidnight(t, own)) return `${day}T${formatInstantInTimezone(t, own)}`;
  return edge === "start" ? day : shiftDayKey(day, -1);
}

export const dateText = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const written = (moment: string): string => {
  const [day, time] = moment.split("T") as [string, string?];
  return time ? `${dateText(day)}, ${time}` : dateText(day);
};
/** Said only when a time is, and the reader's clock shows another one. */
const elsewhere = (moment: string | null, t: number, own: string | null | undefined, viewer: string): string =>
  moment?.includes("T") && own && getTimezoneOffsetAt(t, own) !== getTimezoneOffsetAt(t, viewer) ? ` (${own.replaceAll("_", " ")} time)` : "";

/** "12 Jan 2027 to 13 Jan 2027", "12 Jan 2027, 08:00 to now", "All dates". */
export function periodText({ dataFrom, dataTo, zone: own }: Period, viewer: string): string {
  if (!dataFrom && dataTo === null) return "All dates";
  const from = dataFrom ? momentOf(dataFrom, own, viewer, "start") : null;
  const to = dataTo === null ? null : momentOf(dataTo, own, viewer, "end");
  if (from && from === to && !from.includes("T")) return dateText(from);
  const where = elsewhere(from, dataFrom, own, viewer) || elsewhere(to, dataTo ?? 0, own, viewer);
  return `${from ? written(from) : "The start"} to ${to ? written(to) : "now"}${where}`;
}

/** When access ends: "20 Jan 2027" (that day included), or "20 Jan 2027, 12:00". */
export function endText(expiresAt: number, own: string | null | undefined, viewer: string): string {
  const end = momentOf(expiresAt, own, viewer, "end");
  return `${written(end)}${elsewhere(end, expiresAt, own, viewer)}`;
}

/**
 * Whether an entry that has only a day falls partly outside a period that
 * starts or ends in the middle of that day. Nobody knows when it happened, so
 * it is left out. A period of whole days never cuts one.
 */
export function cutsDay({ dataFrom, dataTo, zone: own }: Period, t: number, zone: string): boolean {
  if (!own) return false;
  const day = dayAt(t, zone);
  const [start, end] = [startOfDay(day, zone) ?? t, endOfDay(day, zone) ?? t];
  return [dataFrom, dataTo].some((limit) => limit !== null && start < limit && limit < end && !isMidnight(limit, own));
}

/** An older page put before the newer ones. The counts are of the newest answer. */
export function withEarlier<T extends Timeline>(now: T, page: Timeline): T {
  return { ...now, rows: [...page.rows, ...now.rows], before: page.before };
}
