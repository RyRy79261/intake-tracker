import type { BeatSet, Channel, FormatId, Marker, Person, Question, RecordingInfo, Run, StartTime, Warning, Preview } from "./types";
import type { Source } from "./source";

/** A run plus the way to get its samples. `load(from, to)` gives samples `from` up to but not including `to`. */
export interface RawRun extends Run {
  load(from: number, to: number): Promise<Float32Array>;
}

export interface RawChannel extends Omit<Channel, "id" | "runs"> {
  readonly runs: readonly RawRun[];
  /** The ends of the converter's range. A signal that sits there is cut off or the electrode is loose. */
  readonly rails?: { readonly low: number; readonly high: number };
}

/** What a reader for one format hands over. Everything else is shared. */
export interface RawRecording {
  readonly name: string;
  readonly format: FormatId;
  readonly formatName: string;
  readonly device: string | null;
  readonly start: StartTime;
  readonly channels: readonly RawChannel[];
  readonly canShowGaps: boolean;
  readonly buttonSupport: RecordingInfo["buttonSupport"];
  /** Channels are named by their index here; ids are given out later. */
  readonly markers: readonly (Omit<Marker, "channels"> & { readonly channels: readonly number[] })[];
  readonly beatSets: readonly BeatSet[];
  /** For formats that spread marks through the file: those stored in this stretch. */
  marksIn?(fromSec: number, toSec: number): Promise<RawRecording["markers"]>;
  /** Once all marks are known: joins, sorts out and doubts them. */
  tidyMarks?(all: RawRecording["markers"], durationSec: number): { markers: RawRecording["markers"]; beatSets: readonly BeatSet[] };
  readonly warnings: readonly Warning[];
  readonly person: Person;
  readonly sources: readonly Source[];
}
export type RawMarker = RawRecording["markers"][number];

/** Thrown by a reader to end opening with one of the other three outcomes. */
export class Refusal extends Error {
  constructor(readonly code: string, text: string) {
    super(text);
  }
}
export class MissingFiles extends Error {
  constructor(text: string, readonly files: readonly string[]) {
    super(text);
  }
}
export class NeedsAnswers extends Error {
  constructor(readonly formatName: string, readonly questions: readonly Question[], readonly preview: Preview | null = null) {
    super("questions");
  }
}

export const NOBODY: Person = { name: null, id: null, birthDate: null };

export function moment(kind: RawMarker["kind"], atSec: number, text: string, stored: string, more: Partial<RawMarker> = {}): RawMarker {
  return { kind, atSec, text, stored, untilSec: null, spreadSec: 0, source: "unknown", channels: [], doubt: null, ...more };
}

/** Runs over values that are already in memory. */
export function memoryRun(values: Float32Array, startSec: number, rate: number): RawRun {
  return { startSec, rate, count: values.length, load: async (from, to) => values.slice(from, to) };
}

export function beatSet(name: string, beats: readonly { atSec: number; code: string }[], source: BeatSet["source"] = "unknown"): BeatSet {
  const sorted = [...beats].sort((a, b) => a.atSec - b.atSec);
  const codes: string[] = [];
  const index = new Map<string, number>();
  const code = new Uint8Array(sorted.length);
  sorted.forEach((beat, i) => {
    let at = index.get(beat.code);
    if (at === undefined) {
      at = Math.min(codes.length, 255);
      index.set(beat.code, at);
      if (codes.length < 256) codes.push(beat.code);
    }
    code[i] = at;
  });
  return { name, source, atSec: Float64Array.from(sorted, (beat) => beat.atSec), code, codes };
}
