import { readFileSync } from "node:fs";
import path from "node:path";
import { expect } from "vitest";
import { openFiles, type Answers, type NamedBlob, type OpenRecording, type StartTime } from "../src";

const FOLDER = path.resolve(import.meta.dirname, "../fixtures");

export const bytesOf = (name: string) => new Uint8Array(readFileSync(path.join(FOLDER, name)));
export function named(name: string, content: Uint8Array | string): NamedBlob {
  const blob = new Blob([content as BlobPart]);
  return { name, size: blob.size, slice: (from, to) => blob.slice(from, to) };
}
export const fixture = (name: string) => named(path.basename(name), bytesOf(name));

export const open = (files: NamedBlob | NamedBlob[], answers?: Answers) => openFiles(files, "ecg", answers);
export async function ready(files: NamedBlob | NamedBlob[], answers?: Answers): Promise<OpenRecording> {
  const outcome = await open(files, answers);
  if (outcome.status !== "ready") throw new Error(`Not opened: ${JSON.stringify(outcome).slice(0, 400)}`);
  return outcome.recording;
}
export async function refused(files: NamedBlob | NamedBlob[], answers?: Answers): Promise<{ code: string; text: string }> {
  const outcome = await open(files, answers);
  expect(outcome.status).toBe("refused");
  return outcome as { code: string; text: string } & typeof outcome;
}

/** `count` samples of a channel, counted over its runs from sample number `from`. */
export async function samples(recording: OpenRecording, id: string, from: number, count: number): Promise<number[]> {
  const channel = recording.info.channels.find((c) => c.id === id)!;
  const out: number[] = [];
  let before = 0;
  for (const run of channel.runs) {
    const a = Math.max(from, before) - before;
    const b = Math.min(from + count, before + run.count) - before;
    if (b > a) out.push(...(await recording.read(id, run.startSec + a / run.rate, run.startSec + b / run.rate)).flatMap((block) => [...block.values]));
    before += run.count;
  }
  return out;
}

const two = (n: number) => String(n).padStart(2, "0");
/** The start as text, to the millisecond. */
export function wall({ date, time }: StartTime): string | null {
  if (!time) return null;
  const day = date ? `${date.year}-${two(date.month)}-${two(date.day)}T` : "";
  return `${day}${two(time.hour)}:${two(time.minute)}:${time.second.toFixed(3).padStart(6, "0")}`;
}
export const codes = (recording: OpenRecording) => recording.info.warnings.map((w) => w.code);
