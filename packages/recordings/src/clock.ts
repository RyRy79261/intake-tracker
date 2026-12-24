import type { StartTime } from "./types";
import { clockMs } from "./start";

/** A moment in the recording whose real time is known: a button press that is also in the diary, for example. */
export interface Anchor {
  readonly elapsedSec: number;
  /** Real time in milliseconds since 1970. */
  readonly at: number;
  /** How exactly the two belong together, in seconds. A diary entry is good to a minute. One second if left out. */
  readonly withinSec?: number;
}

/**
 * The only place where seconds in a recording become real time and back. Every lane, card and strip uses the same one,
 * so a mark cannot sit in two places.
 */
export interface Clock {
  /** Real time in milliseconds since 1970. */
  toTime(elapsedSec: number): number;
  toElapsed(time: number): number;
  /** How far off a drawn time can be, in seconds, given what is known about the start and the recorder's clock. */
  uncertaintySec(elapsedSec: number): number;
  readonly basis: "file" | "corrected" | "matched";
}

/**
 * Recorder clocks run fast or slow. The worst one measured in our research, a Bittium Faros 360 against two other
 * recorders, was off by 228 parts per million: 20 seconds a day.
 */
export const DRIFT_PPM = 230;
const ANCHOR_SEC = 1;

const formats = new Map<string, Intl.DateTimeFormat>();
/** Minutes east of UTC in a zone at a real moment. */
export function zoneOffsetMin(zone: string, time: number): number {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", era: "short",
      year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
    formats.set(zone, format);
  }
  const whole = Math.floor(time / 1000) * 1000;
  const part: Record<string, string> = {};
  for (const { type, value } of format.formatToParts(whole)) part[type] = value;
  const local = clockMs(
    { year: part["era"] === "BC" ? 1 - +part["year"]! : +part["year"]!, month: +part["month"]!, day: +part["day"]! },
    { hour: +part["hour"]!, minute: +part["minute"]!, second: +part["second"]! },
  );
  return (local - whole) / 60000;
}

/**
 * A clock reading in a zone as a real moment. In the hour that a clock change repeats, the first pass is taken; in the
 * hour it skips, the reading is carried forward. `twice` tells the caller to ask.
 */
export function readingToTime(reading: number, zone: string): { time: number; twice: boolean } {
  const before = reading - zoneOffsetMin(zone, reading - 86400000) * 60000;
  const after = reading - zoneOffsetMin(zone, reading + 86400000) * 60000;
  const fits = [before, after].filter((time) => time + zoneOffsetMin(zone, time) * 60000 === reading);
  if (!fits.length) return { time: before, twice: false };
  return { time: Math.min(...fits), twice: fits.length === 2 && before !== after };
}

export type StartMoment = { readonly time: number; readonly twice: boolean };

/** The start the file states, as a real moment. Null when the file has no date or no time: then a person must say. */
export function startMoment(start: StartTime, zone: string): StartMoment | null {
  if (!start.date || !start.time) return null;
  const reading = clockMs(start.date, start.time);
  if (start.offsetMin !== null) return { time: reading - start.offsetMin * 60000, twice: false };
  return readingToTime(reading, zone);
}

/**
 * Builds the clock for a recording.
 *  - Nothing more: the file's start, read as a clock on the wall in `zone`.
 *  - One anchor: the start is corrected, the recorder's pace is trusted.
 *  - Two or more: pace is corrected too, in straight lines between the anchors. But only between anchors that are exact
 *    and far enough apart to say more about the pace than a recorder's clock can be off. Two diary entries an hour apart
 *    would stretch the recording by whole minutes, so those only correct the start.
 */
export function makeClock(start: StartTime, zone: string, anchors: readonly Anchor[] = []): Clock | null {
  const fixed = [...anchors].sort((a, b) => a.elapsedSec - b.elapsedSec);
  for (let i = 1; i < fixed.length; i++) {
    if (fixed[i]!.elapsedSec <= fixed[i - 1]!.elapsedSec || fixed[i]!.at <= fixed[i - 1]!.at) {
      throw new RangeError("Anchors must move forward in both the recording and real time.");
    }
  }
  const within = (anchor: Anchor) => anchor.withinSec ?? ANCHOR_SEC;
  let points: { elapsedSec: number; at: number }[] = [];
  let last: Anchor | null = null;
  for (const anchor of fixed) {
    if (last && ((within(anchor) + within(last)) / (anchor.elapsedSec - last.elapsedSec)) * 1e6 > DRIFT_PPM) continue;
    points.push(anchor);
    last = anchor;
  }
  let basis: Clock["basis"] = points.length > 1 ? "matched" : "corrected";
  if (points.length === 1) {
    const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    points = [{ elapsedSec: mean(fixed.map((f) => f.elapsedSec)), at: mean(fixed.map((f) => f.at)) }];
  }
  if (!fixed.length) {
    const stated = startMoment(start, zone);
    if (!stated) return null;
    points = [{ elapsedSec: 0, at: stated.time }];
    basis = "file";
  }
  const pieceFor = (value: number, key: "elapsedSec" | "at") => {
    let i = 0;
    while (i < points.length - 2 && value > points[i + 1]![key]) i++;
    const a = points[i]!;
    const b = points[i + 1];
    return { a, msPerSec: b ? (b.at - a.at) / (b.elapsedSec - a.elapsedSec) : 1000 };
  };
  const own = basis === "file" ? start.resolutionSec : Math.max(...fixed.map(within));
  return {
    basis,
    toTime(elapsedSec) {
      const { a, msPerSec } = pieceFor(elapsedSec, "elapsedSec");
      return a.at + (elapsedSec - a.elapsedSec) * msPerSec;
    },
    toElapsed(time) {
      const { a, msPerSec } = pieceFor(time, "at");
      return a.elapsedSec + (time - a.at) / msPerSec;
    },
    uncertaintySec(elapsedSec) {
      const first = points[0]!.elapsedSec;
      const last = points[points.length - 1]!.elapsedSec;
      if (points.length === 1) return own + (Math.abs(elapsedSec - first) * DRIFT_PPM) / 1e6;
      // Between two anchors the pace is known to about the anchors' own error. Outside, that error grows with distance.
      const beyond = Math.max(0, first - elapsedSec, elapsedSec - last);
      return own + (beyond * 2 * own) / (last - first);
    },
  };
}
