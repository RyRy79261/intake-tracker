import type { Answers } from "./types";
import type { RawRecording } from "./raw";
import type { Source } from "./source";

/**
 * One file format. Adding one means writing these two functions and listing the reader in `open.ts`.
 * `claims` must go by content: names and extensions are wrong too often.
 */
export interface Reader {
  claims(head: Uint8Array, source: Source): boolean;
  /** `all` holds every file that was picked, for formats that spread a recording over several. */
  open(source: Source, context: { readonly all: readonly Source[]; readonly answers: Answers }): Promise<RawRecording[]>;
}
