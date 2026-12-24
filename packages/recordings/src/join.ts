import type { RawChannel, RawRecording } from "./raw";
import { clockMs } from "./start";

const lengthOf = (raw: RawRecording) => Math.max(...raw.channels.flatMap((c) => c.runs.map((run) => run.startSec + run.count / run.rate)));
const readingOf = ({ start }: RawRecording) => (start.date && start.time ? clockMs(start.date, start.time) / 1000 - (start.offsetMin ?? 0) * 60 : null);
const leadsOf = (raw: RawRecording) => raw.channels.filter((c) => c.kind === "ecg").map((c) => c.label).sort().join("|");

/**
 * Some recorders split days into files, and some formats need a new file after every pause. If the pieces have the same
 * leads and tell when they start, they are one recording with the time between them left empty. Null if they are not.
 */
export function join(parts: readonly RawRecording[]): RawRecording | null {
  const first = parts[0]!;
  const same = parts.every((p) =>
    p.format === first.format && p.device === first.device && leadsOf(p) === leadsOf(first) && readingOf(p) !== null &&
    (p.start.offsetMin === null) === (first.start.offsetMin === null) && p.start.doubt === first.start.doubt &&
    p.person.id === first.person.id);
  if (!same) return null;
  const ordered = [...parts].sort((a, b) => readingOf(a)! - readingOf(b)!);
  const zero = readingOf(ordered[0]!)!;
  const offsets: number[] = [];
  let end = 0;
  for (const part of ordered) {
    const slack = part.start.resolutionSec + first.start.resolutionSec;
    let at = readingOf(part)! - zero;
    // Whole-second starts make files that follow each other seem to overlap or leave a small gap. They do not.
    if (offsets.length && Math.abs(at - end) <= slack) at = end;
    if (at < end - 1e-6) return null;
    offsets.push(at);
    end = at + lengthOf(part);
  }

  const labels = [...new Set(ordered.flatMap((p) => p.channels.map((c) => c.label)))];
  const channels = labels.flatMap((label): RawChannel[] => {
    const pieces = ordered.map((p) => p.channels.find((c) => c.label === label));
    const model = pieces.find((c) => c !== undefined)!;
    if (pieces.some((c) => c && c.unit !== model.unit)) return [];
    return [{
      ...model,
      runs: pieces.flatMap((c, i) => c?.runs.map((run) => ({
        startSec: run.startSec + offsets[i]!, count: run.count, rate: run.rate, load: (from: number, to: number) => run.load(from, to),
      })) ?? []),
    }];
  });
  const spread = ordered.some((p) => p.marksIn);
  const tidyMarks = ordered.find((p) => p.tidyMarks)?.tidyMarks;
  const move = (mark: RawRecording["markers"][number], i: number) => ({ ...mark, atSec: mark.atSec + offsets[i]!, untilSec: mark.untilSec === null ? null : mark.untilSec + offsets[i]! });
  return {
    ...ordered[0]!,
    channels,
    // Channel numbers differ from piece to piece, so a joined marker applies to all leads.
    markers: ordered.flatMap((p, i) => p.markers.map((mark) => ({ ...move(mark, i), channels: [] }))),
    beatSets: ordered.flatMap((p, i) => p.beatSets.map((set) => ({ ...set, atSec: set.atSec.map((t) => t + offsets[i]!) }))),
    ...(spread && {
      marksIn: async (from: number, to: number) => (await Promise.all(ordered.map(async (p, i) => {
        const until = i + 1 < offsets.length ? offsets[i + 1]! : Infinity;
        const a = Math.max(from, offsets[i]!);
        const b = Math.min(to, until);
        return p.marksIn && b > a ? (await p.marksIn(a - offsets[i]!, b - offsets[i]!)).map((mark) => ({ ...move(mark, i), channels: [] })) : [];
      }))).flat(),
    }),
    ...(tidyMarks && { tidyMarks }),
    canShowGaps: true,
    warnings: [
      ...ordered.flatMap((p) => p.warnings).filter((w, i, all) => all.findIndex((o) => o.text === w.text) === i),
      { code: "joined", text: `Put together from ${parts.length} files by their start times.` },
    ],
    sources: ordered.flatMap((p) => p.sources),
  };
}
