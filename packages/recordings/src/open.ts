import type { Answers, DataType, OpenRecording, Outcome, Warning } from "./types";
import { MissingFiles, NeedsAnswers, Refusal, type RawRecording } from "./raw";
import type { Reader } from "./reader";
import { Source, type NamedBlob } from "./source";
import { aecg } from "./formats/aecg";
import { muse, philips } from "./formats/cart-xml";
import { edf } from "./formats/edf";
import { dicom } from "./formats/dicom";
import { ishne } from "./formats/ishne";
import { scp } from "./formats/scp";
import { text } from "./formats/text";
import { wfdb } from "./formats/wfdb";
import { join } from "./join";
import { finish } from "./recording";
import { whyNot } from "./why-not";

const HEAD = 1 << 16;

/** In the order they are asked. Text comes last because almost anything can look like it. */
const READERS: Record<DataType, readonly Reader[]> = {
  ecg: [edf, ishne, aecg, muse, philips, dicom, scp, wfdb, text],
};

/**
 * Opens files as one kind of data. Whatever the format, the result is the same `OpenRecording`; if that is not possible
 * the outcome says what is missing, what to ask or why not. Nothing leaves this machine.
 */
export async function openFiles(files: NamedBlob | readonly NamedBlob[], type: DataType, answers: Answers = {}): Promise<Outcome<OpenRecording>> {
  const sources = (Array.isArray(files) ? (files as readonly NamedBlob[]) : [files as NamedBlob])
    .filter((file) => !/(^|[\\/])(\.|Thumbs\.db$|desktop\.ini$)/i.test(file.name))
    .map((file) => new Source(file));
  if (!sources.length) return { status: "refused", code: "nothing", text: "No file was chosen." };
  try {
    return { status: "ready", recording: await openSources(sources, type, answers) };
  } catch (error) {
    if (error instanceof Refusal) return { status: "refused", code: error.code, text: error.message };
    if (error instanceof MissingFiles) return { status: "missing", text: error.message, files: error.files };
    if (error instanceof NeedsAnswers) return { status: "questions", formatName: error.formatName, questions: error.questions, preview: error.preview };
    if (error instanceof DOMException && error.name === "NotReadableError") {
      return { status: "refused", code: "unreadable", text: "The file can no longer be read. It may have been moved or changed. Choose it again." };
    }
    if (error instanceof RangeError || error instanceof TypeError || error instanceof SyntaxError) {
      // A reader ran into bytes that make no sense. That is the file's fault, not a reason to take the page down.
      return { status: "refused", code: "damaged", text: "This file is damaged, so it cannot be read." };
    }
    throw error;
  }
}

async function openSources(sources: readonly Source[], type: DataType, answers: Answers): Promise<OpenRecording> {
  const opened: RawRecording[] = [];
  const problems: { source: Source; error: Error }[] = [];
  const left = new Set(sources);
  for (const reader of READERS[type]) {
    for (const source of sources) {
      if (!left.has(source)) continue;
      const head = await source.bytes(0, HEAD);
      if (!reader.claims(head, source)) continue;
      try {
        for (const raw of await reader.open(source, { all: sources, answers })) {
          if (!raw.sources.some((s) => s === source || left.has(s))) continue;
          opened.push(raw);
          for (const used of raw.sources) left.delete(used);
        }
        left.delete(source);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        left.delete(source);
        problems.push({ source, error });
      }
    }
  }
  if (!opened.length) {
    const first = problems[0];
    if (first) throw first.error;
    throw new Refusal(...(await whyNot(sources)));
  }
  let raw = opened[0]!;
  if (opened.length > 1) {
    const joined = join(opened);
    const chosen = answers.recording === undefined ? undefined : opened[Number(answers.recording)];
    if (!joined && !chosen) {
      throw new NeedsAnswers("Several recordings", [{
        id: "recording", text: "These files hold more than one recording. Which one do you want to see?", number: false, suggestion: null,
        options: opened.map((o, i) => ({ value: String(i), label: o.name })),
      }]);
    }
    raw = joined ?? chosen!;
  }
  const more: Warning[] = [
    ...problems.map(({ source, error }) => ({ code: "left-out", text: `${source.name} was left out. ${error instanceof NeedsAnswers ? "It cannot be read without more details." : error instanceof Refusal || error instanceof MissingFiles ? error.message : "It is damaged."}` })),
    ...(left.size ? [{ code: "left-out", text: `Not part of the recording: ${[...left].map((s) => s.name).join(", ")}.` }] : []),
  ];
  return finish(raw, type, more);
}
