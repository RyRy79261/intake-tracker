/** The owner's side of doctor access: who has it, to what, and until when. */
import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, desc, eq, max, sql } from "drizzle-orm";
import { db } from "@intake/db/client";
import { careContacts, shareGrants, shareLog } from "@intake/db/schema";
import {
  MAX_TRIES,
  WEAK_CODE,
  isWeakCode,
  type Doctor,
  type LogEvent,
  type LogItem,
  type NewDoctor,
  type PatchDoctor,
} from "@/lib/care/contract";
import { isMetricKey } from "@/lib/care/metrics";
import { atomically } from "@/lib/server/atomic";
import { decryptField, encryptField, FieldDecryptError } from "@/lib/server/field-vault";
import { accessStatus, logEvent, type Grant } from "@/lib/server/care/access";
import { accountName } from "@/lib/server/care/own-name";
import { codeHmac, hashToken, newToken, sameEmail, sameSecret } from "@/lib/server/care/secrets";

export const MAX_DOCTORS = 50;

/** Something the owner can put right; the message is shown to them. */
export class CareError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = "CareError";
  }
}
const notFound = () => new CareError("This doctor is no longer in your list.", 404);

const contactAad = (userId: string, rowId: string, field: "name" | "email") =>
  ({ userId, tableName: "careContacts", rowId, field }) as const;
const linkAad = (userId: string, rowId: string) => ({ userId, tableName: "shareGrants", rowId, field: "linkEnc" }) as const;
/** What the owner adds to the email. */
const OWN_WORDS = ["patientName", "emailSubject", "note"] as const;
type OwnWords = Record<(typeof OWN_WORDS)[number], string>;

type Contact = typeof careContacts.$inferSelect;
export const contactName = (c: Contact): string => decryptField(c.name, contactAad(c.userId, c.id, "name"));
export const contactEmail = (c: Contact): string => decryptField(c.email, contactAad(c.userId, c.id, "email"));

const nameColumn = (userId: string, id: string, name: string) => ({ name: encryptField(name, contactAad(userId, id, "name")) });
const emailColumn = (userId: string, id: string, email: string) => ({ email: encryptField(email, contactAad(userId, id, "email")) });

function freshLink(userId: string, grantId: string) {
  const link = newToken();
  return { linkHash: hashToken(link), linkEnc: encryptField(link, linkAad(userId, grantId)) };
}

/** One access of this owner, with its doctor. */
export async function findAccess(userId: string, id: string) {
  const [found] = await db
    .select({ grant: shareGrants, contact: careContacts })
    .from(shareGrants)
    .innerJoin(careContacts, eq(careContacts.id, shareGrants.contactId))
    .where(and(eq(shareGrants.id, id), eq(shareGrants.userId, userId)))
    .limit(1);
  if (!found) throw notFound();
  return found;
}

const readable = (read: () => string, otherwise: string): string => {
  try {
    return read();
  } catch (error) {
    if (!(error instanceof FieldDecryptError)) throw error;
    return otherwise;
  }
};

/** The owner's name, subject and note for the email. An unreadable one is left out: it must not stop a sign-in. */
export function ownWords(g: Pick<Grant, "id" | "userId" | keyof OwnWords>): OwnWords {
  const read = (field: keyof OwnWords) =>
    readable(() => decryptField(g[field], { userId: g.userId, tableName: "shareGrants", rowId: g.id, field }), "");
  return { patientName: read("patientName"), emailSubject: read("emailSubject"), note: read("note") };
}

/** Only what was sent: an edit without them keeps the old ones. */
const ownWordColumns = (userId: string, rowId: string, input: Pick<PatchDoctor, keyof OwnWords>): Partial<OwnWords> =>
  Object.fromEntries(
    OWN_WORDS.flatMap((field) => {
      const value = input[field];
      return value === undefined ? [] : [[field, encryptField(value, { userId, tableName: "shareGrants", rowId, field })]];
    }),
  );

export async function listDoctors(userId: string, now = Date.now()): Promise<Doctor[]> {
  // Each time has a name of its own: Drizzle does not put the table before it.
  const lastOf = (event: LogEvent, name: string) =>
    db
      .select({ grantId: shareLog.grantId, at: max(shareLog.at).as(`${name}_at`) })
      .from(shareLog)
      .where(eq(shareLog.event, event))
      .groupBy(shareLog.grantId)
      .as(name);
  const [signIns, invites] = [lastOf("signed_in", "sign_ins"), lastOf("invited", "invites")];
  const rows = await db
    .select({ grant: shareGrants, contact: careContacts, lastSignIn: signIns.at, lastInvite: invites.at })
    .from(shareGrants)
    .innerJoin(careContacts, eq(careContacts.id, shareGrants.contactId))
    .leftJoin(signIns, eq(signIns.grantId, shareGrants.id))
    .leftJoin(invites, eq(invites.grantId, shareGrants.id))
    .where(eq(shareGrants.userId, userId))
    .orderBy(desc(shareGrants.createdAt), desc(shareGrants.id));
  return rows.map(({ grant: g, contact, lastSignIn, lastInvite }) => ({
    id: g.id,
    // One unreadable row must not hide the others, or their Revoke buttons.
    name: readable(() => contactName(contact), "Unreadable name"),
    email: readable(() => contactEmail(contact), ""),
    ...ownWords(g),
    scope: g.scope.filter(isMetricKey),
    dataFrom: g.dataFrom,
    dataTo: g.dataTo,
    expiresAt: g.expiresAt,
    zone: g.zone,
    status: accessStatus(g, now),
    triesLeft: Math.max(0, MAX_TRIES - g.failedTries),
    lastSignIn: lastSignIn === null ? null : Number(lastSignIn),
    lastInvite: lastInvite === null ? null : Number(lastInvite),
  }));
}

function checkEnd(expiresAt: number | null, now: number): void {
  if (expiresAt !== null && expiresAt <= now)
    throw new CareError("The end date has passed. Pick a later one or leave it empty.", 400);
}

/** Every code that is saved passes here, from the app and from Claude. */
function checkCode(code: string | undefined): void {
  if (code !== undefined && isWeakCode(code)) throw new CareError(WEAK_CODE, 400);
}

/** A doctor has to know whose records these are: the name given, or the one in the account. Never a guess. */
export async function patientNameOr(userId: string, given: string | undefined): Promise<string> {
  const name = given?.trim() || (await accountName(userId));
  if (!name) throw new CareError("Add your name (patient_name): there is none in your account, and the doctor has to know whose records these are.", 400);
  return name;
}

export async function addDoctor(userId: string, input: NewDoctor, now = Date.now()): Promise<string> {
  checkEnd(input.expiresAt, now);
  checkCode(input.code);
  const patientName = await patientNameOr(userId, input.patientName);
  const [have] = await db.select({ n: count() }).from(shareGrants).where(eq(shareGrants.userId, userId));
  if ((have?.n ?? 0) >= MAX_DOCTORS) throw new CareError(`The list is full (${MAX_DOCTORS}). Remove one first.`, 409);

  const [contactId, id] = [randomUUID(), randomUUID()];
  const stamps = { createdAt: now, updatedAt: now };
  await atomically((tx) => [
    tx.insert(careContacts).values({ id: contactId, userId, ...nameColumn(userId, contactId, input.name), ...emailColumn(userId, contactId, input.email), ...stamps }),
    tx.insert(shareGrants).values({
      id,
      userId,
      contactId,
      ...freshLink(userId, id),
      codeHmac: codeHmac(input.code, id),
      ...ownWordColumns(userId, id, { ...input, patientName }),
      scope: input.scope,
      dataFrom: input.dataFrom,
      dataTo: input.dataTo,
      expiresAt: input.expiresAt,
      zone: input.zone,
      ...stamps,
    }),
    tx.insert(shareLog).values({ grantId: id, at: now, event: "created" }),
  ]);
  return id;
}

/**
 * Change an access. It counts from the doctor's next request.
 *
 * Only the fields that were sent are written, so two edits at once cannot undo
 * each other: a new note must not bring back a metric that was just removed.
 *
 * A new code clears the wrong tries. A new code or address ends open sessions
 * and unused emailed links. Giving revoked access again always takes a new
 * code and makes a new link, because the old ones may be why it was revoked.
 *
 * `mail`: this change needs the email with the link (invite.ts), because it
 * gives access to someone who had none, or has a new code to be emailed.
 * `round`: the one this change leads to.
 */
export async function editDoctor(userId: string, id: string, input: PatchDoctor, now = Date.now()): Promise<{ mail: boolean; round: number }> {
  const { grant, contact } = await findAccess(userId, id);
  checkEnd(input.expiresAt === undefined ? grant.expiresAt : input.expiresAt, now);
  checkCode(input.code);
  const wasRevoked = grant.revokedAt !== null;
  if (wasRevoked && input.code === undefined) throw new CareError("Set a new code to give access again.", 400);
  const newEmail = input.email !== undefined && !sameEmail(readable(() => contactEmail(contact), ""), input.email);
  const newCode = input.code !== undefined;
  const stillLocked = grant.lockedAt !== null && !newCode;
  const mail = !stillLocked && ((newCode && input.emailCode === true) || newEmail || wasRevoked || accessStatus(grant, now) === "ended");
  // An access saved without a name gets one before it is emailed. Any other
  // change stays possible without: taking a metric away must not wait for it.
  const patientName = input.patientName || !mail ? input.patientName : await patientNameOr(userId, input.patientName ?? ownWords(grant).patientName);
  // A limit that stays was meant in the zone it has: under another one a time
  // could read as midnight, and that would share more.
  const keepsLimit = (input.dataFrom === undefined && grant.dataFrom > 0) || (input.dataTo === undefined && grant.dataTo !== null);
  const zone = grant.zone !== null && keepsLimit ? undefined : input.zone;
  const event: LogEvent = wasRevoked ? "created" : newCode ? "new_code" : "changed";

  await atomically((tx) => [
    tx
      .update(careContacts)
      .set({
        ...(input.name !== undefined && nameColumn(userId, contact.id, input.name)),
        ...(input.email !== undefined && emailColumn(userId, contact.id, input.email)),
        updatedAt: now,
      })
      .where(and(eq(careContacts.id, contact.id), eq(careContacts.userId, userId))),
    tx
      .update(shareGrants)
      .set({
        // Drizzle leaves out a column that is undefined.
        scope: input.scope,
        dataFrom: input.dataFrom,
        dataTo: input.dataTo,
        expiresAt: input.expiresAt,
        zone,
        updatedAt: now,
        ...ownWordColumns(userId, id, { ...input, patientName }),
        ...(input.code !== undefined && { codeHmac: codeHmac(input.code, id), failedTries: 0, lockedAt: null }),
        ...((newCode || newEmail) && { round: sql`${shareGrants.round} + 1`, lastEmailAt: null }),
        ...(wasRevoked && { revokedAt: null, ...freshLink(userId, id) }),
      })
      .where(and(eq(shareGrants.id, id), eq(shareGrants.userId, userId))),
    tx.insert(shareLog).values({ grantId: id, at: now, event }),
  ]);
  return { mail, round: grant.round + (newCode || newEmail ? 1 : 0) };
}

/** Whether this is the code that is set now. For the owner only: it is not counted as a try. */
export const isCodeOf = (grant: Pick<Grant, "id" | "codeHmac">, code: string): boolean => sameSecret(codeHmac(code, grant.id), grant.codeHmac);

/** Ends the access at once: the doctor's next request is refused. */
export async function revokeDoctor(userId: string, id: string, now = Date.now()): Promise<void> {
  const changed = await db
    .update(shareGrants)
    .set({ revokedAt: now, round: sql`${shareGrants.round} + 1`, updatedAt: now })
    .where(and(eq(shareGrants.id, id), eq(shareGrants.userId, userId), sql`${shareGrants.revokedAt} IS NULL`))
    .returning({ id: shareGrants.id });
  if (changed.length) return logEvent(id, "revoked", now);
  await findAccess(userId, id); // already revoked is fine, unknown is not
}

/** Takes a doctor off the list, with the access and its log. */
export async function removeDoctor(userId: string, id: string): Promise<void> {
  const { contact } = await findAccess(userId, id);
  await db.delete(careContacts).where(and(eq(careContacts.id, contact.id), eq(careContacts.userId, userId)));
}

/** The secret of the doctor's link, for the owner to copy again. */
export async function doctorLink(userId: string, id: string): Promise<string> {
  const { grant } = await findAccess(userId, id);
  return linkSecret(grant);
}
export const linkSecret = (grant: Grant): string => decryptField(grant.linkEnc, linkAad(grant.userId, grant.id));

export async function doctorLog(userId: string, id: string): Promise<LogItem[]> {
  await findAccess(userId, id);
  const rows = await db
    .select({ at: shareLog.at, event: shareLog.event })
    .from(shareLog)
    .where(eq(shareLog.grantId, id))
    .orderBy(desc(shareLog.at), desc(shareLog.id))
    .limit(200);
  return rows as LogItem[];
}
