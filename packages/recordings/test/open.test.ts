import { describe, expect, it } from "vitest";
import { bytesOf, codes, fixture, named, open, ready, refused } from "./help";
import { heartbeat, makeEdf, makeIshne } from "./make";
import type { Outcome, OpenRecording } from "../src";

const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe("files that are something else", () => {
  it.each([
    ["report.pdf", "%PDF-1.7\n...", "report"],
    ["recording.zip", "PK\x03\x04\x14\x00\x00\x00data", "packed"],
    ["recording.edf.gz", "\x1f\x8b\x08\x00", "packed"],
    ["letter.docx", "PK\x03\x04\x14\x00\x06\x00[Content_Types].xml", "report"],
    ["strip.png", "\x89PNG\r\n\x1a\n", "picture"],
    ["photo.jpg", "\xff\xd8\xff\xe0", "picture"],
    ["old.doc", "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "report"],
    ["100.dat", "\x01\x02\x03\x04", "header-missing"],
    ["night.atr", "\x01\x02\x03\x04", "header-missing"],
    ["empty.edf", "", "empty"],
    ["notes.txt", "I felt dizzy at three.\nThen it went away.\n", "unknown"],
    ["movie.mp4", "\0\0\0\x18ftypmp42", "unknown"],
  ])("%s gets its own sentence", async (name, content, code) => {
    const outcome = await refused(named(name, text(content)));
    expect(outcome.code).toBe(code);
    expect(outcome.text).toMatch(/[.]$/);
  });

  it("goes by what is inside, not by the name", async () => {
    expect((await ready(named("wrong.pdf", bytesOf("faros180.edf")))).info.format).toBe("edf");
    expect((await ready(named("noname", bytesOf("example.scp")))).info.format).toBe("scp");
  });
});

describe("several files", () => {
  it("names the ones that are missing", async () => {
    expect(await open(fixture("100.hea"))).toMatchObject({ status: "missing", files: ["100.dat"] });
  });

  it("asks when they are different recordings", async () => {
    const files = [fixture("faros180.edf"), fixture("mortara.dcm")];
    const asked = await open(files);
    expect(asked).toMatchObject({ status: "questions", questions: [{ id: "recording" }] });
    if (asked.status !== "questions") return;
    const pick = asked.questions[0]!.options.find((o) => o.label === "mortara.dcm")!.value;
    expect((await ready(files, { recording: pick })).info.format).toBe("dicom");
  });

  it("opens the recording among other things and says what was left out", async () => {
    const recording = await ready([fixture("faros180.edf"), named("readme.txt", "hello"), named(".DS_Store", "x")]);
    expect(recording.info.warnings.find((w) => w.code === "left-out")!.text).toBe("Not part of the recording: readme.txt.");
  });
});

/** Whatever is done to a file, one of the four outcomes has to come back, and a recording has to be usable. */
async function survives(name: string, bytes: Uint8Array): Promise<Outcome<OpenRecording>["status"]> {
  const outcome = await open(named(name, bytes));
  if (outcome.status === "ready") {
    const { info } = outcome.recording;
    expect(Number.isFinite(info.durationSec) && info.durationSec > 0).toBe(true);
    await outcome.recording.read(info.mainChannel, 0, Math.min(1, info.durationSec));
    await outcome.recording.marks();
  } else if (outcome.status === "refused") expect(outcome.text.length).toBeGreaterThan(10);
  return outcome.status;
}

describe.each(["faros180.edf", "besa-edfplus.edf", "example.scp", "hl7.xml", "muse.xml", "philips.xml", "mortara.dcm", "apple-watch.csv", "bitalino.txt"])("damage to %s", (name) => {
  const bytes = bytesOf(name);
  it("cut off anywhere", async () => {
    for (const part of [0.0005, 0.003, 0.01, 0.05, 0.2, 0.5, 0.9, 0.999]) await survives(name, bytes.slice(0, Math.floor(bytes.length * part)));
  });
  it("wrong bytes anywhere", async () => {
    let seed = 7;
    const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 24; round++) {
      const broken = bytes.slice();
      // Mostly in the first part, where the structure is.
      for (let i = 0; i < 12; i++) broken[next(round % 3 ? Math.min(4000, broken.length) : broken.length)] = next(256);
      await survives(name, broken);
    }
  });
});

describe("the outline and the heart rate", () => {
  it("is right from the first seconds after the electrodes go on, with tall waves after each beat", async () => {
    // As a Faros left on a table and then put on: a minute of faint noise, then beats a hundred times stronger.
    const wave = (t: number, at: number, width: number) => Math.exp(-(((t - at) / width) ** 2));
    const worn = (t: number) => 1500 * wave(t, 0.2, 0.012) + 700 * wave(t, 0.5, 0.05);
    const signals = [{ label: "ECG", n: 250, value: (s: number, i: number) => Math.round(s < 60 ? 15 * Math.sin(i * 7.3 + s) : worn((s + i / 250) % 1)) }];
    const recording = await ready(named("on.edf", makeEdf({ onsets: Array.from({ length: 120 }, (_, s) => s), signals })));
    const { heartRate } = await recording.overview("ECG");
    for (const bpm of heartRate.slice(7)) expect(bpm).toBeCloseTo(60, 0);
    expect(Number.isNaN(heartRate[6]) || Math.abs(heartRate[6]! - 60) < 5).toBe(true);
  });

  const rate = 250;
  const beating = (seconds: number, every: (sec: number) => number, noise = 0) => {
    let phase = 0;
    let seed = 1;
    const values = Array.from({ length: seconds * rate }, (_, i) => {
      phase += 1 / rate / every(i / rate);
      seed = (seed * 48271) % 2147483647;
      return Math.round(heartbeat(phase, 1) + noise * (seed / 1073741823 - 1));
    });
    return named("beat.edf", makeEdf({ onsets: Array.from({ length: seconds }, (_, i) => i), signals: [{ label: "ECG", n: rate, value: (r, i) => values[r * rate + i]! }] }));
  };

  it("follows a heart that speeds up", async () => {
    const recording = await ready(beating(300, (sec) => 60 / (sec < 150 ? 60 : 120), 30));
    const { heartRate, heartBinSec } = await recording.overview("ECG");
    expect(heartRate.length).toBe(30);
    expect(heartRate[Math.floor(60 / heartBinSec)]).toBeCloseTo(60, 0);
    expect(heartRate[Math.floor(250 / heartBinSec)]).toBeCloseTo(120, 0);
  });

  it("finds the beats that experts marked in a real recording", async () => {
    const recording = await ready(["100.hea", "100.dat", "100.atr"].map(fixture));
    const { beatsSec } = await recording.overview("MLII");
    const marked = [...(await recording.marks()).beatSets[0]!.atSec];
    expect(beatsSec.length).toBe(marked.length);
    expect(Math.max(...marked.map((t) => Math.min(...[...beatsSec].map((b) => Math.abs(b - t)))))).toBeLessThan(0.05);
  });

  it("is not thrown off by four jolts far apart", async () => {
    // Faint beats, then four seconds of flat signal around each jolt, then the same beats.
    const wave = (t: number, at: number, width: number) => Math.exp(-(((t - at) / width) ** 2));
    const jolts = (sec: number) => sec >= 60 && sec < 80;
    const at = (t: number) => (jolts(t) ? 25_000 * wave((t - 60) % 5, 2.5, 0.012) : 150 * wave(t % 1, 0.2, 0.012));
    const signals = [{ label: "ECG", n: rate, value: (s: number, i: number) => Math.round(at(s + i / rate)) }];
    const recording = await ready(named("jolts.edf", makeEdf({ onsets: Array.from({ length: 160 }, (_, s) => s), signals })));
    const { beatsSec } = await recording.overview("ECG");
    expect([...beatsSec].filter((t) => t >= 90 && t < 150)).toHaveLength(60);
  });

  it("says nothing where there is only noise", async () => {
    let seed = 3;
    const noise = () => { seed = (seed * 48271) % 2147483647; return Math.round((seed / 1073741823 - 1) * 200); };
    const recording = await ready(named("n.edf", makeEdf({ onsets: Array.from({ length: 120 }, (_, i) => i), signals: [{ label: "ECG", n: rate, value: noise }] })));
    const { heartRate } = await recording.overview("ECG");
    expect([...heartRate].filter((v) => !Number.isNaN(v))).toEqual([]);
  });

  it("reports progress and stops when told to", async () => {
    const recording = await ready(named("long.ecg", makeIshne([6], 1_200_000, 200, (i) => i % 200)));
    const parts: number[] = [];
    const stop = new AbortController();
    await expect(recording.overview("II", { signal: stop.signal, progress: (part) => { parts.push(part); if (parts.length === 2) stop.abort(); } })).rejects.toThrow(/abort/i);
    expect(parts.length).toBe(2);
    expect((await recording.overview("II")).cellSec).toBeGreaterThan(0); // still usable
    expect(codes(recording)).toEqual([]);
  });
});
