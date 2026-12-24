import type { Source } from "./source";
import { latin1 } from "./text";

/**
 * A small XML reader that works on a stream and in a worker, where the browser's own is not available. It never loads
 * anything a document points to and knows no entities beyond the five standard ones, so a file cannot make it do work.
 */
export interface XmlNode {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: XmlNode[];
  text: string;
  /** For elements named in `numbers`: their text as numbers, so that days of samples never exist as one string. */
  readonly numbers?: NumberList;
}

const PART = 1 << 20;

/** A long list of numbers in 16-bit parts, or 32-bit floats where a part needs them. */
export class NumberList {
  private readonly parts: (Int16Array | Float32Array)[] = [];
  private carry = "";
  length = 0;

  private push(value: number): void {
    const at = this.length % PART;
    let part = this.parts[this.parts.length - 1];
    if (!at) this.parts.push((part = new Int16Array(PART)));
    if (part instanceof Int16Array && (value !== Math.trunc(value) || value < -32768 || value > 32767)) {
      part = Float32Array.from(part);
      this.parts[this.parts.length - 1] = part;
    }
    part![at] = value;
    this.length++;
  }

  /** Adds text that may begin or end in the middle of a number. */
  add(text: string): void {
    const s = this.carry + text;
    let from = -1;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      const space = c <= 32 || c === 44 || c === 59; // blank, comma, semicolon
      if (!space) { if (from < 0) from = i; continue; }
      if (from >= 0) this.push(Number(s.slice(from, i)));
      from = -1;
    }
    this.carry = from >= 0 ? s.slice(from) : "";
  }
  end(): void {
    if (this.carry) this.push(Number(this.carry));
    this.carry = "";
  }

  slice(from: number, to: number, gain = 1, zero = 0): Float32Array {
    const out = new Float32Array(Math.max(0, Math.min(to, this.length) - from));
    for (let i = 0; i < out.length; ) {
      const at = (from + i) % PART;
      const part = this.parts[Math.floor((from + i) / PART)]!;
      const n = Math.min(PART - at, out.length - i);
      for (let k = 0; k < n; k++) out[i + k] = part[at + k]! * gain + zero;
      i += n;
    }
    return out;
  }
}

function encodingOf(head: Uint8Array): string {
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0x3c && head[1] === 0)) return "utf-16le";
  if ((head[0] === 0xfe && head[1] === 0xff) || (head[0] === 0 && head[1] === 0x3c)) return "utf-16be";
  return /^[^<]*<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/.exec(latin1(head.subarray(0, 512)))?.[1] ?? "utf-8";
}

function decoder(head: Uint8Array): TextDecoder {
  const named = encodingOf(head);
  try {
    // A file that says UTF-16 in its first line but is written in single bytes is common after a conversion.
    return new TextDecoder(/^utf-?16$/i.test(named) ? "utf-8" : named);
  } catch {
    return new TextDecoder("windows-1252");
  }
}

const local = (name: string) => name.slice(name.indexOf(":") + 1);

/** The name of the outermost element, or null if this is not XML. */
export function rootName(head: Uint8Array): string | null {
  const text = decoder(head).decode(head);
  // What may stand before it: spaces, processing instructions, comments and a document type.
  const before = /[\s\uFEFF]+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>/y;
  const name = /<([A-Za-z_][\w:.-]*)/y;
  while (before.test(text)) name.lastIndex = before.lastIndex;
  const m = name.exec(text);
  return m ? local(m[1]!) : null;
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
function plain(text: string): string {
  return text.includes("&")
    ? text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(lt|gt|amp|quot|apos));/gi, (all, dec: string, hex: string, name: string) => {
        if (name) return ENTITIES[name.toLowerCase()]!;
        const code = dec ? Number(dec) : parseInt(hex, 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
      })
    : text;
}

/** Reads the whole document. `cut` is true when it stopped before its end. */
export async function parseXml(source: Source, numbers: readonly string[] = []): Promise<{ root: XmlNode; cut: boolean }> {
  const top: XmlNode = { name: "", attrs: {}, children: [], text: "" };
  const open: XmlNode[] = [top];
  let here = top;
  let rest = "";

  const text = (value: string) => {
    if (here.numbers) here.numbers.add(value);
    else if (here !== top) here.text += plain(value);
  };
  /** Handles everything in `s` that is complete and returns what is not. */
  const take = (s: string, last: boolean): string => {
    let at = 0;
    while (at < s.length) {
      const lt = s.indexOf("<", at);
      if (lt < 0) {
        // Numbers may go in pieces. Other text waits, so that an entity is not split.
        if (!here.numbers && !last) return s.slice(at);
        text(s.slice(at));
        return "";
      }
      if (lt > at) text(s.slice(at, lt));
      const skip = s.startsWith("<!--", lt) ? "-->" : s.startsWith("<![CDATA[", lt) ? "]]>" : s.startsWith("<?", lt) ? "?>" : null;
      if (!skip && !last && s.length - lt < 9) return s.slice(lt);
      if (skip) {
        const end = s.indexOf(skip, lt);
        if (end < 0) return s.slice(lt);
        if (skip === "]]>") here.text += s.slice(lt + 9, end);
        at = end + skip.length;
        continue;
      }
      if (s[lt + 1] === "!") {
        const m = /^<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/i.exec(s.slice(lt, lt + 65536));
        if (!m) return s.slice(lt);
        at = lt + m[0].length;
        continue;
      }
      // A ">" is allowed inside quotes.
      let end = lt + 1;
      for (let quote = ""; end < s.length; end++) {
        const c = s[end]!;
        if (quote) { if (c === quote) quote = ""; }
        else if (c === '"' || c === "'") quote = c;
        else if (c === ">") break;
      }
      if (end >= s.length) return s.slice(lt);
      const tag = s.slice(lt + 1, end);
      at = end + 1;
      if (tag[0] === "/") {
        here.numbers?.end();
        const name = local(tag.slice(1).trim());
        const depth = open.findLastIndex((node) => node.name === name);
        if (depth > 0) open.length = depth;
        here = open[open.length - 1]!;
        continue;
      }
      const closed = tag.endsWith("/");
      const [, full = ""] = /^([^\s/]+)/.exec(tag) ?? [];
      const attrs: Record<string, string> = {};
      for (const m of tag.slice(full.length).matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[local(m[1]!)] = plain(m[2] ?? m[3] ?? "");
      const name = local(full);
      const node: XmlNode = { name, attrs, children: [], text: "", ...(numbers.includes(name) && { numbers: new NumberList() }) };
      here.children.push(node);
      if (!closed) { open.push(node); here = node; }
    }
    return "";
  };

  const decode = decoder(await source.bytes(0, 1024));
  const reader = source.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    rest = take(rest + (done ? decode.decode() : decode.decode(value, { stream: true })), done);
    if (done) break;
  }
  const cut = open.length > 1 || rest.trim() !== "";
  for (const node of open) node.numbers?.end();
  const root = top.children[0];
  if (!root) throw new SyntaxError("no element");
  return { root, cut };
}

/** The first element at the end of a path of names. */
export function child(node: XmlNode | undefined, ...path: readonly string[]): XmlNode | undefined {
  let at = node;
  for (const name of path) at = at?.children.find((c) => c.name === name);
  return at;
}
export const textAt = (node: XmlNode | undefined, ...path: readonly string[]): string => child(node, ...path)?.text.trim() ?? "";
export function* descendants(node: XmlNode, name: string): Generator<XmlNode> {
  for (const c of node.children) {
    if (c.name === name) yield c;
    yield* descendants(c, name);
  }
}

/** Strict on purpose: leaving out one odd character would shift every sample after it. */
export function base64(text: string): Uint8Array {
  const clean = text.replace(/\s+|=+\s*$/g, "");
  if (/[^A-Za-z0-9+/]/.test(clean)) throw new SyntaxError("not base64");
  // One character over cannot hold a byte. It is left when a file is cut off.
  return Uint8Array.from(atob(clean.length % 4 === 1 ? clean.slice(0, -1) : clean), (c) => c.charCodeAt(0));
}

/** The checksum of ZIP and PNG. GE MUSE writes one for each lead. */
export function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
