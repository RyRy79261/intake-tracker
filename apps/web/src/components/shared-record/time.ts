/** Clock times on the doctor's pages: always 24 hours, always in a named zone. */
import { getTimezoneOffsetAt } from "@/lib/timezone";

export const SEC = 1000;
export const MIN = 60 * SEC;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

// Zones only ever change their clock on a quarter hour.
const offsets = new Map<string, number>();
export function offsetMs(t: number, zone: string): number {
  const key = `${zone} ${Math.floor(t / (15 * MIN))}`;
  let offset = offsets.get(key);
  if (offset === undefined) {
    if (offsets.size > 50_000) offsets.clear();
    offsets.set(key, (offset = getTimezoneOffsetAt(t, zone) * MIN));
  }
  return offset;
}

/** The wall clock at `t`, as ISO text without a zone: "2027-01-12T14:29:07.000". */
export const wallText = (t: number, zone: string): string => new Date(t + offsetMs(t, zone)).toISOString().slice(0, 23);
export const dayKey = (t: number, zone: string): string => wallText(t, zone).slice(0, 10);
export const clock = (t: number, zone: string, seconds = false): string => wallText(t, zone).slice(11, seconds ? 19 : 16);

/** The moment a wall clock (as milliseconds, read as if UTC) shows in the zone. */
export function fromWall(wall: number, zone: string): number {
  const guess = wall - offsetMs(wall, zone);
  return wall - offsetMs(guess, zone);
}

type DateStyle = "short" | "long" | "tick";
const STYLES: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { weekday: "short", day: "numeric", month: "short" },
  long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  tick: { day: "numeric", month: "short" },
};
const formatters = new Map<DateStyle, Intl.DateTimeFormat>();
/** A calendar day in words, from its key ("2027-01-12"). */
export function dayText(key: string, style: DateStyle = "long"): string {
  let f = formatters.get(style);
  if (!f) formatters.set(style, (f = new Intl.DateTimeFormat("en-GB", { ...STYLES[style], timeZone: "UTC" })));
  return f.format(Date.parse(`${key}T12:00:00Z`));
}

export const momentText = (t: number, zone: string, seconds = false): string =>
  `${dayText(dayKey(t, zone), "short")}, ${clock(t, zone, seconds)}`;

export const zoneName = (zone: string): string => zone.replaceAll("_", " ");

export const plural = (n: number, word: string): string => `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;

/** "40 s", "12 min", "3.5 h". */
export function lengthText(sec: number): string {
  if (sec < 90) return `${Math.max(1, Math.round(sec))} s`;
  if (sec < 5400) return `${Math.round(sec / 60)} min`;
  return `${Number((sec / 3600).toFixed(1))} h`;
}

/** The zone most entries were logged in: the one the page and the lanes use. */
export function mainZone(rows: readonly { zone: string }[], otherwise: string): string {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.zone, (n.get(r.zone) ?? 0) + 1);
  let best = otherwise;
  let most = 0;
  for (const [zone, count] of n) if (count > most) [best, most] = [zone, count];
  return best;
}

const TICKS = [1, 2, 5, 10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000].map(
  (s) => s * SEC,
);

/** Marks for a time axis, on round times of the zone's own clock. */
export function axisTicks(from: number, to: number, width: number, zone: string, space = 84): { t: number; x: number; text: string }[] {
  const span = to - from;
  if (!(span > 0) || !(width > 0)) return [];
  const step = TICKS.find((s) => (s / span) * width >= space) ?? Math.ceil((span * space) / width / DAY) * DAY;
  const out: { t: number; x: number; text: string }[] = [];
  const end = to + offsetMs(to, zone);
  for (let wall = Math.ceil((from + offsetMs(from, zone)) / step) * step; wall <= end; wall += step) {
    const t = fromWall(wall, zone);
    const x = ((t - from) / span) * width;
    if (x <= 24 || x >= width - 24) continue;
    const text = wallText(t, zone);
    const midnight = text.slice(11, 19) === "00:00:00";
    out.push({ t, x, text: midnight && step >= MIN ? dayText(text.slice(0, 10), "tick") : text.slice(11, step < MIN ? 19 : 16) });
  }
  return out;
}
