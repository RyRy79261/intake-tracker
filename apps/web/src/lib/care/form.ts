/** The "Add a doctor" form: days and text in, a checked request out. */
import {
  CODE_MIN,
  CodeSchema,
  WEAK_CODE,
  isWeakCode,
  normalCode,
  type Doctor,
  type EditDoctor,
  type NewDoctor,
  type Period,
} from "@/lib/care/contract";
import type { MetricKey } from "@/lib/care/metrics";
import { endOfDay, firstDay, lastDay, startOfDay } from "@/lib/care/period";

export interface DoctorForm {
  name: string;
  email: string;
  code: string;
  /** Days as "YYYY-MM-DD", or "". */
  ends: string;
  from: string;
  to: string;
  scope: readonly MetricKey[];
  patientName: string;
  emailSubject: string;
  note: string;
}
export type FormField = keyof DoctorForm;

export const BLANK: DoctorForm = { name: "", email: "", code: "", ends: "", from: "", to: "", scope: [], patientName: "", emailSubject: "", note: "" };

export function formFor(doctor: Doctor, zone: string, now = Date.now()): DoctorForm {
  const { name, email, patientName, emailSubject, note, scope, dataFrom, dataTo, expiresAt } = doctor;
  return {
    name,
    email,
    patientName,
    emailSubject,
    note,
    scope,
    code: "",
    // An end date that has passed is what ended the access: it has to be set again.
    ends: expiresAt === null || expiresAt <= now ? "" : lastDay(expiresAt, zone),
    from: dataFrom ? firstDay(dataFrom, zone) : "",
    to: dataTo === null ? "" : lastDay(dataTo, zone),
  };
}

/**
 * The period in instants. A day that was not touched keeps its exact moment,
 * so editing a doctor from another time zone does not shift their period.
 */
export function formPeriod(form: Pick<DoctorForm, "from" | "to">, zone: string, was?: Doctor): Period {
  const before = was && formFor(was, zone);
  return {
    dataFrom: before?.from === form.from ? was!.dataFrom : form.from ? (startOfDay(form.from, zone) ?? 0) : 0,
    dataTo: before?.to === form.to ? was!.dataTo : form.to ? endOfDay(form.to, zone) : null,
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
  } else if (normalCode(form.code).length < CODE_MIN) return wrong("code", `Make the code at least ${CODE_MIN} characters.`);
  else if (!CodeSchema.safeParse(form.code).success) return wrong("code", "Use only letters and digits in the code.");
  else if (isWeakCode(form.code)) return wrong("code", WEAK_CODE);

  const before = was && formFor(was, zone, now);
  const expiresAt = form.ends ? (form.ends === before?.ends ? was!.expiresAt : endOfDay(form.ends, zone)) : null;
  if (expiresAt !== null && expiresAt <= now) return wrong("ends", "The end date has passed. Pick a later one or leave it empty.");
  if (!form.patientName.trim()) return wrong("patientName", "Enter your name, so the doctor knows whose records these are.");
  if (form.from && form.to && form.to < form.from) return wrong("to", '"Logs to" is before "Logs from".');
  if (!form.scope.length) return wrong("scope", "Pick at least one metric in Filter.");
  const code = form.code.trim();
  return { ok: true, request: { name, email, scope: [...form.scope], ...formPeriod(form, zone, was), expiresAt, patientName: form.patientName.trim(), emailSubject: form.emailSubject.trim(), note: form.note.trim(), ...(code && { code }) } };
}

/** Eight random digits, in two groups: easy to say on the phone. Never one that is easy to guess. */
export function makeCode(): string {
  for (;;) {
    const code = randomCode();
    if (!isWeakCode(code)) return code;
  }
}

function randomCode(): string {
  const digits: number[] = [];
  while (digits.length < 8) for (const byte of crypto.getRandomValues(new Uint8Array(16))) if (byte < 250 && digits.length < 8) digits.push(byte % 10);
  return `${digits.slice(0, 4).join("")} ${digits.slice(4).join("")}`;
}
