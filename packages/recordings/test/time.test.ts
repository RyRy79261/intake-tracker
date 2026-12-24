import { describe, expect, it } from "vitest";
import { makeClock, startMoment, type StartTime } from "../src";
import { startTime } from "../src/start";
import { ready, named, wall } from "./help";
import { makeEdf } from "./make";

const at = (y: number, mo: number, d: number, h: number, mi: number, s = 0, more = {}): StartTime => startTime({ year: y, month: mo, day: d }, { hour: h, minute: mi, second: s }, more);
const BERLIN = "Europe/Berlin";
const JOBURG = "Africa/Johannesburg";
const HOUR = 3600;

// None of these may depend on the zone of the machine. CI runs them in two.
describe("clock", () => {
  it("reads the start as a clock on the wall in the given zone", () => {
    const start = at(2026, 3, 2, 22, 15, 30.25);
    expect(makeClock(start, BERLIN)!.toTime(0)).toBe(Date.UTC(2026, 2, 2, 21, 15, 30, 250));
    expect(makeClock(start, JOBURG)!.toTime(10)).toBe(Date.UTC(2026, 2, 2, 20, 15, 40, 250));
  });

  it("prefers the offset in the file", () => {
    expect(makeClock(at(2026, 3, 2, 22, 0, 0, { offsetMin: -300 }), BERLIN)!.toTime(0)).toBe(Date.UTC(2026, 2, 3, 3));
  });

  it("keeps real time running through both clock changes", () => {
    const autumn = makeClock(at(2026, 10, 24, 12, 0), BERLIN)!;
    // 24 hours later the clock on the wall shows 11:00, because an hour came twice.
    expect(new Date(autumn.toTime(24 * HOUR)).toLocaleTimeString("en-GB", { timeZone: BERLIN })).toBe("11:00:00");
    const spring = makeClock(at(2026, 3, 28, 12, 0), BERLIN)!;
    expect(new Date(spring.toTime(24 * HOUR)).toLocaleTimeString("en-GB", { timeZone: BERLIN })).toBe("13:00:00");
    expect(autumn.toElapsed(autumn.toTime(70 * HOUR))).toBeCloseTo(70 * HOUR, 6);
  });

  it("says when a start is in the hour that comes twice, and copes with the one that is skipped", () => {
    expect(startMoment(at(2026, 10, 25, 2, 30), BERLIN)).toEqual({ time: Date.UTC(2026, 9, 25, 0, 30), twice: true });
    expect(startMoment(at(2026, 10, 25, 3, 30), BERLIN)!.twice).toBe(false);
    expect(startMoment(at(2026, 3, 29, 2, 30), BERLIN)).toEqual({ time: Date.UTC(2026, 2, 29, 1, 30), twice: false });
    expect(startMoment(at(2026, 10, 25, 2, 30), JOBURG)!.twice).toBe(false);
  });

  it("does not make up a start", () => {
    expect(makeClock(startTime(null, null), BERLIN)).toBeNull();
    expect(makeClock(startTime(null, { hour: 9, minute: 0, second: 0 }), BERLIN)).toBeNull();
    // With one known moment it works even then.
    expect(makeClock(startTime(null, null), BERLIN, [{ elapsedSec: 60, at: 1_000_000 }])!.toTime(0)).toBe(940_000);
  });

  it("corrects a wrong start with one known moment, and the recorder's pace with two", () => {
    const start = at(2026, 3, 2, 22, 0);
    const true0 = Date.UTC(2026, 2, 2, 21) + 180_000; // the recorder was three minutes behind
    expect(makeClock(start, BERLIN, [{ elapsedSec: 100, at: true0 + 100_000 }])!.toTime(0)).toBe(true0);
    const day = 86400;
    const pace = 1000 * (1 + 228e-6);
    const clock = makeClock(start, BERLIN, [{ elapsedSec: 2.9 * day, at: true0 + 2.9 * day * pace }, { elapsedSec: 0.1 * day, at: true0 + 0.1 * day * pace }])!;
    expect(clock.basis).toBe("matched");
    expect(clock.toTime(1.5 * day)).toBeCloseTo(true0 + 1.5 * day * pace, 0);
    expect(clock.toElapsed(true0 + 2 * day * pace)).toBeCloseTo(2 * day, 3);
  });

  it("says how far off a time can be", () => {
    const file = makeClock(at(2026, 3, 2, 22, 0), BERLIN)!;
    expect(file.uncertaintySec(0)).toBe(1);
    expect(file.uncertaintySec(3 * 86400)).toBeCloseTo(1 + 59.6, 1);
    const matched = makeClock(at(2026, 3, 2, 22, 0), BERLIN, [{ elapsedSec: 0, at: 0 }, { elapsedSec: 3 * 86400, at: 3 * 86400_000 }])!;
    expect(matched.uncertaintySec(86400)).toBe(1);
  });

  it("does not take a pace from moments that are too inexact or too close together", () => {
    const start = at(2026, 3, 2, 22, 0);
    const clock = makeClock(start, BERLIN, [{ elapsedSec: 1000, at: 1_000_000, withinSec: 60 }, { elapsedSec: 1600, at: 1_720_000, withinSec: 60 }])!;
    expect(clock.basis).toBe("corrected");
    expect(clock.toTime(2000) - clock.toTime(1000)).toBe(1_000_000);
    expect(clock.toTime(1000)).toBe(1_060_000); // half way between what the two say
    expect(clock.uncertaintySec(1300)).toBe(60);
  });

  it("refuses known moments that run backwards", () => {
    expect(() => makeClock(at(2026, 3, 2, 22, 0), BERLIN, [{ elapsedSec: 0, at: 1000 }, { elapsedSec: 5, at: 900 }])).toThrow(RangeError);
  });
});

describe("one time line for everything", () => {
  it("puts a mark, its sample and its cell in the outline at the same moment after pauses", async () => {
    // A spike and a note at the same place, behind two pauses.
    const onsets = [0, 1, 2, 60, 61, 4000, 4001, 4002];
    const file = makeEdf({
      plus: "D", onsets, notes: (r) => (r === 6 ? ["+4001.37\x14here\x14"] : []),
      signals: [{ label: "ECG", n: 100, value: (r, i) => (r === 6 && i === 37 ? 5000 : 0) }],
    });
    const recording = await ready(named("x.edf", file));
    const [mark] = (await recording.marks()).markers;
    const [block] = await recording.read("ECG", 4001, 4002);
    const top = block!.values.indexOf(5000);
    expect(block!.startSec + top / block!.rate).toBeCloseTo(mark!.atSec, 9);
    const overview = await recording.overview("ECG");
    const highest = overview.max.reduce((best, v, i) => (v > (overview.max[best] ?? -Infinity) || Number.isNaN(overview.max[best]) ? i : best), 0);
    expect(Math.floor(mark!.atSec / overview.cellSec + 1e-9)).toBe(highest);
  });

  it("puts files that follow each other on one line and leaves the time between them empty", async () => {
    const piece = (time: string, base: number) => makeEdf({ start: ["02.03.26", time], onsets: [0, 1, 2, 3, 4], signals: [{ label: "ECG", n: 100, value: (r, i) => base + r * 100 + i }] });
    const files = [named("b.edf", piece("23.59.58", 1000)), named("a.edf", piece("23.59.53", 0)), named("c.edf", makeEdf({ start: ["03.03.26", "00.01.00"], onsets: [0], signals: [{ label: "ECG", n: 100, value: () => 7 }] }))];
    const recording = await ready(files);
    expect(wall(recording.info.start)).toBe("2026-03-02T23:59:53.000");
    expect(recording.info.files).toEqual(["a.edf", "b.edf", "c.edf"]);
    expect(recording.info.channels[0]!.runs.map((r) => r.startSec)).toEqual([0, 5, 67]);
    expect((await recording.read("ECG", 5, 5.01))[0]!.values[0]).toBe(1000);
  });
});
