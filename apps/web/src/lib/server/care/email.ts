/**
 * The one email doctor access sends. A plain fetch to Resend, as in Camp 404:
 * no SDK, one recipient, an idempotency key and a time limit.
 *
 * Resend keeps a copy of every message, so the app itself says nothing about
 * anyone's health. The owner may give their name, a subject and a note in
 * their own words; the form tells them all three go out by email.
 */
import "server-only";
import { appendFile } from "node:fs/promises";
import { SESSION_HOURS, standardSubject } from "@/lib/care/contract";
import { renderEmail } from "@/lib/server/care/email-layout";

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

/**
 * End-to-end tests only: the file emails are written to in place of sending.
 * Never on a deployment, where it would be a list of working links.
 */
const captureFile = (): string | null => (process.env.VERCEL ? null : (process.env.CARE_MAIL_CAPTURE_FILE ?? null) || null);

export const isEmailReady = (): boolean =>
  captureFile() !== null || Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);

const INTRO = "It opens in your browser. You need no account, and nothing is stored on your computer.";
const FACTS = [
  ["The link", "Works once, within 10 minutes. If it has run out, ask for a new one with the same email and code."],
  ["Reading time", `${SESSION_HOURS} hours from when you open it.`],
  ["Not you?", "If you did not ask for this, ignore this email."],
] as const;
const EKG = {
  title: "Do you have a Holter or EKG recording?",
  text:
    "Open the record on a computer and choose Open EKG file. The recording is drawn behind the entries on the same time line, " +
    "so you can see what was logged at any moment of the trace. The file is read in your browser and is never uploaded.",
};
const about = (who: string) => ({
  title: "What is Intake Tracker?",
  text:
    `The personal app ${who} uses to track their food, liquids, medication, measurements and medical notes. ` +
    "What you see are their own entries, not clinical findings, and only the part they chose to share with you.",
});
const FOOTER = "You get this email because someone entered this address and a valid code on a shared record. Replies are not read.";

export interface SignInEmail {
  to: string;
  url: string;
  /** The owner's name and their own words, or "". */
  patientName: string;
  emailSubject: string;
  note: string;
}

export function buildSignInEmail({ url, patientName, emailSubject, note }: Omit<SignInEmail, "to">): { subject: string; text: string; html: string } {
  const who = patientName || "the person sharing this record";
  const title = patientName ? `The health record of ${patientName} is ready` : "The record you asked for is ready";
  const noteLabel = `A note from ${who}`;
  const facts = [...(patientName ? [["Patient", patientName] as const] : []), ...FACTS];
  const sections = [EKG, about(who)];
  return {
    subject: emailSubject || standardSubject(patientName),
    text: [
      `${title}.`,
      INTRO,
      ...(note ? [`${noteLabel}:\n${note}`] : []),
      `Open the record:\n${url}`,
      facts.map(([name, value]) => `${name}: ${value}`).join("\n"),
      ...sections.map((s) => `${s.title}\n${s.text}`),
      `Intake Tracker\n${FOOTER}`,
    ].join("\n\n"),
    html: renderEmail({
      preview: "Your link works once, within 10 minutes.",
      title,
      intro: INTRO,
      note: note ? { label: noteLabel, text: note } : undefined,
      button: { text: "Open the record", url },
      facts,
      otherwise: "If the button does not work, open this address:",
      sections,
      footer: FOOTER,
    }),
  };
}

/** "Not now" rather than "never": a rate limit, the same key in flight, or Resend's own failure. */
const isRetryable = (status: number, body: string): boolean =>
  status === 429 || status >= 500 || (status === 409 && body.includes("concurrent_idempotent_requests"));

/** Send the link. Returns whether it was accepted; never throws, and never logs the link or the address. */
export async function sendSignInEmail({ to, ...words }: SignInEmail, idempotencyKey: string): Promise<boolean> {
  const email = buildSignInEmail(words);
  const { url } = words;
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
          // One link is one email, however often it is retried.
          "Idempotency-Key": `share-link/${idempotencyKey}`,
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
