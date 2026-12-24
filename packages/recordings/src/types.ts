/**
 * The one shape every recording is turned into, whatever file it came from.
 *
 * Two rules hold everywhere:
 *  - Time is seconds since the first sample of the recording ("elapsed"). Gaps count. Clock time is worked out
 *    from it in `clock.ts` and never stored beside a sample.
 *  - Nothing is invented. A gap stays a gap, a missing sample is NaN, and what a file does not say is null.
 */

/** What the caller says the file is. Blood tests, letters and so on get their own entry when they exist. */
export type DataType = "ecg";

export type FormatId =
  | "edf"
  | "wfdb"
  | "ishne"
  | "scp"
  | "aecg"
  | "muse-xml"
  | "philips-xml"
  | "dicom"
  | "text";

export type LeadCode =
  | "I" | "II" | "III" | "aVR" | "aVL" | "aVF"
  | "V1" | "V2" | "V3" | "V4" | "V5" | "V6"
  | "X" | "Y" | "Z" | "ES" | "AS" | "AI";

export type ChannelKind = "ecg" | "motion" | "other";

/** An uninterrupted stretch of evenly spaced samples. Sample i lies at `startSec + i / rate`. */
export interface Run {
  readonly startSec: number;
  readonly count: number;
  readonly rate: number;
}

export interface Channel {
  readonly id: string;
  /** The name as the file writes it. */
  readonly label: string;
  /** The standard lead, when the name says so. */
  readonly lead: LeadCode | null;
  readonly kind: ChannelKind;
  /** "uV" when values are microvolts, otherwise the unit as written ("" when the file gives none). */
  readonly unit: string;
  /** Whether the voltage scale was stated, assumed from a default, or is not known at all. */
  readonly scale: "stated" | "assumed" | "unknown";
  /** `derived` and `rebuilt` leads were calculated, not recorded. `electrode` is one electrode, not a lead. */
  readonly origin: "stored" | "derived" | "rebuilt" | "electrode";
  readonly runs: readonly Run[];
}

export type MarkerKind =
  | "button"
  | "rhythm"
  | "comment"
  | "noise"
  | "pacing"
  | "wave"
  | "other";

export interface Marker {
  readonly kind: MarkerKind;
  /** Seconds since the first sample. */
  readonly atSec: number;
  /** End of a marker that lasts. Null for a moment. */
  readonly untilSec: number | null;
  /** The event lies between `atSec` and `atSec + spreadSec`; the file cannot say it more exactly. */
  readonly spreadSec: number;
  readonly source: "patient" | "device" | "reader" | "unknown";
  /** The words in the file. They can contain a person's name, so they stay on this machine. */
  readonly text: string;
  /** Channel ids the marker is limited to. Empty means all. */
  readonly channels: readonly string[];
  /** Why this marker may not mean what it seems to. */
  readonly doubt: string | null;
  /** The position exactly as stored, so nothing is lost by the conversion. */
  readonly stored: string;
}

/** Marked heartbeats. There can be hundreds of thousands, so they are arrays and not markers. */
export interface BeatSet {
  readonly name: string;
  readonly source: "device" | "unknown";
  readonly atSec: Float64Array;
  /** Index into `codes`, one per beat. */
  readonly code: Uint8Array;
  readonly codes: readonly string[];
}

export interface StartTime {
  readonly date: { readonly year: number; readonly month: number; readonly day: number } | null;
  /** `second` may have a fraction. */
  readonly time: { readonly hour: number; readonly minute: number; readonly second: number } | null;
  /** How exactly the file states the start. The true start is within this many seconds. */
  readonly resolutionSec: number;
  /** Minutes east of UTC, only when the format defines it and the file states it. */
  readonly offsetMin: number | null;
  /** A zone the file mentions but that is known to be unreliable. Shown, never used. */
  readonly zoneHint: string | null;
  /** Why the date or time may be wrong. */
  readonly doubt: string | null;
}

export interface Warning {
  readonly code: string;
  readonly text: string;
}

/** Kept apart from everything else so that showing it is always a decision. */
export interface Person {
  readonly name: string | null;
  readonly id: string | null;
  readonly birthDate: string | null;
}

/** Everything about a recording except its samples. Plain data: it crosses to and from a worker. */
export interface RecordingInfo {
  readonly type: DataType;
  readonly format: FormatId;
  readonly formatName: string;
  readonly device: string | null;
  readonly files: readonly string[];
  /** The same files give the same value, so notes can find their recording again. Null if it cannot be made. */
  readonly fingerprint: string | null;
  readonly start: StartTime;
  readonly durationSec: number;
  readonly channels: readonly Channel[];
  /** The EKG lead to show first. */
  readonly mainChannel: string;
  /** False when this kind of file cannot say that the recorder paused. */
  readonly canShowGaps: boolean;
  /** Whether this kind of file can hold button presses, so "none" is not mistaken for "nobody pressed". */
  readonly buttonSupport: "yes" | "no" | "unknown";
  readonly warnings: readonly Warning[];
  readonly person: Person;
}

/** Samples of one uninterrupted stretch. NaN means there is no signal at that moment. */
export interface Block {
  readonly startSec: number;
  readonly rate: number;
  readonly values: Float32Array;
}

/** What one pass over a whole lead gives: enough to draw days without touching the file again. */
export interface Overview {
  readonly channel: string;
  readonly cellSec: number;
  /** Lowest and highest value per cell around the baseline. NaN where nothing was recorded. */
  readonly min: Float32Array;
  readonly max: Float32Array;
  readonly heartBinSec: number;
  /** Estimated beats per minute. NaN where it is not clear enough to say. Not a medical measurement. */
  readonly heartRate: Float32Array;
  /** Beats this app found, in seconds. */
  readonly beatsSec: Float64Array;
  /** Seconds inside the recording without a usable signal, gaps included. */
  readonly lostSec: number;
}

export interface Marks {
  readonly markers: readonly Marker[];
  readonly beatSets: readonly BeatSet[];
}

export interface Question {
  readonly id: "recording" | "channel" | "rate" | "unit" | "time" | "dateOrder";
  readonly text: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  /** True when any positive number is allowed as well. */
  readonly number: boolean;
  readonly suggestion: string | null;
}

export type Answers = Partial<Record<Question["id"], string>>;

/** The only four things that can happen when files are opened. */
export type Outcome<R> =
  | { readonly status: "ready"; readonly recording: R }
  | { readonly status: "questions"; readonly formatName: string; readonly questions: readonly Question[]; readonly preview: Preview | null }
  | { readonly status: "missing"; readonly text: string; readonly files: readonly string[] }
  | { readonly status: "refused"; readonly code: string; readonly text: string };

/** A short stretch as read with the current answers, so a person can judge them. */
export interface Preview {
  readonly lines: readonly string[];
  readonly values: Float32Array;
}

export interface OpenRecording {
  readonly info: RecordingInfo;
  /** The samples between two moments: one block per uninterrupted stretch, never one array across a gap. */
  read(channel: string, fromSec: number, toSec: number, signal?: AbortSignal): Promise<Block[]>;
  overview(channel: string, options?: { progress?: (part: number) => void; signal?: AbortSignal }): Promise<Overview>;
  /** The file's own marks. */
  marks(options?: { progress?: (part: number) => void; signal?: AbortSignal }): Promise<Marks>;
  close(): void;
}
