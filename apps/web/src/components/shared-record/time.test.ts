import { describe, expect, it } from "vitest";
import { HOUR, MIN, SEC, axisTicks, clock, dayKey, fromWall, lengthText, mainZone, momentText } from "@/components/shared-record/time";

const BERLIN = "Europe/Berlin";

it("reads the clock of the zone, on both sides of a clock change", () => {
  const before = Date.UTC(2027, 2, 28, 0, 59, 59);
  expect(clock(before, BERLIN, true)).toBe("01:59:59");
  expect(clock(before + SEC, BERLIN, true)).toBe("03:00:00");
  expect(dayKey(Date.UTC(2027, 0, 11, 23), BERLIN)).toBe("2027-01-12");
  expect(momentText(Date.UTC(2027, 0, 12, 13, 29), BERLIN)).toBe("Tue 12 Jan, 14:29");
});

it("finds the moment a clock shows", () => {
  for (const t of [Date.UTC(2027, 0, 12, 13), Date.UTC(2027, 6, 1, 12), Date.UTC(2027, 2, 28, 5)]) {
    const offset = Date.parse(`${dayKey(t, BERLIN)}T${clock(t, BERLIN, true)}Z`);
    expect(fromWall(offset, BERLIN)).toBe(t);
  }
});

describe("the time axis", () => {
  const at = Date.UTC(2027, 0, 12, 13);
  it("puts marks on round times, wide enough apart, inside the edges", () => {
    for (const span of [10 * SEC, MIN, 10 * MIN, HOUR, 6 * HOUR, 72 * HOUR, 400 * 24 * HOUR]) {
      const ticks = axisTicks(at + 7123, at + 7123 + span, 936, BERLIN);
      expect(ticks.length).toBeGreaterThan(2);
      ticks.forEach((tick, i) => {
        expect(tick.x).toBeGreaterThan(24);
        expect(tick.x).toBeLessThan(912);
        if (i) expect(tick.x - ticks[i - 1]!.x).toBeGreaterThan(80);
      });
    }
  });
  it("names midnights by their day and stays on whole hours through a clock change", () => {
    const from = Date.UTC(2027, 2, 27, 12);
    const texts = axisTicks(from, from + 48 * HOUR, 936, BERLIN).map((t) => t.text);
    expect(texts).toContain("28 Mar");
    expect(texts.every((t) => /Mar$|:00$/.test(t))).toBe(true);
  });
  it("has none without a width", () => expect(axisTicks(at, at + HOUR, 0, BERLIN)).toEqual([]));
});

it("uses the zone most entries were logged in", () => {
  expect(mainZone([{ zone: "UTC" }, { zone: BERLIN }, { zone: BERLIN }], "Asia/Tokyo")).toBe(BERLIN);
  expect(mainZone([], "Asia/Tokyo")).toBe("Asia/Tokyo");
});

it("says lengths shortly", () => {
  expect([0.4, 40, 720, 12_600].map(lengthText)).toEqual(["1 s", "40 s", "12 min", "3.5 h"]);
});
