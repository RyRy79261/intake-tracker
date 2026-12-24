import { untestedXml } from "./formats/cart-xml";
import type { Source } from "./source";
import { latin1 } from "./text";

const REPORT = "This is a report, not the recording itself. Ask for the raw recording as EDF (or ISHNE, MIT or DICOM).";
const PACKED = "This file is packed. Unpack it first, then choose what is inside.";
const PICTURE = "This is a picture. There is no signal in it. Ask for the raw recording as EDF.";

const HOW = "Ask for the recording as EDF. ISHNE, MIT (WFDB), SCP, HL7 aECG and DICOM work too.";

const starts = (bytes: Uint8Array, text: string, at = 0) => latin1(bytes.subarray(at, at + text.length)) === text;

function reason(head: Uint8Array): [string, string] | null {
  if (starts(head, "%PDF")) return ["report", REPORT];
  if (starts(head, "PK\x03\x04") || starts(head, "PK\x05\x06")) {
    return latin1(head.subarray(0, 4096)).includes("word/") || latin1(head.subarray(0, 4096)).includes("[Content_Types].xml")
      ? ["report", "This is an Office document, not a recording. Ask for the raw recording as EDF, or save a table as CSV."]
      : ["packed", PACKED];
  }
  if (starts(head, "\x1f\x8b") || starts(head, "7z\xbc\xaf") || starts(head, "Rar!")) return ["packed", PACKED];
  if (starts(head, "\x89PNG") || starts(head, "\xff\xd8\xff") || starts(head, "GIF8") || starts(head, "II*\0") || starts(head, "MM\0*")) return ["picture", PICTURE];
  if (starts(head, "GDF ")) return ["gdf", "This is a GDF file, a format for brain-wave research. Ask for the recording as EDF."];
  if (starts(head, "SR_RESEARCH")) return ["other-signal", "This is an eye-tracking file, not an EKG."];
  if (starts(head, "\xd0\xcf\x11\xe0")) return ["report", "This is an old Office document, not a recording. Ask for the raw recording as EDF."];
  const xml = untestedXml(head);
  if (xml) return ["untested", `This is ${xml}. No real file of that kind could be found to test with, so it is not read here. ${HOW}`];
  return null;
}

/** The best sentence for files that no reader recognised: what it is, and what to ask for instead. */
export async function whyNot(sources: readonly Source[]): Promise<[string, string]> {
  for (const source of sources) {
    const found = reason(await source.bytes(0, 8192));
    if (found) return found;
  }
  const only = sources[0]!;
  if (!only.size) return ["empty", "This file is empty."];
  if (/\.dat$/i.test(only.name)) return ["header-missing", `${only.name} holds only the samples. Choose ${only.name.replace(/\.dat$/i, ".hea")} as well.`];
  if (/\.(atr|qrs|ann|ari)$/i.test(only.name)) return ["header-missing", `${only.name} holds only marks. Choose the recording it belongs to as well.`];
  return ["unknown", `This is not a kind of EKG file that can be read here. ${HOW}`];
}
