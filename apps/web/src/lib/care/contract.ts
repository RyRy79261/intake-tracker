/**
 * What crosses the wire for doctor access: the Care window's requests
 * (`/api/care/*`) and the doctor's (`/api/shared/*`). Browser-safe.
 */
import { z } from "zod";
import { METRIC_KEYS, inOrder, type MetricCounts, type MetricKey } from "@/lib/care/metrics";

export const MAX_TRIES = 10;
export const CODE_DIGITS = 8;
export const NOTE_MAX = 600;
export const SUBJECT_MAX = 120;
export const NAME_MAX = 120;

/** The subject of the email that gives a doctor their link, unless the owner wrote their own. */
export const standardSubject = (patientName: string): string =>
  patientName.trim() ? `Patient ${patientName.trim()} - intake data for EKG insights` : "Intake data for EKG insights";
/** How long a doctor can read after opening the emailed link. */
export const SESSION_HOURS = 3;

/** The code as it is compared: capitals, spaces and dashes do not matter. */
export const normalCode = (code: string): string =>
  code.normalize("NFKC").replace(/[\s\-\u2010-\u2015]/g, "").toLowerCase();

const isCode = (code: string) => /^\d{8}$/.test(normalCode(code));
/** "4827-1950": as it is shown, emailed and typed. */
export const showCode = (code: string): string => normalCode(code).replace(/^(\d{4})(\d{4})$/, "$1-$2");


export const WEAK_CODE = "This code is too easy to guess. Avoid one repeated character, a repeated pattern and runs like 12345678.";
/**
 * One or two digits, a short part repeated (48274827), or a run (12345678,
 * 11223344, 12345679): what someone guesses in the first ten tries.
 */
export function isWeakCode(code: string): boolean {
  const chars = [...normalCode(code)];
  if (new Set(chars).size < 3) return true;
  for (let part = 1; part <= chars.length / 2; part++) if (chars.every((c, i) => i < part || c === chars[i - part])) return true;
  // 9 and 0 are neighbours too.
  const near = (a: string, b: string) => Math.abs(a.codePointAt(0)! - b.codePointAt(0)!) <= 1 || a + b === "90" || a + b === "09";
  return chars.filter((c, i) => i > 0 && !near(chars[i - 1]!, c)).length < 2;
}
export const normalEmail = (email: string): string => email.trim().toLowerCase();

/** A new code. Signing in checks no format: a wrong code is only wrong. */
export const CodeSchema = z.string().max(100).refine(isCode);
const EmailSchema = z.string().trim().max(254).pipe(z.email());
const instant = z.number().int().min(0).max(8.64e15);
const ScopeSchema = z
  .array(z.enum(METRIC_KEYS))
  .min(1)
  .max(METRIC_KEYS.length)
  .transform((keys) => inOrder(keys));

const isZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};
const periodFields = {
  /** 0 = from the start. */
  dataFrom: instant,
  /** Exclusive. Null = up to now. */
  dataTo: instant.nullable(),
  /** The IANA zone the limits were set in, to write them back as they were given. None: whole days. */
  zone: z.string().max(64).refine(isZone).nullish(),
};
const endsAfterStart = (p: { dataFrom: number; dataTo: number | null }) => p.dataTo === null || p.dataTo > p.dataFrom;

const oneLine = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max));

const doctorFields = {
  name: z.string().trim().min(1).max(NAME_MAX),
  email: EmailSchema,
  scope: ScopeSchema,
  ...periodFields,
  /** Null = until revoked. */
  expiresAt: instant.nullable(),
  /** These three are for the email that gives them the link. Left out of an edit, the old ones stay. */
  patientName: oneLine(NAME_MAX).optional(),
  emailSubject: oneLine(SUBJECT_MAX).optional(),
  note: z
    .string()
    .transform((s) => s.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().max(NOTE_MAX))
    .optional(),
  /** Put the code sent with this request in the email to the doctor. Not saved. */
  emailCode: z.boolean().optional(),
};

export const NewDoctorSchema = z.object({ ...doctorFields, code: CodeSchema }).refine(endsAfterStart);
/** An edit. Without a code the old one stays. */
export const EditDoctorSchema = z.object({ ...doctorFields, code: CodeSchema.optional() }).refine(endsAfterStart);
/** An edit of only some fields. The caller checks that the period does not end before it starts. */
export const PatchDoctorSchema = z.object({ ...doctorFields, code: CodeSchema }).partial();
/** Sending the email again. The code goes in only if the owner still has it: we keep no readable copy. */
export const InviteSchema = z.object({ code: CodeSchema.optional() });
export const PeriodSchema = z.object(periodFields).refine(endsAfterStart);
export const PreviewSchema = z
  .object({ ...periodFields, scope: ScopeSchema, before: instant.nullish() })
  .refine(endsAfterStart);

export type NewDoctor = z.infer<typeof NewDoctorSchema>;
export type EditDoctor = z.infer<typeof EditDoctorSchema>;
export type PatchDoctor = z.infer<typeof PatchDoctorSchema>;
export type Period = z.infer<typeof PeriodSchema>;

export type AccessStatus = "active" | "locked" | "ended" | "revoked";

/** One doctor as the owner sees them. */
export interface Doctor extends Period {
  id: string;
  name: string;
  email: string;
  /** The owner's name in the email. */
  patientName: string;
  /** Empty: `standardSubject`. */
  emailSubject: string;
  note: string;
  scope: MetricKey[];
  expiresAt: number | null;
  status: AccessStatus;
  triesLeft: number;
  /** When someone last signed in, or null. */
  lastSignIn: number | null;
  /** When the email with the link last went out, or null. */
  lastInvite: number | null;
}

/** After giving or changing access. Null: this change sends no email. False: it could not be sent. */
export interface SavedDoctor {
  id: string;
  emailed: boolean | null;
}

export interface DoctorList {
  doctors: Doctor[];
  /** False until the server has an email service: a doctor could not sign in. */
  emailReady: boolean;
}

export const LOG_EVENTS = [
  "created",
  "changed",
  "new_code",
  "wrong_code",
  "locked",
  "invited",
  "email_sent",
  "signed_in",
  "viewed",
  "signed_out",
  "revoked",
] as const;
export type LogEvent = (typeof LOG_EVENTS)[number];
export interface LogItem {
  at: number;
  event: LogEvent;
}

/** One line of the timeline. Every field a doctor can ever receive is here. */
export interface TimelineRow {
  id: string;
  metric: MetricKey;
  /** Unix ms. */
  at: number;
  /** The IANA zone it was logged in. */
  zone: string;
  /** "about" is drawn with a "~"; "day" has no time of day. */
  exact: "exact" | "about" | "day";
  title: string;
  detail: string;
  /** What to add up when a meal is shown as one entry, in the metric's own unit. Null when there is nothing to add. */
  amount: number | null;
}

export interface Timeline {
  /** Oldest first. */
  rows: TimelineRow[];
  /** Set when older rows of the period were left out: pass it back to get them. */
  before: number | null;
  /** How many records each allowed metric has in the whole period. */
  counts: Partial<MetricCounts>;
  /** When the newest change to one of the counted records reached the server. */
  dataUpTo: number | null;
}

/** The page sends its record's `sessionId` in this header with every later request. */
export const SESSION_HEADER = "x-shared-session";

/** What the doctor's page gets. */
export interface SharedRecord extends Timeline, Period {
  sessionId: string;
  scope: MetricKey[];
  sessionEndsAt: number;
}

export const SignInSchema = z.object({
  link: z.string().min(1).max(100),
  email: z.string().max(254),
  code: z.string().max(100),
});
export const TokenSchema = z.object({ token: z.string().min(1).max(100) });

export type SignInAnswer =
  | { status: "sent" }
  /** The link is unknown, revoked or past its end: the answer is the same. */
  | { status: "ended" }
  | { status: "locked" }
  | { status: "wrong"; triesLeft: number }
  /** "minute": an email went out just now. "day": no more today. "busy": too many requests. */
  | { status: "wait"; why: "minute" | "day" | "busy"; seconds: number }
  | { status: "not_sent" };

export type OpenAnswer = { status: "open" } | { status: "used" } | { status: "ended" };
/** Why a doctor's request was refused. */
export type SessionRefusal = "signed_out" | "ended";
