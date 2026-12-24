/**
 * Periods as people write them: calendar days, first and last included. On
 * the wire they are instants, and the end is the first moment after the last
 * day (contract.ts).
 */
import type { Period, Timeline } from "@/lib/care/contract";
import { getTimezoneOffsetAt, zonedWallClockToInstant } from "@/lib/timezone";
import { shiftDayKey } from "@intake/core/logical-day";

const HALF_DAY = 12 * 3_600_000;

const dayAt = (t: number, zone: string): string => new Date(t + getTimezoneOffsetAt(t, zone) * 60_000).toISOString().slice(0, 10);
export const startOfDay = (day: string, zone: string): number | null => zonedWallClockToInstant(day, "00:00", zone);
/** The first moment after the day. */
export const endOfDay = (day: string, zone: string): number | null => startOfDay(shiftDayKey(day, 1), zone);

/*
 * Back to days. The noon of the day is what counts, so a period set in one
 * time zone still reads as the same days for a doctor, or for its owner while
 * travelling, a few hours away.
 */
export const firstDay = (start: number, zone: string): string => dayAt(start + HALF_DAY, zone);
export const lastDay = (end: number, zone: string): string => dayAt(end - HALF_DAY, zone);

export const dateText = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "12 Jan 2027 to 13 Jan 2027", "The start to now". */
export function periodText({ dataFrom, dataTo }: Period, zone: string): string {
  if (!dataFrom && dataTo === null) return "All dates";
  const from = dataFrom ? firstDay(dataFrom, zone) : null;
  const to = dataTo === null ? null : lastDay(dataTo, zone);
  if (from && from === to) return dateText(from);
  return `${from ? dateText(from) : "The start"} to ${to ? dateText(to) : "now"}`;
}

/** An older page put before the newer ones. The counts are of the newest answer. */
export function withEarlier<T extends Timeline>(now: T, page: Timeline): T {
  return { ...now, rows: [...page.rows, ...now.rows], before: page.before };
}
