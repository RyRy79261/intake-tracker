/**
 * The two emails of doctor access: the one that gives them the link, and the
 * one-time link of each sign-in. A plain fetch to Resend, as in Camp 404:
 * no SDK, one recipient, an idempotency key and a time limit.
 *
 * Resend keeps a copy of every message, so the app itself says nothing about
 * anyone's health. The owner may give their name, a subject and a note in
 * their own words; the form tells them all three go out by email.
 */
import "server-only";
import { appendFile } from "node:fs/promises";
import { SESSION_HOURS, showCode, standardSubject } from "@/lib/care/contract";
import { renderEmail, type EmailWords } from "@/lib/server/care/email-layout";

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

/**
 * End-to-end tests only: the file emails are written to in place of sending.
 * Never on a deployment, where it would be a list of working links.
 */
const captureFile = (): string | null => (process.env.VERCEL ? null : (process.env.CARE_MAIL_CAPTURE_FILE ?? null) || null);

export const isEmailReady = (): boolean =>
  captureFile() !== null || Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);

const NO_ACCOUNT = "It opens in your browser. You need no account, and nothing is stored on your computer.";
const EKG = {
  title: "Do you have a Holter or EKG recording?",
  text:
    "Open the record on a computer and choose Open EKG file. The recording is drawn above the entries on the same time line, " +
    "so you can see what was logged at any moment of the trace. The file is read in your browser and is never uploaded.",
};
const about = (who: string) => ({
  title: "What is Intake Tracker?",
  text:
    `The personal app ${who} uses to track their food, liquids, medication, measurements and medical notes. ` +
    "What you see are their own entries, not clinical findings, and only the part they chose to share with you.",
});

interface Email {
  subject: string;
  text: string;
  html: string;
}
const compose = (subject: string, words: Omit<EmailWords, "otherwise">): Email => ({
  subject,
  text: [
    `${words.title}.`,
    words.intro,
    ...(words.note ? [`${words.note.label}:\n${words.note.text}`] : []),
    ...(words.code ? [`Your code: ${words.code}`] : []),
    `${words.button.text}:\n${words.button.url}`,
    words.facts.map(([name, value]) => `${name}: ${value}`).join("\n"),
    ...words.sections.map((s) => `${s.title}\n${s.text}`),
    `Intake Tracker\n${words.footer}`,
  ].join("\n\n"),
  html: renderEmail({ ...words, otherwise: "If the button does not work, open this address:" }),
});
const patient = (name: string) => (name ? [["Patient", name] as const] : []);

export interface InviteEmail {
  to: string;
  /** The link to keep: it asks for the email address and the code. */
  url: string;
  /** The code, when the owner wants it in this email, or "". */
  code: string;
  /** Until when it works, written out, or "". */
  ends: string;
  /** The owner's name and their own words, or "". */
  patientName: string;
  emailSubject: string;
  note: string;
}

/** Sent when access is given: who shares, why, and how to get in. */
export function buildInviteEmail({ url, code, ends, patientName, emailSubject, note }: Omit<InviteEmail, "to">): Email {
  const who = patientName || "the person sharing this record";
  return compose(emailSubject || standardSubject(patientName), {
    preview: "Who is sharing it, why, and how to open it.",
    title: patientName ? `${patientName} is sharing their health record with you` : "Someone is sharing their health record with you",
    intro: NO_ACCOUNT,
    note: note ? { label: `A note from ${who}`, text: note } : undefined,
    code: code ? showCode(code) : undefined,
    button: { text: "Go to the record", url },
    facts: [
      ...patient(patientName),
      ...(code ? [] : [["Your code", `You get it from ${who} separately, by phone or in person. It is not in this email.`] as const]),
      ["Signing in", `Enter this email address and the code. You then get a second email that opens the record for ${SESSION_HOURS} hours, as often as you need.`],
      ...(ends ? [["Works until", ends] as const] : []),
    ],
    sections: [EKG, about(who)],
    footer: `You get this email because ${who} entered this address to share their record. If you do not know them, ignore it. Replies are not read.`,
  });
}

export interface SignInEmail {
  to: string;
  url: string;
  patientName: string;
}

/** Sent each time the doctor signs in: only the one-time link. */
export const buildSignInEmail = ({ url, patientName }: Omit<SignInEmail, "to">): Email =>
  compose(patientName ? `Open the health record of ${patientName}` : "Open the shared health record", {
    preview: "Your link works once, within 10 minutes.",
    title: patientName ? `The health record of ${patientName} is ready` : "The record you asked for is ready",
    intro: NO_ACCOUNT,
    button: { text: "Open the record", url },
    facts: [
      ...patient(patientName),
      ["The link", "Works once, within 10 minutes. If it has run out, ask for a new one with the same email and code."],
      ["Reading time", `${SESSION_HOURS} hours from when you open it.`],
      ["Not you?", "If you did not ask for this, ignore this email."],
    ],
    sections: [],
    footer: "You get this email because someone entered this address and a valid code on a shared record. Replies are not read.",
  });

/** "Not now" rather than "never": a rate limit, the same key in flight, or Resend's own failure. */
const isRetryable = (status: number, body: string): boolean =>
  status === 429 || status >= 500 || (status === 409 && body.includes("concurrent_idempotent_requests"));

export const sendInviteEmail = ({ to, ...words }: InviteEmail, idempotencyKey: string): Promise<boolean> =>
  send(to, words.url, buildInviteEmail(words), `share-invite/${idempotencyKey}`);

export const sendSignInEmail = ({ to, ...words }: SignInEmail, idempotencyKey: string): Promise<boolean> =>
  send(to, words.url, buildSignInEmail(words), `share-link/${idempotencyKey}`);

/** Returns whether it was accepted; never throws, and never logs the link or the address. */
async function send(to: string, url: string, email: Email, idempotencyKey: string): Promise<boolean> {
  const file = captureFile();
  if (file) {
    await appendFile(file, `${JSON.stringify({ to, subject: email.subject, url, text: email.text, html: email.html })}\n`, "utf8");
    return true;
  }
  const { RESEND_API_KEY: key, RESEND_FROM_EMAIL: from } = process.env;
  if (!key || !from) {
    console.error("[care/email] RESEND_API_KEY or RESEND_FROM_EMAIL is not set");
    return false;
  }
  for (let attempt = 1; ; attempt++) {
    let problem: string;
    let retry: boolean;
    try {
      const res = await fetch(RESEND_URL, {
        method: "POST",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          // However often it is retried, it arrives once.
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from, to: [to], ...email }),
      });
      if (res.ok) return true;
      const body = await res.text().catch(() => "");
      retry = isRetryable(res.status, body);
      // Resend's message can repeat the address, so only its error name is kept.
      problem = `${res.status} ${/"name"\s*:\s*"([a-z_]+)"/.exec(body)?.[1] ?? ""}`.trim();
    } catch (error) {
      retry = true;
      problem = error instanceof DOMException && error.name === "TimeoutError" ? "no answer in time" : "unreachable";
    }
    if (!retry || attempt === 2) {
      console.error(`[care/email] Resend: ${problem}`);
      return false;
    }
  }
}
