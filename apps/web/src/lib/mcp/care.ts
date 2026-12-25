/**
 * Doctor access for the MCP tools: calendar days in, plain answers out. The
 * rules are the Care window's own (lib/server/care/doctors.ts,
 * lib/care/contract.ts); nothing here decides who may see what.
 *
 * What the owner could put right comes back as `{ ok: false, message }`,
 * because the runtime hides the text of a thrown error from the model.
 */
import "server-only";
import {
  NewDoctorSchema,
  PatchDoctorSchema,
  normalEmail,
  showCode, standardSubject,
  type Doctor,
  type Period,
} from "@/lib/care/contract";
import { makeCode } from "@/lib/care/form";
import { METRIC_KEYS, type MetricKey } from "@/lib/care/metrics";
import { instantOf, momentOf } from "@/lib/care/period";
import { getUserTimeZone } from "@/lib/mcp/queries";
import {
  CareError,
  doctorLink,
  doctorLog,
  listDoctors,
  removeDoctor,
  revokeDoctor,
} from "@/lib/server/care/doctors";
import { isEmailReady } from "@/lib/server/care/email";
import { changeAccess, giveAccess, inviteAgain } from "@/lib/server/care/invite";
import { doctorUrl } from "@/lib/server/care/origin";
import { countRecords, readTimeline } from "@/lib/server/care/timeline";

/** "YYYY-MM-DD", first and last day included, or "YYYY-MM-DDTHH:MM". Null: no limit. Undefined: not said. */
export interface Days {
  logsFrom?: string | null | undefined;
  logsTo?: string | null | undefined;
  accessEnds?: string | null | undefined;
}
interface Details extends Days {
  metrics?: MetricKey[] | undefined;
  patientName?: string | undefined;
  emailSubject?: string | undefined;
  note?: string | undefined;
  /** Whether the code goes in the email. */
  emailCode: boolean;
}
export interface AddInput extends Details {
  name: string;
  email: string;
  metrics: MetricKey[];
  code?: string | undefined;
  allowSameEmail?: boolean | undefined;
}
export interface UpdateInput extends Details {
  name?: string | undefined;
  email?: string | undefined;
  code?: string | undefined;
  makeNewCode?: boolean | undefined;
}
/** Who asks, from where, and whether this connection may read the journal. */
export interface Caller {
  userId: string;
  origin: string;
  journal: boolean;
  timezone?: string | undefined;
}

const NO_JOURNAL =
  "This connection may not read the medical journal, so it cannot show it to a doctor either. Leave out the journal metric, or the user removes the intake-tracker connector in Claude's settings, connects it again and approves the journal.";
const mayShow = (caller: Caller, scope: readonly MetricKey[]): void => {
  if (scope.includes("journal") && !caller.journal) throw new CareError(NO_JOURNAL, 400);
};

type Refused = { ok: false; message: string };
async function answered<T extends object>(work: () => Promise<T>): Promise<({ ok: true } & T) | Refused> {
  try {
    return { ok: true, ...(await work()) };
  } catch (error) {
    if (error instanceof CareError) return { ok: false, message: error.message };
    throw error;
  }
}

const iso = (t: number | null): string | null => (t === null ? null : new Date(t).toISOString());

/** The limits in instants. What was not said keeps its exact moment. */
function limits({ logsFrom, logsTo, accessEnds }: Days, zone: string, was: Period & Pick<Doctor, "expiresAt">) {
  const pick = (name: string, moment: string | null | undefined, old: number | null, edge: "start" | "end") => {
    if (moment === undefined) return old;
    if (moment === null) return null;
    const t = instantOf(moment, zone, edge);
    if (t === null) throw new CareError(`${name}: the clocks in ${zone} skip this time on that day. Pick another one.`, 400);
    return t;
  };
  const period = {
    dataFrom: pick("logs_from", logsFrom, was.dataFrom, "start") ?? 0,
    dataTo: pick("logs_to", logsTo, was.dataTo, "end"),
  };
  if (period.dataTo !== null && period.dataTo <= period.dataFrom) throw new CareError("logs_to is before logs_from.", 400);
  return { ...period, zone, expiresAt: pick("access_ends", accessEnds, was.expiresAt, "end") };
}
const OPEN = { dataFrom: 0, dataTo: null, expiresAt: null };

const days = (p: Period, zone: string) => ({
  logs_from: p.dataFrom ? momentOf(p.dataFrom, p.zone, zone, "start") : null,
  logs_to: p.dataTo === null ? null : momentOf(p.dataTo, p.zone, zone, "end"),
});

const shown = (d: Doctor, zone: string) => ({
  doctor_id: d.id,
  name: d.name,
  email: d.email,
  status: d.status,
  metrics: d.scope,
  ...days(d, zone),
  access_ends: d.expiresAt === null ? null : momentOf(d.expiresAt, d.zone, zone, "end"),
  timezone: d.zone ?? zone,
  patient_name: d.patientName,
  email_subject: d.emailSubject || standardSubject(d.patientName),
  note: d.note,
  tries_left: d.triesLeft,
  last_emailed: iso(d.lastInvite),
  last_sign_in: iso(d.lastSignIn),
});

async function findDoctor(userId: string, id: string): Promise<Doctor> {
  const doctor = (await listDoctors(userId)).find((d) => d.id === id);
  if (!doctor) throw new CareError("No doctor on the list has this doctor_id. Call list_doctors.", 404);
  return doctor;
}

/** The doctor as saved, with how many records they can see now. */
async function result(caller: Caller, id: string, zone: string) {
  const doctor = await findDoctor(caller.userId, id);
  return { doctor: shown(doctor, zone), records: await countRecords(caller.userId, doctor, doctor.scope), timezone: zone };
}

const linkOf = async (caller: Caller, id: string) => doctorUrl(caller.origin, await doctorLink(caller.userId, id));

/** A saved request is checked by the same schema as the Care window's. */
function checked<T>(parsed: { success: true; data: T } | { success: false; error: { issues: readonly { path: PropertyKey[] }[] } }): T {
  if (parsed.success) return parsed.data;
  const field = String(parsed.error.issues[0]?.path[0] ?? "");
  throw new CareError(field ? `Not a valid value: ${field}.` : "Not a valid request.", 400);
}

export const doctors = (caller: Caller) =>
  answered(async () => {
    const [list, zone] = await Promise.all([listDoctors(caller.userId), getUserTimeZone(caller.userId, caller.timezone)]);
    return { doctors: list.map((d) => shown(d, zone)), email_ready: isEmailReady(), timezone: zone };
  });

export const lookedLog = (caller: Caller, id: string) =>
  answered(async () => ({ events: (await doctorLog(caller.userId, id)).map((e) => ({ at: iso(e.at), event: e.event })) }));

export const linkFor = (caller: Caller, id: string) =>
  answered(async () => {
    const doctor = await findDoctor(caller.userId, id);
    return { link: await linkOf(caller, id), status: doctor.status };
  });

export const counts = (caller: Caller, asked: Days) =>
  answered(async () => {
    const zone = await getUserTimeZone(caller.userId, caller.timezone);
    const period = limits(asked, zone, OPEN);
    const scope = METRIC_KEYS.filter((k) => k !== "journal" || caller.journal);
    return { records: await countRecords(caller.userId, period, scope), ...days(period, zone), timezone: zone };
  });

export interface PreviewInput extends Days {
  doctorId?: string | undefined;
  metrics?: MetricKey[] | undefined;
  limit: number;
  before?: number | undefined;
}
export const preview = (caller: Caller, { doctorId, metrics, limit, before, ...asked }: PreviewInput) =>
  answered(async () => {
    const zone = await getUserTimeZone(caller.userId, caller.timezone);
    const doctor = doctorId === undefined ? null : await findDoctor(caller.userId, doctorId);
    const scope = doctor?.scope ?? metrics ?? [];
    mayShow(caller, scope);
    const period = doctor ?? limits(asked, zone, OPEN);
    const page = await readTimeline(caller.userId, period, scope, { before, pageRows: limit });
    return {
      metrics: scope,
      ...days(period, zone),
      timezone: period.zone ?? zone,
      records: page.counts,
      entries: page.rows.map((r) => ({
        at: iso(r.at),
        logged_in_timezone: r.zone,
        time_is: r.exact,
        metric: r.metric,
        title: r.title,
        detail: r.detail,
      })),
      before_ms: page.before,
    };
  });

export const add = (caller: Caller, input: AddInput) =>
  answered(async () => {
    mayShow(caller, input.metrics);
    const zone = await getUserTimeZone(caller.userId, caller.timezone);
    if (!input.allowSameEmail) {
      const have = (await listDoctors(caller.userId)).find((d) => normalEmail(d.email) === normalEmail(input.email));
      if (have)
        throw new CareError(
          `${have.name} is already on the list with this email (doctor_id ${have.id}, ${have.status}). Change that one with update_doctor, or set allow_same_email if the user wants a second access.`,
          409,
        );
    }
    const code = input.code ?? makeCode();
    const { id, emailed } = await giveAccess(
      caller.userId,
      checked(
        NewDoctorSchema.safeParse({
          name: input.name,
          email: input.email,
          code,
          scope: input.metrics,
          ...limits(input, zone, OPEN),
          patientName: input.patientName,
          emailSubject: input.emailSubject,
          note: input.note,
          emailCode: input.emailCode,
        }),
      ),
      caller.origin,
    );
    return { ...(await result(caller, id, zone)), emailed, code_emailed: emailed && input.emailCode, link: await linkOf(caller, id), code: showCode(code), email_ready: isEmailReady() };
  });

export const update = (caller: Caller, id: string, input: UpdateInput) =>
  answered(async () => {
    const was = await findDoctor(caller.userId, id);
    // Unless told otherwise, times are meant where the others of this doctor were set.
    const zone = await getUserTimeZone(caller.userId, caller.timezone ?? was.zone ?? undefined);
    mayShow(caller, input.metrics ?? was.scope);
    const next = limits(input, zone, was);
    const code = input.code ?? (input.makeNewCode ? makeCode() : undefined);
    const { emailed } = await changeAccess(
      caller.userId,
      id,
      checked(
        // Only what was given: what is left out keeps the value it has by then.
        PatchDoctorSchema.safeParse({
          name: input.name,
          email: input.email,
          scope: input.metrics,
          dataFrom: input.logsFrom === undefined ? undefined : next.dataFrom,
          dataTo: input.logsTo === undefined ? undefined : next.dataTo,
          expiresAt: input.accessEnds === undefined ? undefined : next.expiresAt,
          zone: input.logsFrom !== undefined || input.logsTo !== undefined || input.accessEnds?.includes("T") ? zone : undefined,
          patientName: input.patientName,
          emailSubject: input.emailSubject,
          note: input.note,
          emailCode: input.emailCode,
          code,
        }),
      ),
      caller.origin,
    );
    // Giving revoked access again makes a new link, and always comes with a new code.
    return { ...(await result(caller, id, zone)), emailed, code_emailed: emailed === true && code !== undefined && input.emailCode, ...(code !== undefined && { link: await linkOf(caller, id), code: showCode(code) }) };
  });

export const invite = (caller: Caller, id: string, code?: string) =>
  answered(async () => {
    const { emailed } = await inviteAgain(caller.userId, id, caller.origin, code);
    return { doctor_id: id, emailed, code_emailed: emailed && code !== undefined };
  });

export const revoke = (caller: Caller, id: string) =>
  answered(async () => {
    await revokeDoctor(caller.userId, id);
    const { name, status } = await findDoctor(caller.userId, id);
    return { doctor_id: id, name, status };
  });

export const remove = (caller: Caller, id: string) =>
  answered(async () => {
    const { name } = await findDoctor(caller.userId, id);
    await removeDoctor(caller.userId, id);
    return { removed: name };
  });
