export const latin1 = (bytes: Uint8Array): string => {
  // TextDecoder("latin1") is really windows-1252, which moves bytes 0x80 to 0x9F. Headers need them as they are.
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return text;
};

/** UTF-8 if it is valid, otherwise the old Windows encoding. */
export function decodeLoosely(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export const trimmed = (text: string): string => text.replace(/^[\0\s]+|[\0\s]+$/g, "");

/** Header numbers as recorders really write them: padded with NUL, `-32.E2`, `.5`, `+1`, a comma for the point. */
export function looseNumber(text: string): number {
  const clean = trimmed(text).replace(",", ".");
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(clean) ? Number(clean) : NaN;
}

/**
 * How many microvolts one unit is, or null when it is not a voltage we can be sure of. "NV" in capitals is left out on
 * purpose: a real sleep recorder writes it and its values are not nanovolts.
 */
export function microvoltsPer(unit: string): number | null {
  const u = trimmed(unit).replace(/^Â/, "").replace(/[µμ]/g, "u");
  if (/^(uV|mcV)$/i.test(u)) return 1;
  if (/^mV$/i.test(u) || /^millivolts?$/i.test(u)) return 1000;
  if (/^V$/i.test(u)) return 1e6;
  if (/^nV$/.test(u)) return 0.001;
  return null;
}
