/** The "Add a doctor" form: days and text in, a checked request out. */
import {
  CodeSchema,
  WEAK_CODE,
  isWeakCode,
  type Doctor,
  type EditDoctor,
  type NewDoctor,
  type Period,
} from "@/lib/care/contract";
import type { MetricKey } from "@/lib/care/metrics";
import { instantOf, momentOf } from "@/lib/care/period";

export interface DoctorForm {
  name: string;
  email: string;
  code: string;
  /** Days as "YYYY-MM-DD", and times as "HH:MM", or "". Without a time it is the whole day. */
  ends: string;
  endsTime: string;
  from: string;
  fromTime: string;
  to: string;
  toTime: string;
  scope: readonly MetricKey[];
  patientName: string;
  emailSubject: string;
  note: string;
  /** Off for an inbox that others read too. */
  emailCode: boolean;
}
export type FormField = keyof DoctorForm;

export const BLANK: DoctorForm = { name: "", email: "", code: "", ends: "", endsTime: "", from: "", fromTime: "", to: "", toTime: "", scope: [], patientName: "", emailSubject: "", note: "", emailCode: true };

/** The zone a doctor's days and times are written in: the one they were set in. */
export const zoneOf = (doctor: Doctor | undefined, device: string): string => doctor?.zone ?? device;

const parts = (moment: string | null): [day: string, time: string] => {
  const [day = "", time = ""] = (moment ?? "").split("T");
  return [day, time];
};
const momentIn = (day: string, time: string): string => (time ? `${day}T${time}` : day);

export function formFor(doctor: Doctor, zone: string, now = Date.now()): DoctorForm {
  const { name, email, patientName, emailSubject, note, scope, dataFrom, dataTo, expiresAt } = doctor;
  const [from, fromTime] = parts(dataFrom ? momentOf(dataFrom, doctor.zone, zone, "start") : null);
  const [to, toTime] = parts(dataTo === null ? null : momentOf(dataTo, doctor.zone, zone, "end"));
  // An end date that has passed is what ended the access: it has to be set again.
  const [ends, endsTime] = parts(expiresAt === null || expiresAt <= now ? null : momentOf(expiresAt, doctor.zone, zone, "end"));
  return { name, email, patientName, emailSubject, note, scope, emailCode: true, code: "", ends, endsTime, from, fromTime, to, toTime };
}

/** Further than any record: a period from here is empty. */
const NEVER = 8.64e15;

/**
 * The period in instants. A limit that was not touched keeps its exact moment,
 * so editing a doctor from another time zone does not shift their period.
 */
export function formPeriod(form: Pick<DoctorForm, "from" | "fromTime" | "to" | "toTime">, zone: string, was?: Doctor): Period {
  const before = was && formFor(was, zone);
  const sameFrom = before?.from === form.from && before.fromTime === form.fromTime;
  const sameTo = before?.to === form.to && before.toTime === form.toTime;
  return {
    dataFrom: sameFrom ? was!.dataFrom : form.from ? (instantOf(momentIn(form.from, form.fromTime), zone, "start") ?? NEVER) : 0,
    dataTo: sameTo ? was!.dataTo : form.to ? (instantOf(momentIn(form.to, form.toTime), zone, "end") ?? 0) : null,
    zone: sameFrom && sameTo ? was!.zone : zone,
  };
}

export type Checked = { ok: true; request: EditDoctor & Partial<Pick<NewDoctor, "code">> } | { ok: false; field: FormField; text: string };

export function checkForm(form: DoctorForm, zone: string, was?: Doctor, now = Date.now()): Checked {
  const wrong = (field: FormField, text: string): Checked => ({ ok: false, field, text });
  const name = form.name.trim();
  const email = form.email.trim();
  if (!name) return wrong("name", "Enter the doctor or practice.");
  if (!/^\S+@\S+\.\S+$/.test(email)) return wrong("email", "Enter a full email address.");
  if (!form.code.trim()) {
    if (!was) return wrong("code", "Enter a code, or let the app make one.");
    if (was.status === "revoked") return wrong("code", "Set a new code to give access again.");
    if (was.status === "locked") return wrong("code", "Set a new code to unlock this access.");
  } else if (!CodeSchema.safeParse(form.code).success) return wrong("code", "The code has 8 digits.");
  else if (isWeakCode(form.code)) return wrong("code", WEAK_CODE);

  for (const [day, time, field, edge] of [
    [form.ends, form.endsTime, "ends", "end"],
    [form.from, form.fromTime, "from", "start"],
    [form.to, form.toTime, "to", "end"],
  ] as const) {
    if (time && !day) return wrong(field, "Pick a day for this time.");
    if (day && instantOf(momentIn(day, time), zone, edge) === null) return wrong(field, "The clocks skip this time on that day. Pick another one.");
  }
  const before = was && formFor(was, zone, now);
  const sameEnd = before?.ends === form.ends && before.endsTime === form.endsTime;
  const expiresAt = !form.ends ? null : sameEnd ? was!.expiresAt : instantOf(momentIn(form.ends, form.endsTime), zone, "end");
  if (expiresAt !== null && expiresAt <= now) return wrong("ends", "The end date has passed. Pick a later one or leave it empty.");
  if (!form.patientName.trim()) return wrong("patientName", "Enter your name, so the doctor knows whose records these are.");
  const period = formPeriod(form, zone, was);
  if (period.dataTo !== null && period.dataTo <= period.dataFrom) return wrong("to", '"Logs to" is before "Logs from".');
  if (!form.scope.length) return wrong("scope", "Pick at least one metric in Filter.");
  const code = form.code.trim();
  // A whole last day needs no zone: saving one would turn old whole-day limits into times.
  return { ok: true, request: { name, email, scope: [...form.scope], ...period, ...(!sameEnd && form.endsTime && { zone }), expiresAt, patientName: form.patientName.trim(), emailSubject: form.emailSubject.trim(), note: form.note.trim(), emailCode: form.emailCode, ...(code && { code }) } };
}

/** Eight random digits. Never a code that is easy to guess. */
export function makeCode(): string {
  for (;;) {
    const code = randomCode();
    if (!isWeakCode(code)) return code;
  }
}

function randomCode(): string {
  const digits: number[] = [];
  while (digits.length < 8) for (const byte of crypto.getRandomValues(new Uint8Array(16))) if (byte < 250 && digits.length < 8) digits.push(byte % 10);
  return digits.join("");
}
