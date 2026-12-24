/**
 * The secrets of doctor access. Links, emailed tokens and session cookies are
 * 256 random bits and stored as plain SHA-256: nothing that long can be
 * guessed. A code is short, so it is stored as an HMAC keyed from the server
 * secret and bound to its access: a copy of the database alone cannot be used
 * to try codes, and equal codes do not look equal.
 */
import "server-only";
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { loadMasterKey } from "@/lib/key-vault";
import { normalCode, normalEmail } from "@/lib/care/contract";

export const newToken = (): string => randomBytes(32).toString("base64url");
export const hashToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("base64url");
/** A name for a session that the page may know: neither the token nor the hash that is stored. */
export const sessionId = (token: string): string => hashToken(`id:${token}`).slice(0, 22);

const HKDF_INFO = "intake-tracker share-code v1";

export function codeHmac(code: string, grantId: string): string {
  const key = Buffer.from(hkdfSync("sha256", loadMasterKey(), Buffer.alloc(0), HKDF_INFO, 32));
  return createHmac("sha256", key).update(JSON.stringify([grantId, normalCode(code)]), "utf8").digest("base64url");
}

/** Equal, in time that does not depend on where they differ. */
export function sameSecret(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();
  return timingSafeEqual(digest(a), digest(b));
}

export const sameEmail = (a: string, b: string): boolean => sameSecret(normalEmail(a), normalEmail(b));
