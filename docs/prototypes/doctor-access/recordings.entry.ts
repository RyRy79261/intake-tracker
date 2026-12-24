// The mock-up's copy of @intake/recordings: one file that is both the page's library and its own worker.
import { serve, type Port } from "../../../packages/recordings/src/remote";
import { openInBackground } from "../../../packages/recordings/src/client";
import { centred, makeClock, zoneOffsetMin } from "../../../packages/recordings/src";

if (typeof document === "undefined") serve(globalThis as unknown as Port);
else {
  const open = (files: File[], answers: Record<string, string>) => openInBackground(files, "ecg", answers, () => new Worker("recordings.js"));
  Object.assign(globalThis, { Recordings: { open, centred, makeClock, zoneOffsetMin } });
}
