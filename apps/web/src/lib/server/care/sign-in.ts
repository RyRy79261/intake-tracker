/**
 * The doctor's side: link + email + code -> an emailed link -> a session.
 *
 * Every step reads the access again, so a revoke, an end date, a lock or a new
 * code counts from the next request on. What a doctor may see is only ever
 * taken from the row read here.
 */
import "server-only";
import { and, count, eq, gt, isNull, lt, lte, min, or, sql } from "drizzle-orm";
import { db } from "@intake/db/client";
import { careContacts, shareGrants, shareLinks, shareLog, shareSessions } from "@intake/db/schema";
import { MAX_TRIES, type OpenAnswer, type SessionRefusal, type SignInAnswer } from "@/lib/care/contract";
import { isMetricKey, type MetricKey } from "@/lib/care/metrics";
import { accessStatus, EMAIL_LINK_MS, isCurrent, logEvent, SESSION_MS, type Grant } from "@/lib/server/care/access";
import { contactEmail, ownWords } from "@/lib/server/care/doctors";
import { sendSignInEmail } from "@/lib/server/care/email";
import { codeHmac, hashToken, newToken, sameEmail, sameSecret, sessionId } from "@/lib/server/care/secrets";

const EMAIL_EVERY_MS = 60_000;
const DAY_MS = 86_400_000;
const EMAILS_A_DAY = 10;

/** Check link, email and code, and email a one-time link when all three are right. */
export async function requestSignIn(
  input: { link: string; email: string; code: string },
  origin: string,
  now = Date.now(),
): Promise<SignInAnswer> {
  const [found] = await db
    .select({ grant: shareGrants, contact: careContacts })
    .from(shareGrants)
    .innerJoin(careContacts, eq(careContacts.id, shareGrants.contactId))
    .where(eq(shareGrants.linkHash, hashToken(input.link)))
    .limit(1);
  if (!found) return { status: "ended" };
  const { grant, contact } = found;
  const status = accessStatus(grant, now);
  if (status === "locked") return { status: "locked" };
  if (status !== "active") return { status: "ended" };

  // Take a try before looking at the answer, and give it back when it was
  // right. Many requests at once can then never get more than the limit.
  const [taken] = await db
    .update(shareGrants)
    .set({ failedTries: sql`${shareGrants.failedTries} + 1` })
    .where(and(eq(shareGrants.id, grant.id), isNull(shareGrants.lockedAt), lt(shareGrants.failedTries, MAX_TRIES)))
    .returning({ tries: shareGrants.failedTries, codeHmac: shareGrants.codeHmac });
  if (!taken) return { status: "locked" };

  const rightCode = sameSecret(taken.codeHmac, codeHmac(input.code, grant.id));
  const rightEmail = sameEmail(contactEmail(contact), input.email);
  if (!rightCode || !rightEmail) {
    await logEvent(grant.id, "wrong_code", now);
    if (taken.tries < MAX_TRIES) return { status: "wrong", triesLeft: MAX_TRIES - taken.tries };
    await db
      .update(shareGrants)
      .set({ lockedAt: now })
      // Not when the owner set a new code in the meantime.
      .where(and(eq(shareGrants.id, grant.id), eq(shareGrants.codeHmac, taken.codeHmac)));
    await logEvent(grant.id, "locked", now);
    return { status: "locked" };
  }
  await db
    .update(shareGrants)
    .set({ failedTries: sql`GREATEST(${shareGrants.failedTries} - 1, 0)` })
    .where(eq(shareGrants.id, grant.id));

  // The round read together with the address: if either changes while the
  // email is on its way, the link in it no longer counts.
  return sendLink(grant, contactEmail(contact), origin, now);
}

async function sendLink(grant: Grant, to: string, origin: string, now: number): Promise<SignInAnswer> {
  const { id: grantId, round } = grant;
  const [sent] = await db
    .select({ n: count(), first: min(shareLog.at) })
    .from(shareLog)
    .where(and(eq(shareLog.grantId, grantId), eq(shareLog.event, "email_sent"), gt(shareLog.at, now - DAY_MS)));
  if (sent && sent.n >= EMAILS_A_DAY)
    return { status: "wait", why: "day", seconds: Math.ceil((Number(sent.first) + DAY_MS - now) / 1000) };

  // One statement decides, so two requests at once send one email.
  const claimed = await db
    .update(shareGrants)
    .set({ lastEmailAt: now })
    .where(
      and(
        eq(shareGrants.id, grantId),
        or(isNull(shareGrants.lastEmailAt), lte(shareGrants.lastEmailAt, now - EMAIL_EVERY_MS)),
      ),
    )
    .returning({ id: shareGrants.id });
  if (!claimed.length) {
    const [g] = await db
      .select({ at: shareGrants.lastEmailAt })
      .from(shareGrants)
      .where(eq(shareGrants.id, grantId));
    return { status: "wait", why: "minute", seconds: Math.max(1, Math.ceil(((g?.at ?? now) + EMAIL_EVERY_MS - now) / 1000)) };
  }

  const token = newToken();
  const tokenHash = hashToken(token);
  await db.insert(shareLinks).values({ tokenHash, grantId, round, expiresAt: now + EMAIL_LINK_MS, createdAt: now });
  const ok = await sendSignInEmail({ to, url: `${origin}/shared/open#${token}`, patientName: ownWords(grant).patientName }, tokenHash);
  if (!ok) {
    await db.delete(shareLinks).where(eq(shareLinks.tokenHash, tokenHash));
    await db.update(shareGrants).set({ lastEmailAt: null }).where(eq(shareGrants.id, grantId));
    return { status: "not_sent" };
  }
  await logEvent(grantId, "email_sent", now);
  return { status: "sent" };
}

/** Use up an emailed link. Returns the session token for the cookie. */
export async function openLink(token: string, now = Date.now()): Promise<{ answer: OpenAnswer; session?: string }> {
  const [link] = await db
    .update(shareLinks)
    .set({ usedAt: now })
    .where(and(eq(shareLinks.tokenHash, hashToken(token)), isNull(shareLinks.usedAt), gt(shareLinks.expiresAt, now)))
    .returning({ grantId: shareLinks.grantId, round: shareLinks.round });
  if (!link) return { answer: { status: "used" } };
  const [grant] = await db.select().from(shareGrants).where(eq(shareGrants.id, link.grantId)).limit(1);
  const status = grant && accessStatus(grant, now);
  if (!status || status === "revoked" || status === "ended") return { answer: { status: "ended" } };
  // Locked: signing in again is what tells them so.
  if (status === "locked" || !isCurrent(link, grant)) return { answer: { status: "used" } };

  const session = newToken();
  await db.insert(shareSessions).values({
    tokenHash: hashToken(session),
    grantId: grant.id,
    round: link.round,
    expiresAt: now + SESSION_MS,
    createdAt: now,
  });
  await logEvent(grant.id, "signed_in", now);
  return { answer: { status: "open" }, session };
}

/** What a session may read. Never a login: it names no account to act as. */
export interface ShareSession {
  /** Tells sessions apart in the page. It opens nothing. */
  id: string;
  grantId: string;
  ownerId: string;
  scope: MetricKey[];
  dataFrom: number;
  dataTo: number | null;
  zone: string | null;
  sessionEndsAt: number;
}

export async function checkSession(
  token: string | undefined,
  now = Date.now(),
): Promise<{ session: ShareSession } | { refused: SessionRefusal }> {
  if (!token) return { refused: "signed_out" };
  const [found] = await db
    .select({ session: shareSessions, grant: shareGrants })
    .from(shareSessions)
    .innerJoin(shareGrants, eq(shareGrants.id, shareSessions.grantId))
    .where(eq(shareSessions.tokenHash, hashToken(token)))
    .limit(1);
  if (!found) return { refused: "signed_out" };
  const { session: s, grant: g } = found;
  const status = accessStatus(g, now);
  if (status === "revoked" || status === "ended") return { refused: "ended" };
  if (status === "locked" || s.endedAt !== null || s.expiresAt <= now || !isCurrent(s, g)) return { refused: "signed_out" };
  return {
    session: {
      id: sessionId(token),
      grantId: g.id,
      ownerId: g.userId,
      scope: g.scope.filter(isMetricKey),
      dataFrom: g.dataFrom,
      dataTo: g.dataTo,
      zone: g.zone,
      sessionEndsAt: Math.min(s.expiresAt, g.expiresAt ?? Infinity),
    },
  };
}

/** Note that the record was read; "Viewed" is logged once per session. */
export async function noteView(token: string, now = Date.now()): Promise<void> {
  const tokenHash = hashToken(token);
  const first = await db
    .update(shareSessions)
    .set({ lastSeenAt: now })
    .where(and(eq(shareSessions.tokenHash, tokenHash), isNull(shareSessions.lastSeenAt)))
    .returning({ grantId: shareSessions.grantId });
  if (first[0]) await logEvent(first[0].grantId, "viewed", now);
  else await db.update(shareSessions).set({ lastSeenAt: now }).where(eq(shareSessions.tokenHash, tokenHash));
}

export async function endSession(token: string, now = Date.now()): Promise<void> {
  const ended = await db
    .update(shareSessions)
    .set({ endedAt: now })
    .where(
      and(eq(shareSessions.tokenHash, hashToken(token)), isNull(shareSessions.endedAt), gt(shareSessions.expiresAt, now)),
    )
    .returning({ grantId: shareSessions.grantId });
  if (ended[0]) await logEvent(ended[0].grantId, "signed_out", now);
}
