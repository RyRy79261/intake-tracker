import { describe, expect, it } from "vitest";
import { cutsDay, endText, instantOf, momentOf, periodText } from "@/lib/care/period";

const BERLIN = "Europe/Berlin";
const HOUR = 3_600_000;

describe("a day with a time", () => {
  it("is that minute where it was set, and comes back as it was given", () => {
    expect(instantOf("2027-01-12T08:00", BERLIN, "start")).toBe(Date.UTC(2027, 0, 12, 7));
    expect(instantOf("2027-07-12T08:00", BERLIN, "end")).toBe(Date.UTC(2027, 6, 12, 6));
    expect(instantOf("2027-01-12T08:00", "Asia/Kolkata", "start")).toBe(Date.UTC(2027, 0, 12, 2, 30));
    for (const zone of [BERLIN, "America/New_York", "Asia/Kolkata", "UTC"])
      for (const edge of ["start", "end"] as const)
        for (const moment of ["2027-01-12", "2027-01-12T08:00", "2027-03-28T23:59", "2027-10-31"])
          expect(momentOf(instantOf(moment, zone, edge)!, zone, "Pacific/Auckland", edge), `${zone} ${moment} ${edge}`).toBe(moment);
  });

  it("shares less when the clocks go back, and does not exist when they skip it", () => {
    // 02:30 comes twice on 31 October 2027, at 00:30 and 01:30 UTC.
    expect(instantOf("2027-10-31T02:30", BERLIN, "start")).toBe(Date.UTC(2027, 9, 31, 1, 30));
    expect(instantOf("2027-10-31T02:30", BERLIN, "end")).toBe(Date.UTC(2027, 9, 31, 0, 30));
    expect(instantOf("2027-03-28T02:30", BERLIN, "start")).toBeNull();
    expect(instantOf("2027-03-28T02:30", "Africa/Johannesburg", "start")).not.toBeNull();
  });

  it("treats midnight as a whole day", () => {
    expect(instantOf("2027-01-13T00:00", BERLIN, "end")).toBe(instantOf("2027-01-12", BERLIN, "end"));
    expect(momentOf(instantOf("2027-01-13T00:00", BERLIN, "end")!, BERLIN, BERLIN, "end")).toBe("2027-01-12");
  });
});

it("writes times, and says whose clock when the reader's is another", () => {
  const period = { dataFrom: Date.UTC(2027, 0, 12, 7), dataTo: Date.UTC(2027, 0, 13, 11), zone: BERLIN };
  expect(periodText(period, BERLIN)).toBe("12 Jan 2027, 08:00 to 13 Jan 2027, 12:00");
  expect(periodText(period, "Africa/Johannesburg")).toBe("12 Jan 2027, 08:00 to 13 Jan 2027, 12:00 (Europe/Berlin time)");
  expect(periodText({ ...period, dataTo: null }, BERLIN)).toBe("12 Jan 2027, 08:00 to now");
  // Whole days read the same everywhere.
  expect(periodText({ dataFrom: Date.UTC(2027, 0, 11, 23), dataTo: Date.UTC(2027, 0, 12, 23), zone: BERLIN }, "America/Los_Angeles")).toBe("12 Jan 2027");
  expect(endText(Date.UTC(2027, 0, 13, 11), BERLIN, BERLIN)).toBe("13 Jan 2027, 12:00");
  expect(endText(Date.UTC(2027, 0, 13, 23), BERLIN, "UTC")).toBe("13 Jan 2027");
});

it("cuts a day only with a time inside it", () => {
  const noon = Date.UTC(2027, 0, 12, 11);
  const at = (day: number) => Date.UTC(2027, 0, day, 6);
  const upTo = (dataTo: number, zone: string | null = BERLIN) => ({ dataFrom: 0, dataTo, zone });
  expect(cutsDay(upTo(noon), at(12), BERLIN)).toBe(true);
  expect(cutsDay({ dataFrom: noon, dataTo: null, zone: BERLIN }, noon + 5 * HOUR, BERLIN)).toBe(true);
  expect(cutsDay(upTo(noon), at(11), BERLIN)).toBe(false);
  expect(cutsDay(upTo(noon, null), at(12), BERLIN)).toBe(false);
  // Midnight in Berlin is inside a New York day, but these are whole days.
  expect(cutsDay(upTo(Date.UTC(2027, 0, 12, 23)), noon, "America/New_York")).toBe(false);
});
