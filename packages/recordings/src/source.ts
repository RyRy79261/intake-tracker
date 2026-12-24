/** What the browser hands over for a picked or dropped file. Tests pass a named Blob. */
export interface NamedBlob {
  readonly name: string;
  readonly size: number;
  readonly webkitRelativePath?: string;
  slice(from?: number, to?: number): Blob;
}

const BLOCK = 1 << 20;
const KEPT = 12;
const SMALL = 1 << 16;

/**
 * A file on the person's own disk, read in pieces. A three-day recording is hundreds of megabytes, so nothing here
 * reads a whole file unless a format forces it. Big reads go through a few remembered blocks, because the outline
 * and the marks ask for the same bytes one after the other.
 */
export class Source {
  readonly name: string;
  readonly path: string;
  readonly size: number;
  private readonly blocks = new Map<number, Promise<Uint8Array>>();

  constructor(private readonly file: NamedBlob) {
    this.name = file.name.split(/[\\/]/).pop() ?? file.name;
    this.path = file.webkitRelativePath || file.name;
    this.size = file.size;
  }

  /** Bytes `from` up to `to`, cut short at the end of the file. */
  async bytes(from: number, to: number): Promise<Uint8Array> {
    const end = Math.min(to, this.size);
    if (end <= from) return new Uint8Array(0);
    if (end - from <= SMALL) return new Uint8Array(await this.file.slice(from, end).arrayBuffer());
    const out = new Uint8Array(end - from);
    const first = Math.floor(from / BLOCK);
    const last = Math.ceil(end / BLOCK);
    // A few at the same time, but never more than are kept.
    for (let block = first; block < last; block++) {
      for (let next = block + 1; next < Math.min(last, block + 4); next++) void this.block(next).catch(() => {});
      const bytes = await this.block(block);
      const at = block * BLOCK;
      const a = Math.max(from, at);
      const b = Math.min(end, at + bytes.length);
      if (b <= a) break;
      out.set(bytes.subarray(a - at, b - at), a - from);
    }
    return out;
  }

  async view(from: number, to: number): Promise<DataView> {
    const bytes = await this.bytes(from, to);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  stream(from = 0): ReadableStream<Uint8Array<ArrayBuffer>> {
    return this.file.slice(from, this.size).stream();
  }

  private block(index: number): Promise<Uint8Array> {
    const known = this.blocks.get(index);
    if (known) {
      this.blocks.delete(index);
      this.blocks.set(index, known);
      return known;
    }
    const at = index * BLOCK;
    const loading = this.file.slice(at, Math.min(at + BLOCK, this.size)).arrayBuffer().then((buffer) => new Uint8Array(buffer));
    loading.catch(() => this.blocks.delete(index));
    this.blocks.set(index, loading);
    for (const old of this.blocks.keys()) {
      if (this.blocks.size <= KEPT) break;
      this.blocks.delete(old);
    }
    return loading;
  }
}

/** The same files give the same value. Samples from both ends and the size are enough and stay fast. */
export async function fingerprint(sources: readonly Source[]): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null; // not offered on pages opened straight from disk
  const parts: string[] = [];
  for (const source of sources) {
    const ends = [await source.bytes(0, SMALL), await source.bytes(Math.max(0, source.size - SMALL), source.size)];
    const joined = new Uint8Array(ends[0]!.length + ends[1]!.length);
    joined.set(ends[0]!);
    joined.set(ends[1]!, ends[0]!.length);
    parts.push(`${source.size}:${hex(await crypto.subtle.digest("SHA-256", joined))}`);
  }
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.sort().join("\n"))));
}

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
