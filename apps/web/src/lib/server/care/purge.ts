import "server-only";
import { inArray, lt, or } from "drizzle-orm";
import { db } from "@intake/db/client";
import { careContacts, shareGrants, shareLinks, shareSessions } from "@intake/db/schema";

const DAY_MS = 86_400_000;
/** How long an ended access and its log are kept. */
export const KEEP_ENDED_MS = 365 * DAY_MS;

/**
 * The daily clean-up: emailed links and sessions that ran out a day ago, and
 * doctors whose access ended a year ago, with their log.
 */
export async function purgeCare(now = Date.now()): Promise<void> {
  await db.delete(shareLinks).where(lt(shareLinks.expiresAt, now - DAY_MS));
  await db.delete(shareSessions).where(lt(shareSessions.expiresAt, now - DAY_MS));
  const old = now - KEEP_ENDED_MS;
  await db
    .delete(careContacts)
    .where(
      inArray(
        careContacts.id,
        db
          .select({ id: shareGrants.contactId })
          .from(shareGrants)
          .where(or(lt(shareGrants.revokedAt, old), lt(shareGrants.expiresAt, old))),
      ),
    );
}
