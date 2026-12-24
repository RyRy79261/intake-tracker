import { describe, expect, it } from "vitest";
import type { OpenEkg } from "@/components/shared-record/ekg";
import { paperOf, rateRange, rateScale, rateY } from "@/components/shared-record/trace";

const ekg = (...heartRate: number[]) => ({ overview: { heartRate: Float32Array.from(heartRate), heartBinSec: 10 } }) as unknown as OpenEkg;

describe("the heart rate chart", () => {
  it("has an axis that holds every value, in round steps", () => {
    expect(rateScale(ekg(60, 120))).toEqual([40, 60, 80, 100, 120, 140]);
    expect(rateScale(ekg(48, 190))).toEqual([40, 80, 120, 160, 200]);
    for (const [low, high] of [[70, 72], [61, 99], [20, 30], [35, 230]] as const) {
      const scale = rateScale(ekg(low, NaN, high));
      expect(scale[0]).toBeLessThanOrEqual(low);
      expect(scale.at(-1)).toBeGreaterThanOrEqual(high);
      expect(rateY(high, scale, 200)).toBeLessThan(rateY(low, scale, 200));
    }
  });

  it("has no axis without a clear heart rate", () => {
    expect(rateScale(ekg(NaN, NaN))).toEqual([]);
    expect(rateRange(ekg(NaN), 0, 10)).toBeNull();
  });

  it("gives the range of the window only", () => {
    expect(rateRange(ekg(60, 80, NaN, 120), 0, 25)).toEqual([60, 80]);
    expect(rateRange(ekg(60, 80, NaN, 120), 500, 600)).toBeNull();
  });
});

describe("the EKG paper", () => {
  const sheet = (heights: number[], unit = "uV") =>
    ({
      series: heights.map((_, i) => ({ id: `lead ${i}`, kind: "lead", channels: [`${i}`] })),
      on: heights.map((_, i) => `lead ${i}`),
      outlines: Object.fromEntries(heights.map((height, i) => [`lead ${i}`, { height }])),
      info: { channels: heights.map((_, i) => ({ id: `${i}`, unit })) },
    }) as unknown as OpenEkg;

  it("has the shape of real paper: 25 mm a second, 10 mm to the millivolt", () => {
    const { perUnit, small, big, text } = paperOf(sheet([1500]), 1000, 260, 10);
    const mm = 1000 / 10 / 25;
    expect(small).toEqual({ sec: 0.04, px: mm });
    expect(big.px).toBeCloseTo(5 * mm);
    expect(perUnit * 1000).toBeCloseTo(10 * mm);
    expect(text).toBe("Small box 0.04 s, 0.1 mV. Large box 0.2 s, 0.5 mV.");
  });

  it("halves the height of beats too tall for their strip, and says so", () => {
    const { perUnit, text } = paperOf(sheet([2500, 1000, 1000]), 1000, 260, 10);
    expect(perUnit * 2500).toBeLessThan(260 / 3);
    expect(text).toBe("Small box 0.04 s, 0.2 mV. Large box 0.2 s, 1 mV.");
  });

  it("gives every lead its own strip, on a large line", () => {
    const { zero, big } = paperOf(sheet([1000, 1000, 1000]), 1000, 260, 10);
    expect(new Set(zero).size).toBe(3);
    for (const y of zero) expect(y / big.px).toBeCloseTo(Math.round(y / big.px));
    expect(zero.at(-1)).toBeLessThan(260);
  });

  it("keeps many leads apart at every zoom", () => {
    for (const leads of [1, 2, 3, 6, 8, 12])
      for (const span of [4, 10, 15, 60]) {
        const { zero } = paperOf(sheet(Array(leads).fill(1000)), 900, 260, span);
        zero.forEach((y, i) => {
          expect(y).toBeGreaterThan((260 / leads) * i);
          expect(y).toBeLessThanOrEqual((260 / leads) * (i + 1));
        });
      }
  });

  it("draws one line a second and millivolt further out", () => {
    const { small, text } = paperOf(sheet([1500]), 1000, 260, 60);
    expect(small).toBeNull();
    expect(text).toBe("Lines every 1 s and 1 mV.");
  });

  it("claims no millivolts when the file gives no unit", () => {
    expect(paperOf(sheet([300], ""), 1000, 260, 10).text).toBe("Lines every 0.2 s. The file does not say how high a millivolt is.");
  });
});
