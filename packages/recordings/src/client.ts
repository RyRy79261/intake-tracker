import type { Answers, DataType, OpenRecording, Outcome } from "./types";
import { openFiles } from "./open";
import { connect, type Port } from "./remote";
import type { NamedBlob } from "./source";

const makeWorker = () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

/**
 * `openFiles`, with the work done in the background so the page stays usable. The result is used in the same way. Where
 * a browser has no workers or cannot start this one, it is done here instead. Call `close()` when finished.
 */
export async function openInBackground(
  files: NamedBlob | readonly NamedBlob[],
  type: DataType,
  answers: Answers = {},
  start: () => Worker = makeWorker,
): Promise<Outcome<OpenRecording>> {
  const list = Array.isArray(files) ? (files as readonly NamedBlob[]) : [files as NamedBlob];
  let worker: Worker;
  try {
    worker = start();
  } catch {
    return openFiles(list, type, answers);
  }
  const connection = connect(worker as Port, () => worker.terminate());
  let state: "opening" | "open" | "broken" = "opening";
  worker.addEventListener("error", () => {
    if (state === "opening") state = "broken";
    connection.fail(new Error("The part that reads recordings stopped. Open the file again."));
    worker.terminate();
  });
  try {
    const outcome = await connection.open(list, type, answers);
    state = "open";
    return outcome;
  } catch (error) {
    worker.terminate();
    if ((state as string) !== "broken") throw error;
    return openFiles(list, type, answers); // the browser would not start it
  }
}
