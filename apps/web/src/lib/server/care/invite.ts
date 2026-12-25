/**
 * Giving access, and the email that tells the doctor about it. The email goes
 * out when access starts: a new doctor, access given again, or a new address.
 * It has the owner's subject and note and the link. The code is in it when the
 * owner asks for that, and only at the moment it is set or given again here:
 * the database has no readable copy.
 *
 * The access is saved first. An email that fails does not undo it: the caller
 * is told, and the owner can send it again.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, eq, gt, max } from "drizzle-orm";
import { db } from "@intake/db/client";
import { shareLog } from "@intake/db/schema";
import type { NewDoctor, PatchDoctor } from "@/lib/care/contract";
import { endText, momentOf } from "@/lib/care/period";
import { getUserTimeZone } from "@/lib/mcp/queries";
import { accessStatus, logEvent } from "@/lib/server/care/access";
import { addDoctor, CareError, contactEmail, editDoctor, findAccess, isCodeOf, linkSecret, ownWords, patientNameOr } from "@/lib/server/care/doctors";
import { sendInviteEmail } from "@/lib/server/care/email";
import { doctorUrl } from "@/lib/server/care/origin";

const EVERY_MS = 60_000;
const DAY_MS = 86_400_000;
const A_DAY = 10;
/** Of a new access (schema.ts). */
const FIRST_ROUND = 1;

/** The doctor may be anywhere, so a time always comes with its zone. */
const endWords = (end: number, own: string | null, zone: string): string =>
  momentOf(end, own, zone, "end").includes("T") ? `${endText(end, own, own ?? zone)} (${(own ?? zone).replaceAll("_", " ")} time)` : `The end of ${endText(end, own, zone)}`;

/** A code to email, and the round it was given for. A new address starts another round. */
interface CodeFor {
  code: string;
  round: number;
}

/** Email the doctor their link. Returns whether the email service took it. */
async function send(userId: string, id: string, origin: string, now: number, withCode?: CodeFor): Promise<boolean> {
  // Address, link and round come from this one read, so the code can only go where the owner meant it.
  const { grant, contact } = await findAccess(userId, id);
  if (withCode && withCode.round !== grant.round) throw new CareError("This access was changed in the meantime.", 409);
  const words = ownWords(grant);
  const zone = await getUserTimeZone(userId, undefined);
  const ok = await sendInviteEmail(
    {
      to: contactEmail(contact),
      url: doctorUrl(origin, linkSecret(grant)),
      ends: grant.expiresAt === null ? "" : endWords(grant.expiresAt, grant.zone, zone),
      code: withCode?.code ?? "",
      ...words,
      patientName: await patientNameOr(userId, words.patientName),
    },
    randomUUID(),
  );
  // The email is out, whether or not the log can be written.
  if (ok) await logEvent(id, "invited", now).catch((error: unknown) => console.error("[care/invite] log", error instanceof Error ? error.name : "failed"));
  return ok;
}

/** The access is already saved, so whatever goes wrong here is only an email that was not sent. */
async function trySend(userId: string, id: string, origin: string, now: number, withCode?: CodeFor): Promise<boolean> {
  try {
    return await send(userId, id, origin, now, withCode);
  } catch (error) {
    console.error("[care/invite]", error instanceof Error ? error.name : "failed");
    return false;
  }
}

export async function giveAccess(userId: string, input: NewDoctor, origin: string, now = Date.now()): Promise<{ id: string; emailed: boolean }> {
  const id = await addDoctor(userId, input, now);
  return { id, emailed: await trySend(userId, id, origin, now, codeFor(input, FIRST_ROUND)) };
}

/** The code for the email, or none when the owner gives it themselves. */
const codeFor = (input: Pick<PatchDoctor, "code" | "emailCode">, round: number): CodeFor | undefined =>
  input.emailCode && input.code ? { code: input.code, round } : undefined;

/** `emailed` is null when this change does not call for an email. */
export async function changeAccess(
  userId: string,
  id: string,
  input: PatchDoctor,
  origin: string,
  now = Date.now(),
): Promise<{ emailed: boolean | null }> {
  const { mail, round } = await editDoctor(userId, id, input, now);
  return { emailed: mail ? await trySend(userId, id, origin, now, codeFor(input, round)) : null };
}

/** The owner asks for it to be sent again, with the code if they still have it. */
export async function inviteAgain(userId: string, id: string, origin: string, code?: string, now = Date.now()): Promise<{ emailed: boolean }> {
  const { grant } = await findAccess(userId, id);
  if (accessStatus(grant, now) !== "active")
    throw new CareError("This access does not work now. Give access again or set a new code first.", 409);
  if (code !== undefined && !isCodeOf(grant, code)) throw new CareError("This is not the code that is set now. Set a new one to email it.", 400);
  await patientNameOr(userId, ownWords(grant).patientName);
  const [sent] = await db
    .select({ n: count(), last: max(shareLog.at) })
    .from(shareLog)
    .where(and(eq(shareLog.grantId, id), eq(shareLog.event, "invited"), gt(shareLog.at, now - DAY_MS)));
  if (sent && sent.n >= A_DAY) throw new CareError("This doctor got 10 of these emails today. Try again tomorrow.", 409);
  if (sent?.last && Number(sent.last) > now - EVERY_MS) throw new CareError("The email went out just now. Wait a minute to send it again.", 409);
  return { emailed: await trySend(userId, id, origin, now, code === undefined ? undefined : { code, round: grant.round }) };
}
