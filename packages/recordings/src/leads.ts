import type { Channel, ChannelKind, LeadCode } from "./types";
import type { RawChannel, RawRun } from "./raw";

const NAMED_ECG = /ecg|ekg/i;
const LIMB: Record<string, LeadCode> = { I: "I", II: "II", III: "III", AVR: "aVR", AVL: "aVL", AVF: "aVF" };

/**
 * The standard lead a name stands for: "Lead I (Einthoven)", "ECG II", "MDC_ECG_LEAD_AVR", "MLII" and so on. "C4" on
 * its own is a brain electrode, so C only counts as a chest lead when the name also says ECG.
 */
export function leadFrom(label: string): LeadCode | null {
  const text = label
    .toUpperCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/MDC_ECG_LEAD_/, "")
    .replace(/\b(ECG|EKG|LEAD|ABLEITUNG|KANAL)\b/g, " ")
    .replace(/\[.*?\]/g, " ")
    .trim();
  const limb = /^(?:ML)?(I{1,3}|AV[RLF])$/.exec(text.replace(/^A[ _-]?V[ _-]?([RLF])$/, "AV$1"));
  if (limb) return LIMB[limb[1]!]!;
  const chest = /^M?V([1-6])$/.exec(text) ?? (NAMED_ECG.test(label) ? /^C([1-6])$/.exec(text) : null);
  if (chest) return `V${chest[1]}` as LeadCode;
  return /^[XYZ]$/.test(text) ? (text as LeadCode) : null;
}

const NOT_ECG = /resp|breath|abp|\bart\b|\bpap\b|cvp|press|pleth|ppg|spo2|sao2|\beeg\b|\beog\b|\bemg\b|gsr|temp|\bhrv?\b|\brr\b|marker|status|trigger|flow|snor|sound|co2|angle/i;
const MOTION = /acc|accel|gyro|motion|\bactivity\b/i;
/** One electrode against the amplifier: "ECG-LA". Two of them make a lead. */
const ELECTRODE = /^(?:ECG|EKG)[ _-](LA|RA|LL|RL)$/i;

export function kindFrom(label: string, note = ""): ChannelKind | "unsure" {
  if (MOTION.test(label)) return "motion";
  if (NAMED_ECG.test(label) || NAMED_ECG.test(note)) return /resp/i.test(label) ? "other" : "ecg";
  if (NOT_ECG.test(label)) return "other";
  return leadFrom(label) && !/^[XYZ]$/i.test(label.trim()) ? "ecg" : "unsure";
}

export const isElectrode = (label: string): boolean => ELECTRODE.test(label.trim());

/** Leads that follow from two others by the definition of the leads. */
const DERIVED: readonly [LeadCode, number, number][] = [
  ["III", -1, 1],
  ["aVR", -0.5, -0.5],
  ["aVL", 1, -0.5],
  ["aVF", -0.5, 1],
];

const sameRuns = (a: RawChannel, b: RawChannel) =>
  a.runs.length === b.runs.length &&
  a.runs.every((run, i) => {
    const other = b.runs[i]!;
    return run.count === other.count && run.rate === other.rate && run.startSec === other.startSec;
  });

function mix(a: RawChannel, b: RawChannel, ka: number, kb: number, lead: LeadCode): RawChannel {
  const runs = a.runs.map((run, i): RawRun => ({
    startSec: run.startSec,
    count: run.count,
    rate: run.rate,
    async load(from, to) {
      const [x, y] = await Promise.all([run.load(from, to), b.runs[i]!.load(from, to)]);
      return x.map((v, k) => ka * v + kb * y[k]!);
    },
  }));
  return { label: lead, lead, kind: "ecg", unit: a.unit, scale: a.scale, origin: "derived", runs };
}

/** Adds the leads that can be calculated from those stored. They are always labelled as derived. */
export function withDerivedLeads(channels: readonly RawChannel[]): RawChannel[] {
  const out = [...channels];
  const electrode = (name: string) => channels.find((c) => c.origin === "electrode" && ELECTRODE.exec(c.label.trim())?.[1]?.toUpperCase() === name);
  const [la, ra, ll] = [electrode("LA"), electrode("RA"), electrode("LL")];
  const has = (lead: LeadCode) => out.find((c) => c.lead === lead && c.kind === "ecg");
  if (la && ra && !has("I") && sameRuns(la, ra) && la.unit === ra.unit) out.push(mix(la, ra, 1, -1, "I"));
  if (ll && ra && !has("II") && sameRuns(ll, ra) && ll.unit === ra.unit) out.push(mix(ll, ra, 1, -1, "II"));
  const one = has("I");
  const two = has("II");
  if (one && two && one.unit === two.unit && sameRuns(one, two)) {
    for (const [lead, ka, kb] of DERIVED) if (!has(lead)) out.push(mix(one, two, ka, kb, lead));
  }
  return out;
}

const PREFERRED: readonly (LeadCode | null)[] = ["II", "V5", "I", "V2", "V4", "V6", "V3", "V1", null, "X"];

/** The lead to show first: the usual rhythm lead if there is one, a stored lead before a calculated one. */
export function mainLead<C extends Pick<Channel, "kind" | "lead" | "origin"> & { runs: readonly { count: number; rate: number }[] }>(channels: readonly C[]): C | null {
  const seconds = (c: C) => c.runs.reduce((sum, run) => sum + run.count / run.rate, 0);
  const usable = channels.filter((c) => c.kind === "ecg" && c.origin !== "electrode" && seconds(c) > 0);
  const longest = Math.max(0, ...usable.map(seconds));
  const rank = (c: C) => {
    const at = PREFERRED.indexOf(c.lead);
    // A lead that is there half of the time is no use as the background of the whole recording.
    return (seconds(c) < longest / 2 ? 1000 : 0) + (c.origin === "derived" ? 100 : 0) + (at < 0 ? PREFERRED.length : at);
  };
  return usable.reduce<C | null>((best, c) => (best && rank(best) <= rank(c) ? best : c), null);
}
