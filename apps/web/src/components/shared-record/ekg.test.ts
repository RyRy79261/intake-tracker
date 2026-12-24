import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { centred, makeClock, openFiles, type Marker } from "@intake/recordings";
import { Ekg, heartRateAt, startField, toMarks, type OpenEkg } from "@/components/shared-record/ekg";
import { clampSpan, meetsReach, reachOf } from "@/components/shared-record/lanes";
import type { TimelineRow } from "@/lib/care/contract";
// The package's test helper, which it does not export.
// eslint-disable-next-line no-restricted-imports
import { heartbeat, makeEdf } from "../../../../../packages/recordings/test/make";

const BERLIN = "Europe/Berlin";
const HOUR = 3_600_000;
const START = Date.UTC(2027, 0, 12, 13);

/** Ten minutes, with the button pressed after 2 and 6 minutes. */
function recording(date = "12.01.27", more: { leads?: number } = {}): File {
  const ecg = (label: string) => ({ label, n: 125, value: (s: number, i: number) => Math.round(heartbeat(s + i / 125, 0.75)) });
  const data = makeEdf({
    start: [date, "14.00.00"],
    recording: "Startdate X X X DEVTYPE=Faros180_TZ=+0100",
    onsets: Array.from({ length: 600 }, (_, i) => i),
    signals: [
      ...(more.leads === 2 ? [ecg("ECG I"), ecg("ECG II")] : [ecg("ECG")]),
      { label: "Marker", unit: "", n: 1, value: (s) => (s === 120 || s === 360 ? 1 : 0) },
    ],
  });
  return new File([data], "holter.edf");
}
const library = async () => ({ openInBackground: (files: readonly File[], type: "ecg", answers = {}) => openFiles(files, type, answers), centred, makeClock });
const fresh = () => new Ekg(BERLIN, library as never);
async function opened(file = recording()): Promise<[Ekg, () => OpenEkg]> {
  const ekg = fresh();
  await ekg.open([file]);
  return [ekg, () => {
    const state = ekg.get();
    if (state.status !== "open") throw new Error(JSON.stringify(state));
    return state;
  }];
}
const row = (at: number): TimelineRow => ({ id: String(at), metric: "journal", at, zone: BERLIN, exact: "exact", title: "x", detail: "", amount: null });

afterEach(() => vi.restoreAllMocks());

describe("an EKG file", () => {
  it("is put on the real time axis, with its presses and heart rate", async () => {
    const [ekg, now] = await opened();
    expect([now().from, now().to]).toEqual([START, START + 600_000]);
    expect(now().marks.map((m) => [m.title, m.at - START])).toEqual([["Button pressed", 120_000], ["Button pressed", 360_000]]);
    expect(heartRateAt(now(), START + 200_000)).toBe(80);
    expect(heartRateAt(now(), START - 1)).toBeNull();
    expect(heartRateAt(now(), START + 600_000)).toBeNull();
    expect(startField(now(), BERLIN)).toBe("2027-01-12T14:00:00");
    ekg.close();
    expect(ekg.get()).toEqual({ status: "none", problem: null });
  });

  it("moves everything when the start is corrected, and back", async () => {
    const [ekg, now] = await opened();
    ekg.startAt(START + HOUR);
    expect(now().from).toBe(START + HOUR);
    expect(now().marks[0]!.at).toBe(START + HOUR + 120_000);
    ekg.useFileTime();
    expect(now().from).toBe(START);
  });

  it("follows a press matched to an entry, and refuses two in the wrong order", async () => {
    const [ekg, now] = await opened();
    const [first, second] = now().marks;
    expect(ekg.match(first!.id, START + 420_000)).toBe(true);
    expect(now().marks.map((m) => m.at - START)).toEqual([420_000, 660_000]);
    expect(ekg.doubt(now())).toContain("only exact to the minute");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(ekg.match(second!.id, START + 60_000)).toBe(false);
    expect(now().fixes).toHaveLength(1);
    expect(ekg.match(first!.id, null)).toBe(true);
    expect(now().from).toBe(START);
  });

  it("reads the samples around a window, and drops an answer that comes too late", async () => {
    const [ekg, now] = await opened();
    await Promise.all([ekg.want(10, 10), ekg.want(300, 10)]);
    expect(now().raw).toMatchObject({ from: 295, to: 315 });
    const { z, rate } = now().raw!.traces[0]!;
    expect(z).toHaveLength(20 * rate);
    expect(Math.max(...z)).toBeGreaterThan(800);
  });

  it("changes the lead and keeps the corrected time", async () => {
    const [ekg, now] = await opened(recording("12.01.27", { leads: 2 }));
    ekg.startAt(START + HOUR);
    const other = now().info.channels.find((c) => c.kind === "ecg" && c.id !== now().overview.channel)!;
    await ekg.showLead(other.id);
    expect(now().overview.channel).toBe(other.id);
    expect(now().from).toBe(START + HOUR);
  });

  it("says why a file cannot be opened, and stays usable", async () => {
    const ekg = fresh();
    await ekg.open([new File(["%PDF-1.7 nothing here"], "letter.pdf")]);
    expect(ekg.get()).toMatchObject({ status: "none", problem: expect.stringMatching(/\w{3,}/) });
    await ekg.open([recording()]);
    expect(ekg.get().status).toBe("open");
  });

  it("asks when a file leaves something open, then goes on with the answer", async () => {
    const lines = ["ecg", ...Array.from({ length: 2000 }, (_, i) => Math.round(heartbeat(i / 125, 0.75)))].join("\n");
    const ekg = fresh();
    await ekg.open([new File([lines], "strip.csv")]);
    const asked = ekg.get();
    if (asked.status !== "asking") throw new Error(asked.status);
    await ekg.answer(Object.fromEntries(asked.ask.questions.map((q) => [q.id, q.id === "rate" ? "125" : (q.suggestion ?? q.options[0]!.value)])));
    const state = ekg.get();
    expect(state).toMatchObject({ status: "open", clock: null });
    // The start is not in the file: once entered, there is a clock.
    ekg.startAt(START);
    expect(ekg.get()).toMatchObject({ from: START, to: START + 16_000 });
  });

  it("forgets the first file when a second is opened, or when it is cancelled", async () => {
    const ekg = fresh();
    const slow = ekg.open([recording("10.01.27")]);
    await ekg.open([recording()]);
    await slow;
    expect(ekg.get()).toMatchObject({ status: "open", from: START });
    const again = ekg.open([recording()]);
    ekg.close();
    await again;
    expect(ekg.get().status).toBe("none");
  });

  it("opens a real recorder's file", async () => {
    const file = path.resolve(process.cwd(), "../../packages/recordings/fixtures/faros180.edf");
    const [, now] = await opened(new File([readFileSync(file)], "faros180.edf"));
    expect(now().info.device).toBe("Bittium Faros 180");
  });
});

it("keeps every press when a file has more marks than a page can show", () => {
  const marker = (atSec: number, kind: Marker["kind"]) => ({ kind, atSec, untilSec: null, text: "x" }) as Marker;
  const marks = toMarks([...Array.from({ length: 5000 }, (_, i) => marker(i, "noise")), marker(9000, "button"), marker(1, "wave")]);
  expect(marks).toHaveLength(1500);
  expect(marks.at(-1)).toMatchObject({ sec: 9000, title: "Button pressed", detail: "x" });
  expect(new Set(marks.map((m) => m.id)).size).toBe(1500);
});

describe("what the lanes show", () => {
  const day = [row(START), row(START + 24 * HOUR)];
  it("is all entries, and a recording from the same days", async () => {
    const [, now] = await opened();
    expect(reachOf([row(START + HOUR)], now())[0]).toBeLessThan(START);
    // From another year: the log stays readable, and the page says so.
    const [, far] = await opened(recording("12.01.20"));
    expect(reachOf(day, far())).toEqual(reachOf(day, null));
    expect(meetsReach(far(), reachOf(day, far()))).toBe(false);
    expect(meetsReach(now(), reachOf(day, now()))).toBe(true);
    // Without any entries the recording is all there is.
    expect(meetsReach(far(), reachOf([], far()))).toBe(true);
  });
  it("stays inside what there is", () => {
    expect(clampSpan(null, [0, 100])).toEqual([0, 100]);
    expect(clampSpan([-20, 10], [0, 100])).toEqual([0, 30]);
    expect(clampSpan([90, 120], [0, 100])).toEqual([70, 100]);
    expect(clampSpan([-50, 500], [0, 100])).toEqual([0, 100]);
  });
});
