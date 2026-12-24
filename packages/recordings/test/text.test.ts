import { describe, expect, it } from "vitest";
import { bytesOf, codes, named, open, ready, refused, samples, wall } from "./help";
import { heartbeat } from "./make";

const table = (head: string, rows: number, line: (i: number) => string) => named("x.csv", `${head}${head ? "\n" : ""}${Array.from({ length: rows }, (_, i) => line(i)).join("\n")}\n`);
const mv = (i: number, rate = 250) => (heartbeat(i / rate, 0.9) / 1000 + ((i * 37) % 11) / 1000).toFixed(4);

describe("text and CSV", () => {
  it("asks for everything that is missing at once, and shows what it read", async () => {
    const file = table("", 2000, (i) => mv(i));
    const asked = await open(file);
    if (asked.status !== "questions") throw new Error(asked.status);
    expect(asked.questions.map((q) => [q.id, q.suggestion])).toEqual([["rate", null], ["unit", "mV"]]);
    expect(asked.preview!.lines[0]).toBe(mv(0));
    expect(asked.preview!.values.length).toBe(2000);
    const recording = await ready(file, { rate: "250", unit: "mV" });
    expect(recording.info.durationSec).toBe(8);
    expect(recording.info.start.time).toBeNull();
    expect((await samples(recording, recording.info.mainChannel, 75, 1))[0]).toBeCloseTo(Number(mv(75)) * 1000, 2);
    expect((await ready(file, { rate: "250", unit: "raw" })).info.channels[0]!.scale).toBe("unknown");
  });

  it("asks which column it is when no name says so", async () => {
    const file = table("time (s),A (mV),B (mV)", 1000, (i) => `${(i / 250).toFixed(3)},${mv(i)},${-Number(mv(i))}`);
    expect(await open(file)).toMatchObject({ status: "questions", questions: [{ id: "channel", options: [{ value: "1", label: "A (mV)" }, { value: "2", label: "B (mV)" }] }] });
    const recording = await ready(file, { channel: "2" });
    expect(recording.info.channels.map((c) => c.id)).toEqual(["B (mV)"]);
    expect(recording.info.channels[0]!.runs[0]!.rate).toBeCloseTo(250, 6);
  });

  it("asks which number is the day only when both could be", async () => {
    const rows = (date: string) => table("time,ECG (mV)", 1000, (i) => `${date} 10:00:0${Math.floor(i / 250)}.${String((i % 250) * 4).padStart(3, "0")},${mv(i)}`);
    expect(await open(rows("03/02/2026"))).toMatchObject({ status: "questions", questions: [{ id: "dateOrder" }] });
    expect(wall((await ready(rows("03/02/2026"), { dateOrder: "day" })).info.start)).toBe("2026-02-03T10:00:00.000");
    expect(wall((await ready(rows("03/02/2026"), { dateOrder: "month" })).info.start)).toBe("2026-03-02T10:00:00.000");
    expect(wall((await ready(rows("13/02/2026"))).info.start)).toBe("2026-02-13T10:00:00.000");
    expect(wall((await ready(rows("03.02.2026"))).info.start)).toBe("2026-02-03T10:00:00.000");
    expect(wall((await ready(rows("2026-02-03"))).info.start)).toBe("2026-02-03T10:00:00.000");
  });

  it("reads German tables in the old Windows encoding", async () => {
    const text = `Gerät;Demo\r\nStart;02.03.2026 21:15:00\r\nPatient;Muster\r\n\r\nZeit [s];EKG II [mV]\r\n${Array.from({ length: 500 }, (_, i) => `${(i / 250).toFixed(3)};${mv(i)}`.replaceAll(".", ",")).join("\r\n")}\r\n`;
    const recording = await ready(named("x.csv", Uint8Array.from(text, (c) => c.charCodeAt(0))));
    expect(wall(recording.info.start)).toBe("2026-03-02T21:15:00.000");
    expect(recording.info.channels[0]).toMatchObject({ lead: "II", unit: "uV" });
    expect((await samples(recording, "II", 75, 1))[0]).toBeCloseTo(Number(mv(75)) * 1000, 2);
  });

  it("does not split numbers at a decimal comma", async () => {
    const recording = await ready(table("", 1000, (i) => mv(i).replace(".", ",")), { rate: "250", unit: "mV" });
    expect(recording.info.channels.length).toBe(1);
    expect(recording.info.durationSec).toBe(4);
  });

  const stamped = (times: number[], value = mv) => table("timestamp_ms,ecg_mV", times.length, (i) => `${times[i]},${value(i)}`);
  const T0 = Date.UTC(2026, 2, 2, 21);

  it("measures the real rate and never across a gap", async () => {
    // A recorder that runs at 250.5 a second and loses eight seconds in the middle.
    const times = Array.from({ length: 5000 }, (_, i) => T0 + Math.round((i / 250.5) * 1000) + (i >= 2500 ? 8000 : 0));
    const { info } = await ready(stamped(times));
    const { runs } = info.channels[0]!;
    expect(runs.length).toBe(2);
    expect(runs[0]!.rate).toBeCloseTo(250.5, 1);
    expect(runs[1]!.startSec).toBeCloseTo(2500 / 250.5 + 8, 2);
    expect(info.start).toMatchObject({ offsetMin: 0 });
  });

  it("goes on when the clock jumps back, and says so", async () => {
    const times = Array.from({ length: 2000 }, (_, i) => T0 + i * 4 - (i >= 1000 ? 3600000 : 0));
    const recording = await ready(stamped(times));
    expect(recording.info.durationSec).toBeCloseTo(8, 6);
    expect(codes(recording)).toEqual(["clock-jump"]);
  });

  it("goes past midnight when the table has no date", async () => {
    const recording = await ready(table("time\tECG (mV)", 5000, (i) => { const s = 86390 + i / 250; const d = Math.floor(s) % 86400; return `${String(Math.floor(d / 3600)).padStart(2, "0")}:${String(Math.floor(d / 60) % 60).padStart(2, "0")}:${String(d % 60).padStart(2, "0")}.${String((i % 250) * 4).padStart(3, "0")}\t${mv(i)}`; }));
    expect(recording.info.durationSec).toBeCloseTo(20, 6);
    expect(recording.info.channels[0]!.runs.length).toBe(1);
    expect(recording.info.start).toMatchObject({ date: null, time: { hour: 23, minute: 59, second: 50 } });
  });

  it("copes with clock times that only change once a second", async () => {
    const recording = await ready(table("time,ECG (mV)", 5000, (i) => `2026-03-02 10:00:${String(Math.floor(i / 250)).padStart(2, "0")},${mv(i)}`));
    expect(recording.info.channels[0]!.runs.length).toBe(1);
    expect(recording.info.durationSec).toBeGreaterThan(18.9);
    expect(recording.info.durationSec).toBeLessThan(20.1);
  });

  it("follows the zone through a clock change", async () => {
    // 02:59:58 in summer, two seconds later it is 02:00:00 in winter.
    const line = (i: number) => { const s = i / 250; const summer = s < 2; const t = summer ? 58 + s : s - 2; return `2026-10-25T02:${summer ? "59" : "00"}:${t.toFixed(3).padStart(6, "0")}${summer ? "+02:00" : "+01:00"},${mv(i)}`; };
    const recording = await ready(table("time,ECG (mV)", 1000, line));
    expect(recording.info.durationSec).toBeCloseTo(4, 6);
    expect(recording.info.warnings).toEqual([]);
    expect(recording.info.start.offsetMin).toBe(120);
  });

  it("leaves an empty cell empty", async () => {
    const recording = await ready(table("time (s),ECG (mV)", 1000, (i) => `${(i / 250).toFixed(3)},${i === 400 ? "" : i === 401 ? "NaN" : mv(i)}`));
    expect((await samples(recording, recording.info.mainChannel, 399, 4)).map(Number.isNaN)).toEqual([false, true, true, false]);
  });

  it("turns away lists of beats and tables of heart rates", async () => {
    expect(await refused(table("", 500, (i) => String(800 + ((i * 7919) % 160))))).toMatchObject({ code: "beat-list" });
    expect(await refused(table("Time,RR", 500, (i) => `${(i * 0.8).toFixed(1)},${(0.8 + ((i * 7) % 11) / 100).toFixed(2)}`))).toMatchObject({ code: "beat-list" });
    expect(await refused(table("time,hr_bpm", 500, (i) => `2026-03-02T10:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}Z,${60 + (i % 9)}`))).toMatchObject({ code: "other-signal" });
    expect(await refused(named("night.sdf", "812\n804\n"))).toMatchObject({ code: "faros-text" });
  });

  it("keeps a person's details apart and reads an Apple Watch file without a date", async () => {
    const text = new TextDecoder().decode(bytesOf("apple-watch.csv")).replace("Name,", 'Name,"Some One"').replace("Date of Birth,", "Date of Birth,3 May 1980").replace(/Recorded Date,.*/, "Recorded Date,");
    const { info } = await ready(named("ecg.csv", text));
    expect(info.person).toEqual({ name: "Some One", id: null, birthDate: "3 May 1980" });
    expect(info.start.date).toBeNull();
    expect(info.device).toMatch(/Watch/);
  });
});
