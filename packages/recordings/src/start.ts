import type { StartTime } from "./types";

type DateParts = NonNullable<StartTime["date"]>;
type TimeParts = NonNullable<StartTime["time"]>;

/** Dates that recorders and anonymisers write when they do not know the real one. */
function placeholder({ year, month, day }: DateParts): boolean {
  if (year < 1990) return true;
  if (month === 1 && day === 1 && year <= 2006) return true;
  return year === 2011 && month === 11 && day === 11;
}

export function validDate(year: number, month: number, day: number): DateParts | null {
  if (![year, month, day].every(Number.isInteger) || year < 1 || month < 1 || month > 12 || day < 1) return null;
  return day <= new Date(Date.UTC(year < 100 ? 2000 : year, month, 0)).getUTCDate() ? { year, month, day } : null;
}

export function validTime(hour: number, minute: number, second: number): TimeParts | null {
  const whole = Number.isInteger(hour) && Number.isInteger(minute);
  return whole && hour >= 0 && hour < 24 && minute >= 0 && minute < 60 && second >= 0 && second < 60 ? { hour, minute, second } : null;
}

export function startTime(
  date: DateParts | null,
  time: TimeParts | null,
  more: { resolutionSec?: number; offsetMin?: number | null; zoneHint?: string | null; doubt?: string | null } = {},
): StartTime {
  const doubt =
    more.doubt ?? (date && placeholder(date) ? "This date looks like a placeholder, not the day of the recording." : null);
  return {
    date,
    time,
    resolutionSec: more.resolutionSec ?? 1,
    offsetMin: more.offsetMin ?? null,
    zoneHint: more.zoneHint ?? null,
    doubt,
  };
}

export const NO_START = startTime(null, null);

/** Milliseconds on a clock without a zone. Only for sums and differences of clock readings, never a real moment. */
export function clockMs(date: DateParts, time: TimeParts): number {
  const ms = Date.UTC(2000, date.month - 1, date.day, time.hour, time.minute) + time.second * 1000;
  // Years below 100 would be read as 19xx, so the year is added separately.
  const base = new Date(Date.UTC(2000, date.month - 1, date.day));
  const shifted = new Date(base);
  shifted.setUTCFullYear(date.year, date.month - 1, date.day);
  return ms + (shifted.getTime() - base.getTime());
}

/** The start moved by some seconds, for files whose first sample is not at the stated time. */
export function shiftStart(start: StartTime, seconds: number): StartTime {
  if (!seconds || !start.time) return start;
  const noDate = !start.date;
  const moved = clockMs(start.date ?? { year: 2000, month: 6, day: 15 }, start.time) + seconds * 1000;
  // Split whole seconds off first: a fraction such as 0.8999 must survive.
  const whole = Math.floor(moved / 1000);
  const at = new Date(whole * 1000);
  const second = at.getUTCSeconds() + Math.round((moved / 1000 - whole) * 1e6) / 1e6;
  return {
    ...start,
    date: noDate ? null : { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate() },
    time: { hour: at.getUTCHours(), minute: at.getUTCMinutes(), second },
  };
}

/** `20130125105919.123456+0100`, as HL7 and DICOM write moments. Missing parts at the end are allowed. */
export function compactDateTime(text: string): StartTime {
  const m = /^\s*(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?(?:\.(\d+))?\s*([-+]\d{4})?/.exec(text);
  if (!m) return NO_START;
  const date = m[3] ? validDate(+m[1]!, +m[2]!, +m[3]) : null;
  const time = m[5] ? validTime(+m[4]!, +m[5], +(m[6] ?? 0) + (m[7] ? Number(`0.${m[7]}`) : 0)) : null;
  const zone = m[8];
  return startTime(date, time, {
    resolutionSec: !m[6] ? 60 : m[7] && /[1-9]/.test(m[7]) ? 10 ** -m[7].length : 1,
    offsetMin: zone ? (zone[0] === "-" ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(3)) : null,
  });
}
