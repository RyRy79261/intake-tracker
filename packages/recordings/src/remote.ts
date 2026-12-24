import type { Answers, Block, DataType, Marks, OpenRecording, Outcome, Overview, RecordingInfo } from "./types";
import { openFiles } from "./open";
import type { NamedBlob } from "./source";

/** The few things a worker, and the scope inside it, have in common. */
export interface Port {
  postMessage(message: unknown, transfer: Transferable[]): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
}

type Call =
  | { method: "open"; args: [files: { name: string; path: string; blob: Blob }[], type: DataType, answers: Answers] }
  | { method: "read"; args: [channel: string, fromSec: number, toSec: number] }
  | { method: "overview"; args: [channel: string] }
  | { method: "marks"; args: [] };
type Request = ({ id: number } & Call) | { cancel: number };
type Reply = { id: number } & ({ part: number } | { value: unknown } | { error: string; name: string });

/** The far side: opens one recording and answers for it. */
export function serve(port: Port): void {
  let recording: OpenRecording | null = null;
  const running = new Map<number, AbortController>();

  async function run(request: Call, signal: AbortSignal, progress: (part: number) => void): Promise<[value: unknown, transfer: Transferable[]]> {
    if (request.method === "open") {
      const [files, type, answers] = request.args;
      const outcome = await openFiles(files.map(({ name, path, blob }): NamedBlob => ({ name, webkitRelativePath: path, size: blob.size, slice: (a, b) => blob.slice(a, b) })), type, answers);
      if (outcome.status !== "ready") return [outcome, []];
      recording = outcome.recording;
      return [{ status: "ready", recording: recording.info }, []];
    }
    if (!recording) throw new Error("No recording is open.");
    if (request.method === "read") {
      const blocks = await recording.read(...request.args, signal);
      return [blocks, [...new Set(blocks.map((b) => b.values.buffer as ArrayBuffer))]];
    }
    if (request.method === "overview") {
      const o = await recording.overview(request.args[0], { progress, signal });
      return [o, [o.min.buffer, o.max.buffer, o.heartRate.buffer, o.beatsSec.buffer] as ArrayBuffer[]];
    }
    return [await recording.marks({ progress, signal }), []];
  }

  port.addEventListener("message", ({ data }: MessageEvent<Request>) => {
    if ("cancel" in data) { running.get(data.cancel)?.abort(); return; }
    const { id } = data;
    const reply = (message: Reply, transfer: Transferable[] = []) => port.postMessage(message, transfer);
    const stop = new AbortController();
    running.set(id, stop);
    run(data, stop.signal, (part) => reply({ id, part }))
      .then(([value, transfer]) => reply({ id, value }, transfer))
      .catch((error: unknown) => reply({ id, error: error instanceof Error ? error.message : String(error), name: error instanceof Error ? error.name : "Error" }))
      .finally(() => running.delete(id));
  });
}

export interface Connection {
  open(files: readonly NamedBlob[], type: DataType, answers: Answers): Promise<Outcome<OpenRecording>>;
  /** Ends everything that is still waiting, for when the far side is gone. */
  fail(error: Error): void;
}

/** The near side. What it opens behaves like a recording opened here, with the work done over there. */
export function connect(port: Port, close: () => void): Connection {
  let last = 0;
  let dead: Error | null = null;
  const waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void; progress: ((part: number) => void) | undefined }>();

  port.addEventListener("message", ({ data }: MessageEvent<Reply>) => {
    const call = waiting.get(data.id);
    if (!call) return;
    if ("part" in data) { call.progress?.(data.part); return; }
    waiting.delete(data.id);
    if ("value" in data) call.resolve(data.value as never);
    else call.reject(data.name === "RangeError" ? new RangeError(data.error) : Object.assign(new Error(data.error), { name: data.name }));
  });

  function call<T>(request: Call, options: { progress?: ((part: number) => void) | undefined; signal?: AbortSignal | undefined } = {}): Promise<T> {
    const { signal, progress } = options;
    if (dead) return Promise.reject(dead);
    if (signal?.aborted) return Promise.reject(signal.reason as Error);
    const id = ++last;
    return new Promise<T>((resolve, reject) => {
      const cancel = () => {
        waiting.delete(id);
        port.postMessage({ cancel: id }, []);
        reject(signal!.reason as Error);
      };
      const done = () => signal?.removeEventListener("abort", cancel);
      signal?.addEventListener("abort", cancel, { once: true });
      waiting.set(id, { resolve: (value) => { done(); resolve(value); }, reject: (error) => { done(); reject(error); }, progress });
      port.postMessage({ id, ...request }, []);
    });
  }

  const fail = (error: Error) => {
    dead ??= error;
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };

  return {
    fail,
    async open(files, type, answers) {
      const plain = files.map((file) => ({ name: file.name, path: file.webkitRelativePath ?? "", blob: file.slice(0, file.size) as Blob }));
      const outcome = await call<Outcome<RecordingInfo>>({ method: "open", args: [plain, type, answers] });
      if (outcome.status !== "ready") { close(); return outcome; }
      return {
        status: "ready",
        recording: {
          info: outcome.recording,
          read: (channel, fromSec, toSec, signal) => call<Block[]>({ method: "read", args: [channel, fromSec, toSec] }, { signal }),
          overview: (channel, options) => call<Overview>({ method: "overview", args: [channel] }, options),
          marks: (options) => call<Marks>({ method: "marks", args: [] }, options),
          close() { fail(new Error("The recording was closed.")); close(); },
        },
      };
    },
  };
}
