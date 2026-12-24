import type { StartTime, Warning } from "../types";
import type { RawChannel, RawMarker, RawRecording, RawRun } from "../raw";
import { moment, Refusal } from "../raw";
import type { Reader } from "../reader";
import type { Source } from "../source";
import { kindFrom, leadFrom } from "../leads";
import { clockMs, compactDateTime, NO_START } from "../start";
import { microvoltsPer } from "../text";
import { child, descendants, parseXml, rootName, textAt, type XmlNode } from "../xml";

/**
 * HL7 aECG, the XML that authorities ask for in drug trials. Samples are decimal text, in one or more sets that each
 * have their own start: a printer that records three leads at a time writes four sets, one after the other.
 */

const secondsPer = (unit: string | undefined) => (unit === "ms" ? 0.001 : unit === "us" ? 1e-6 : 1);
const reading = (start: StartTime) => (start.date && start.time ? clockMs(start.date, start.time) / 1000 : null);

const WORDS: Record<string, string> = {
  MDC_ECG_WAVC_PWAVE: "P wave", MDC_ECG_WAVC_QRSWAVE: "QRS", MDC_ECG_WAVC_TWAVE: "T wave", MDC_ECG_WAVC_UWAVE: "U wave",
  MDC_ECG_WAVC_QRSTWAVE: "QRS and T wave", MDC_ECG_WAVC_PEAK: "Peak",
  MDC_ECG_RHY_SINUS_RHY: "Normal rhythm", MDC_ECG_RHY_ATR_FIB: "Atrial fibrillation", MDC_ECG_RHY_ATR_FLUT: "Atrial flutter",
};
const words = (node: XmlNode | undefined) => {
  const { code = "", displayName } = node?.attrs ?? {};
  return displayName || WORDS[code] || code.replace(/^MDC_ECG_/, "").replace(/_/g, " ").toLowerCase();
};

interface Set { startSec: number; rate: number; leads: { label: string; node: XmlNode }[] }

async function open(source: Source): Promise<RawRecording> {
  const { root, cut } = await parseXml(source, ["digits"]);
  const warnings: Warning[] = [];
  const series = [...descendants(root, "series")].filter((s) => child(s, "code")?.attrs["code"] !== "REPRESENTATIVE_BEAT");
  let zero: number | null = null;
  let start = NO_START;
  const sets: Set[] = [];

  for (const one of series) {
    const from = compactDateTime(child(one, "effectiveTime", "low")?.attrs["value"] ?? child(root, "effectiveTime", "low")?.attrs["value"] ?? child(root, "effectiveTime", "center")?.attrs["value"] ?? "");
    const until = reading(compactDateTime(child(one, "effectiveTime", "high")?.attrs["value"] ?? ""));
    for (const holder of one.children) {
      const set = holder.name === "component" ? child(holder, "sequenceSet") : undefined;
      if (!set) continue;
      const sequences = set.children.flatMap((c) => child(c, "sequence") ?? []);
      const time = sequences.find((s) => /^TIME_/.test(child(s, "code")?.attrs["code"] ?? ""));
      const step = child(time, "value", "increment");
      const increment = Number(step?.attrs["value"]) * secondsPer(step?.attrs["unit"]);
      if (!(increment > 0)) { warnings.push({ code: "left-out", text: "One set of leads has no sampling rate and was left out." }); continue; }
      const head = child(time, "value", "head")?.attrs;
      const relative = child(time, "code")?.attrs["code"] === "TIME_RELATIVE";
      const stated = relative ? from : compactDateTime(head?.["value"] ?? "");
      let at = reading(stated) ?? reading(from);
      if (zero === null) { zero = at ?? 0; start = at === null ? NO_START : reading(stated) === null ? from : stated; }
      at ??= zero;
      const leads = sequences.filter((s) => s !== time).map((node) => ({ node, label: child(node, "code")?.attrs["code"] ?? "" }));
      const count = Math.max(0, ...leads.map(({ node }) => child(node, "value", "digits")?.numbers?.length ?? 0));
      let rate = 1 / increment;
      const span = until !== null && reading(from) !== null ? until - reading(from)! : 0;
      // 128 samples a second is 0.0078125 s. Written as 0.0078, three days end seven minutes early.
      if (span > 60 && !cut && Math.abs(count * increment - span) > 2 && Math.abs(count * increment - span) < span * 0.01) {
        rate = count / span;
        warnings.push({ code: "rounded-rate", text: "The sampling rate in the file is rounded. The stated start and end were used instead." });
      }
      sets.push({ startSec: at - zero + (relative ? Number(head?.["value"] ?? 0) * secondsPer(head?.["unit"]) || 0 : 0), rate, leads });
    }
  }

  const channels: (RawChannel & { runs: RawRun[] })[] = [];
  for (const { startSec, rate, leads } of sets) {
    for (const { label: code, node } of leads) {
      const value = child(node, "value");
      const list = child(value, "digits")?.numbers;
      if (!list?.length) continue;
      const scale = child(value, "scale")?.attrs;
      const origin = child(value, "origin")?.attrs;
      const unit = scale?.["unit"] ?? "";
      const micro = microvoltsPer(unit);
      const gain = Number(scale?.["value"] ?? 1) * (micro ?? 1);
      const shift = Number(origin?.["value"] ?? 0) * (microvoltsPer(origin?.["unit"] ?? unit) ?? 1);
      if (!Number.isFinite(gain) || !Number.isFinite(shift)) continue;
      const lead = leadFrom(code);
      const label = lead ?? code.replace(/^MDC_ECG_LEAD_/, "");
      const run: RawRun = { startSec, count: list.length, rate, load: async (a, b) => list.slice(a, b, gain, shift) };
      const known = channels.find((c) => c.label === label && c.runs.every((r) => r.startSec + r.count / r.rate <= startSec + 1e-6));
      if (known) { known.runs.push(run); continue; }
      const kind = kindFrom(code);
      channels.push({
        label, lead, kind: lead || kind === "unsure" ? "ecg" : kind, unit: micro === null ? unit : "uV",
        scale: micro === null ? "unknown" : "stated", origin: "stored", runs: [run],
      });
    }
  }
  if (!channels.some((c) => c.kind === "ecg")) throw new Refusal("no-ecg", "There is no EKG in this HL7 file.");
  if (cut) warnings.push({ code: "cut-off", text: "The file is cut off. What could be read of it was opened." });

  const markers: RawMarker[] = [];
  const secondsOf = (value: string | undefined, relative: boolean, base: number, unit: string | undefined): number | null => {
    if (!value) return null;
    if (relative) { const n = Number(value) * secondsPer(unit); return Number.isFinite(n) ? base + n : null; }
    const t = reading(compactDateTime(value));
    return t === null || zero === null ? null : t - zero;
  };
  for (const one of series) {
    const base = (reading(compactDateTime(child(one, "effectiveTime", "low")?.attrs["value"] ?? "")) ?? zero ?? 0) - (zero ?? 0);
    // Marks in a derived series belong to the averaged beat and must not be drawn on the recording.
    for (const holder of one.children.filter((c) => c.name === "subjectOf" || c.name === "annotationSet")) {
      for (const note of descendants(holder, "annotation")) {
        for (const region of note.children.filter((c) => c.name === "support").flatMap((s) => child(s, "supportingROI") ?? [])) {
          const bounds = region.children.flatMap((c) => child(c, "boundary") ?? []);
          const time = bounds.find((b) => /^TIME_/.test(child(b, "code")?.attrs["code"] ?? ""));
          if (!time) continue;
          const relative = child(time, "code")!.attrs["code"] === "TIME_RELATIVE";
          const value = child(time, "value");
          const at = (name: string) => { const v = child(value, name)?.attrs; return secondsOf(v?.["value"], relative, base, v?.["unit"]); };
          const low = at("low") ?? secondsOf(value?.attrs["value"], relative, base, value?.attrs["unit"]) ?? at("center");
          const high = at("high");
          const first = low ?? high;
          if (first === null) continue;
          const named = child(note, "value");
          const code = child(note, "code")?.attrs["code"] ?? "";
          const what = named?.attrs["code"] ? words(named) : named?.text.trim() || words(child(note, "code"));
          const wave = /WAVC|_BEAT/.test(code);
          const only = bounds.flatMap((b) => { const lead = leadFrom(child(b, "code")?.attrs["code"] ?? ""); const i = channels.findIndex((c) => c.lead === lead); return lead && i >= 0 ? [i] : []; });
          markers.push(moment(/RHY/.test(code) ? "rhythm" : wave ? "wave" : /PACE/.test(code) ? "pacing" : "comment", first, low === null ? `${what} ends` : what,
            [child(value, "low"), child(value, "high")].map((v) => v?.attrs["value"] ?? "").join(" to "),
            { untilSec: low !== null && high !== null && high > low ? high : null, channels: child(region, "code")?.attrs["code"] === "ROIFS" ? only : [], source: "device" }));
        }
      }
    }
  }

  const device = [...descendants(root, "manufacturedSeriesDevice")][0];
  const subject = [...descendants(root, "trialSubject")][0];
  return {
    name: source.name, format: "aecg", formatName: "HL7 aECG", device: textAt(device, "manufacturerModelName") || null, start, channels,
    canShowGaps: true, buttonSupport: "unknown", markers, beatSets: [], warnings,
    person: {
      name: textAt(subject, "subjectDemographicPerson", "name") || null,
      id: child(subject, "id")?.attrs["extension"] ?? (textAt(subject, "subjectDemographicPerson", "PatientID") || null),
      birthDate: child(subject, "subjectDemographicPerson", "birthTime")?.attrs["value"] || null,
    },
    sources: [source],
  };
}

export const aecg: Reader = { claims: (head) => rootName(head) === "AnnotatedECG", open: async (source) => [await open(source)] };
