/** The rules that decide whether an access works, in one place. */
import "server-only";
import { db } from "@intake/db/client";
import type { shareGrants } from "@intake/db/schema";
import { shareLog } from "@intake/db/schema";
import { SESSION_HOURS, type AccessStatus, type LogEvent } from "@/lib/care/contract";

export type Grant = typeof shareGrants.$inferSelect;

export const EMAIL_LINK_MS = 10 * 60_000;
export const SESSION_MS = SESSION_HOURS * 3_600_000;

export function accessStatus(
  g: Pick<Grant, "revokedAt" | "expiresAt" | "lockedAt">,
  now: number,
): AccessStatus {
  if (g.revokedAt !== null) return "revoked";
  if (g.expiresAt !== null && g.expiresAt <= now) return "ended";
  return g.lockedAt !== null ? "locked" : "active";
}

/** An emailed link or a session counts only until the next change of code or address, or a revoke. */
export const isCurrent = (made: { round: number }, g: Pick<Grant, "round">): boolean => made.round === g.round;

export async function logEvent(grantId: string, event: LogEvent, at: number): Promise<void> {
  await db.insert(shareLog).values({ grantId, event, at });
}
