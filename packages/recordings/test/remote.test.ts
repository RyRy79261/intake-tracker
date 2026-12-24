import { afterEach, describe, expect, it } from "vitest";
import { openInBackground } from "../src/client";
import { connect, serve, type Port } from "../src/remote";
import { fixture, named, ready } from "./help";
import { makeIshne } from "./make";

const channels: MessageChannel[] = [];
afterEach(() => { for (const { port1, port2 } of channels.splice(0)) { port1.close(); port2.close(); } });

/** Both ends in one thread, with real copying of messages between them. */
function pair() {
  const channel = new MessageChannel();
  channels.push(channel);
  channel.port1.start();
  channel.port2.start();
  serve(channel.port2 as unknown as Port);
  let closed = 0;
  return { connection: connect(channel.port1 as unknown as Port, () => { closed++; }), closed: () => closed };
}

describe("a recording opened in the background", () => {
  it("gives the same as one opened here", async () => {
    const file = fixture("faros180.edf");
    const here = await ready(file);
    const { connection, closed } = pair();
    const outcome = await connection.open([file], "ecg", {});
    if (outcome.status !== "ready") throw new Error(outcome.status);
    const there = outcome.recording;
    expect(there.info).toEqual(here.info);
    expect(await there.read("ECG", 3, 5)).toEqual(await here.read("ECG", 3, 5));
    const parts: number[] = [];
    expect(await there.overview("ECG", { progress: (part) => parts.push(part) })).toEqual(await here.overview("ECG"));
    expect(parts.at(-1)).toBe(1);
    expect(await there.marks()).toEqual(await here.marks());
    // Reading twice gives the same: nothing was handed away that is still needed.
    expect(await there.read("ECG", 3, 5)).toEqual(await here.read("ECG", 3, 5));
    await expect(there.read("nope", 0, 1)).rejects.toThrow(RangeError);
    there.close();
    expect(closed()).toBe(1);
    await expect(there.read("ECG", 0, 1)).rejects.toThrow(/closed/);
  });

  it("passes on questions, answers and refusals", async () => {
    const file = fixture("shimmer.csv");
    const first = pair();
    expect(await first.connection.open([file], "ecg", {})).toMatchObject({ status: "questions", questions: [{ id: "unit" }] });
    expect(first.closed()).toBe(1);
    expect((await pair().connection.open([file], "ecg", { unit: "mV" })).status).toBe("ready");
    expect(await pair().connection.open([named("a.pdf", "%PDF-")], "ecg", {})).toMatchObject({ status: "refused", code: "report" });
  });

  it("stops work that is no longer wanted", async () => {
    const outcome = await pair().connection.open([named("long.ecg", makeIshne([6], 1_200_000, 200, (i) => i % 200))], "ecg", {});
    if (outcome.status !== "ready") throw new Error(outcome.status);
    const stop = new AbortController();
    await expect(outcome.recording.overview("II", { signal: stop.signal, progress: () => stop.abort() })).rejects.toThrow(/abort/i);
    expect((await outcome.recording.read("II", 0, 1))[0]!.values.length).toBe(200);
  });
});

describe("when the browser will not start a worker", () => {
  it("does the work here", async () => {
    const none = await openInBackground(fixture("faros180.edf"), "ecg", {}, () => { throw new Error("blocked"); });
    expect(none.status).toBe("ready");
    const failing = new EventTarget() as unknown as Worker;
    Object.assign(failing, { postMessage: () => queueMicrotask(() => (failing as unknown as EventTarget).dispatchEvent(new Event("error"))), terminate() {} });
    expect((await openInBackground(fixture("faros180.edf"), "ecg", {}, () => failing)).status).toBe("ready");
  });
});
