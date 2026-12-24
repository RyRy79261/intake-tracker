import { describe, expect, it } from "vitest";
import type { OpenEkg } from "@/components/shared-record/ekg";
import { rateRange, rateScale, rateY } from "@/components/shared-record/trace";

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
