import { describe, expect, it } from "vitest";
import { bytesOf, fixture, ready, samples, wall } from "./help";
import type { Answers } from "../src";

/** Real files against the values other readers give for them. See fixtures/README.md. */
interface Lead { rate: number | null; count: number; first: (number | null)[]; mid: [number, (number | null)[]]; startSec: number }
interface Expected { start: string | null; leads: Record<string, Lead>; marks: number[] | null; beats?: number[]; codes?: string[]; seconds?: number }
const expected = JSON.parse(new TextDecoder().decode(bytesOf("expected.json"))) as Record<string, Expected>;

const MORE: Record<string, string[]> = {
  "100.hea": ["100.dat", "100.atr"],
  "041s.hea": ["041s01.hea", "041s01.dat", "041s02.hea", "041s02.dat"],
  "formats/binformats.hea": Array.from({ length: 10 }, (_, i) => `formats/binformats.d${i}`),
};
const ANSWERS: Record<string, Answers> = { "shimmer.csv": { unit: "mV" }, "formats/binformats.hea": { channel: "0" } };
const FORMAT: Record<string, string> = {
  "faros180.edf": "edf", "besa-edfplus.edf": "edf", "100.hea": "wfdb", "041s.hea": "wfdb", "formats/binformats.hea": "wfdb", "example.scp": "scp", "hl7.xml": "aecg",
  "muse.xml": "muse-xml", "philips.xml": "philips-xml", "mortara.dcm": "dicom", "apple-watch.csv": "text", "bitalino.txt": "text", "shimmer.csv": "text",
};
/** The last 0.472 s are a test pulse of the machine, not a recording. */
const SHORTER: Record<string, number> = { "philips.xml": 236 };

const near = (got: number | undefined, want: number | null) => (want === null ? Number.isNaN(got) : Math.abs(got! - want) <= Math.max(0.02, Math.abs(want) * 2e-5));

describe.each(Object.entries(expected))("%s", (name, want) => {
  const open = () => ready([name, ...(MORE[name] ?? [])].map(fixture), ANSWERS[name]);

  it("has the format, start, rate and values that other readers give", async () => {
    const recording = await open();
    const { info } = recording;
    expect(info.format).toBe(FORMAT[name]);
    expect(wall(info.start)?.slice(0, 23) ?? null).toBe(want.start === null ? null : want.start.includes(".") ? want.start.replace(/(\.\d+)$/, (f) => f.slice(0, 4).padEnd(4, "0")) : `${want.start}.000`);
    for (const [label, lead] of Object.entries(want.leads)) {
      const channel = info.channels.find((c) => c.label === label)!;
      expect(channel, label).toBeDefined();
      expect(channel.runs.reduce((sum, run) => sum + run.count, 0)).toBe(lead.count - (SHORTER[name] ?? 0));
      if (lead.rate) expect(channel.runs[0]!.rate).toBeCloseTo(lead.rate, 9);
      const first = await samples(recording, channel.id, 0, 20);
      const middle = await samples(recording, channel.id, lead.mid[0], lead.mid[1].length);
      expect(first.length).toBe(lead.first.length);
      expect(lead.first.filter((v, i) => !near(first[i], v)), `${label} at the start`).toEqual([]);
      expect(lead.mid[1].filter((v, i) => !near(middle[i], v)), `${label} in the middle`).toEqual([]);
    }
  });

  // Every reader has to keep these promises, so a new one is held to them by adding a sample.
  it("keeps the rules of a recording", async () => {
    const recording = await open();
    const { info } = recording;
    const starts = info.channels.map((c) => c.runs[0]!.startSec);
    expect(Math.min(...starts)).toBe(0);
    expect(new Set(info.channels.map((c) => c.id)).size).toBe(info.channels.length);
    expect(info.channels.some((c) => c.id === info.mainChannel && c.kind === "ecg")).toBe(true);
    for (const channel of info.channels) {
      channel.runs.forEach((run, i) => {
        expect(run.count).toBeGreaterThan(0);
        expect(run.rate).toBeGreaterThan(0);
        const before = channel.runs[i - 1];
        if (before) expect(run.startSec).toBeGreaterThanOrEqual(before.startSec + before.count / before.rate - 0.003);
        expect(run.startSec + run.count / run.rate).toBeLessThanOrEqual(info.durationSec + 1e-6);
      });
    }
    // What is read in pieces is what is read at once.
    const until = Math.min(4, info.durationSec);
    const whole = (await recording.read(info.mainChannel, 0, until)).flatMap((b) => [...b.values]);
    const pieces: number[] = [];
    for (let i = 0; i < 16; i++) pieces.push(...(await recording.read(info.mainChannel, (until * i) / 16, (until * (i + 1)) / 16)).flatMap((b) => [...b.values]));
    expect(pieces).toEqual(whole);
    expect(await recording.read(info.mainChannel, -5, 0)).toEqual([]);
    expect(await recording.read(info.mainChannel, info.durationSec + 1, info.durationSec + 5)).toEqual([]);

    const marks = await recording.marks();
    for (const mark of marks.markers) {
      if (mark.untilSec !== null) expect(mark.untilSec).toBeGreaterThan(mark.atSec);
      expect(mark.channels.every((id) => info.channels.some((c) => c.id === id))).toBe(true);
    }
    const overview = await recording.overview(info.mainChannel);
    expect(overview.min.length).toBe(Math.ceil(info.durationSec / overview.cellSec - 1e-9));
    expect(overview.min.every((low, i) => Number.isNaN(low) || low <= overview.max[i]!)).toBe(true);
    // Plain data only: it has to survive the way to a worker and back.
    expect(structuredClone(info)).toEqual(info);
    expect((await open()).info.fingerprint).toBe(info.fingerprint);
  });
});

describe("marks in the samples", () => {
  const times = async (name: string) => (await (await ready([name, ...(MORE[name] ?? [])].map(fixture), ANSWERS[name])).marks()).markers;

  it("finds every button press of a Faros and says how exact it is", async () => {
    const marks = await times("faros180.edf");
    expect(marks.map((m) => m.atSec)).toEqual(expected["faros180.edf"]!.marks);
    expect(marks.every((m) => m.kind === "button" && m.source === "patient" && m.spreadSec === 2)).toBe(true);
    expect(marks[0]!.doubt).toMatch(/fitted/);
  });

  it("counts EDF+ marks from the first sample, not from the clock in the header", async () => {
    const marks = await times("besa-edfplus.edf");
    expect(marks.map((m) => Math.round(m.atSec * 1e6) / 1e6)).toEqual(expected["besa-edfplus.edf"]!.marks);
    expect(marks[1]!.text).toBe("Marker: Annotation");
  });

  it("places the beats of an MIT record on their samples", async () => {
    const { beatSets } = await (await ready(["100.hea", "100.dat", "100.atr"].map(fixture))).marks();
    const want = expected["100.hea"]!;
    expect([...beatSets[0]!.atSec].map((t) => Math.round(t * 1e6) / 1e6)).toEqual(want.beats);
    expect([...beatSets[0]!.code].map((c) => beatSets[0]!.codes[c])).toEqual(want.codes);
  });

  it("leaves out the marks of the averaged beat in a Mortara DICOM file", async () => {
    const got = new Set((await times("mortara.dcm")).map((m) => Math.round(m.atSec * 1000)));
    const lost = expected["mortara.dcm"]!.marks!.map((t) => Math.round(t * 1000)).filter((t) => !got.has(t));
    expect(lost).toEqual([298, 412, 459, 500, 534, 827]);
  });

  it("reads the beats of a MUSE file and the waves of HL7 and Philips files", async () => {
    const muse = await (await ready(fixture("muse.xml"))).marks();
    expect(muse.beatSets[0]!.atSec.length).toBe(16);
    const waves = await times("hl7.xml");
    expect(waves.find((m) => m.text === "QRS")).toMatchObject({ kind: "wave", atSec: expect.closeTo(0.27, 6) as number, untilSec: expect.closeTo(0.39, 6) as number });
    // This one states only where the wave ends.
    expect(waves.find((m) => m.text === "T wave ends")).toMatchObject({ atSec: expect.closeTo(0.69, 6) as number, untilSec: null });
    expect((await times("philips.xml")).map((m) => [m.text, m.atSec, m.untilSec])).toEqual([["P wave", 6.844, null], ["QRS", 7.016, 7.112], ["T wave", 7.272, 7.552]]);
  });

  it("keeps the break between two sessions of a table empty", async () => {
    const recording = await ready(fixture("shimmer.csv"), { unit: "mV" });
    const [channel] = recording.info.channels;
    const longest = channel!.runs.slice(1).map((run, i) => run.startSec - channel!.runs[i]!.startSec - channel!.runs[i]!.count / channel!.runs[i]!.rate).reduce((a, b) => Math.max(a, b));
    expect(longest).toBeGreaterThan(38);
    expect(recording.info.durationSec).toBeCloseTo(expected["shimmer.csv"]!.seconds!, 1);
    const marks = await recording.marks();
    expect(marks.markers.map((m) => m.text)).toEqual(["Rest", "Walk"]);
    expect(marks.markers[1]!.atSec).toBeCloseTo(expected["shimmer.csv"]!.marks![1]!, 3);
  });

  it("notices the test pulse a Philips machine adds, and that some leads were rebuilt", async () => {
    const { info } = await ready(fixture("philips.xml"));
    expect(info.warnings.map((w) => w.code)).toEqual(["test-pulse"]);
    expect(info.channels.filter((c) => c.origin === "rebuilt").map((c) => c.id)).toEqual(["III", "aVR", "aVL", "aVF"]);
  });
});
