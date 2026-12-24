import { describe, expect, it } from "vitest";
import type { TimelineRow } from "@/lib/care/contract";
import type { MetricKey } from "@/lib/care/metrics";
import { entriesOf, laneRows } from "@/components/shared-record/entries";

const T = Date.UTC(2026, 0, 12, 7);
let n = 0;
const row = (metric: MetricKey, title: string, detail: string, amount: number | null, at = T, zone = "Europe/Berlin"): TimelineRow => ({
  id: `${metric}-${++n}`,
  metric,
  at,
  zone,
  exact: "exact",
  title,
  detail,
  amount,
});

const MEAL = [
  row("caffeine", "Filter coffee", "250 ml", 95),
  row("eating", "Apple", "180 g", null),
  row("eating", "Plain yogurt", "60 g", null),
  row("sodium", "Sodium", "2 mg", 2),
  row("sodium", "Sodium", "30 mg", 30),
  row("sugar", "Sugar", "17 g", 17),
  row("sugar", "Sugar", "3.2 g", 3.2),
  row("water", "Water", "155 ml", 155),
  row("water", "Water", "52 ml", 52),
  row("water", "Water", "250 ml", 250),
];
const only = (...metrics: MetricKey[]) => MEAL.filter((r) => metrics.includes(r.metric));

describe("entriesOf", () => {
  it("keeps a drink whose name is also the name of a metric", () => {
    const [entry] = entriesOf([row("alcohol", "Water", "330 ml, 5%", 1.3), row("water", "Water", "300 ml", 300)]);
    expect(entry!.lines).toEqual([{ title: "Water", detail: "330 ml, 5%" }]);
  });

  it("reads a meal as one entry: what it was, then one total per metric", () => {
    expect(entriesOf(MEAL)).toEqual([
      {
        id: MEAL[0]!.id,
        metric: "eating",
        at: T,
        zone: "Europe/Berlin",
        exact: "exact",
        lines: [
          { title: "Apple", detail: "180 g" },
          { title: "Plain yogurt", detail: "60 g" },
          { title: "Filter coffee", detail: "250 ml" },
        ],
        totals: "Water 457 ml, Sodium 32 mg, Sugar 20.2 g, Caffeine 95 mg",
      },
    ]);
  });

  it("shows only the totals when the food is not shared or filtered out", () => {
    expect(entriesOf(only("sugar"))).toMatchObject([{ metric: "sugar", lines: [{ title: "Sugar", detail: "20.2 g" }], totals: "" }]);
    expect(entriesOf(only("sugar", "sodium"))).toMatchObject([
      { lines: [{ title: "Sodium", detail: "32 mg" }, { title: "Sugar", detail: "20.2 g" }], totals: "" },
    ]);
  });

  it("names a drink with alcohol and caffeine once, but keeps two helpings of one food", () => {
    const drink = [row("alcohol", "Irish coffee", "200 ml, 10% alcohol", 1), row("caffeine", "Irish coffee", "200 ml", 80)];
    expect(entriesOf(drink)).toMatchObject([
      { lines: [{ title: "Irish coffee", detail: "200 ml, 10% alcohol" }], totals: "Caffeine 80 mg, Alcohol 1 standard drink" },
    ]);
    expect(entriesOf([row("eating", "Toast", "30 g", null), row("eating", "Toast", "30 g", null)])[0]!.lines).toHaveLength(2);
  });

  it("keeps other moments, other zones and other kinds of record apart, in order", () => {
    const rows = [
      row("sugar", "Sugar", "1 g", 1),
      row("meds", "Bisoprolol", "2.5 mg, taken", null),
      row("meds", "Ramipril", "5 mg, taken", null),
      row("sugar", "Sugar", "2 g", 2, T, "Africa/Johannesburg"),
      row("sugar", "Sugar", "3 g", 3, T + 1),
    ];
    expect(entriesOf(rows).map((e) => [e.id, e.lines])).toEqual(rows.map((r) => [r.id, [{ title: r.title, detail: r.detail }]]));
  });
});

it("gives a lane one mark per moment, with everything on its card", () => {
  const marks = laneRows([...MEAL, row("weight", "81.4 kg", "", null, T - 1)]);
  expect(marks.map((r) => [r.metric, r.title, r.detail])).toEqual([
    ["weight", "81.4 kg", ""],
    ["caffeine", "Filter coffee", "250 ml\nCaffeine 95 mg"],
    ["eating", "Eating", "Apple, 180 g\nPlain yogurt, 60 g"],
    ["sodium", "Sodium", "32 mg"],
    ["sugar", "Sugar", "20.2 g"],
    ["water", "Water", "457 ml"],
  ]);
});
