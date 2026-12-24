/**
 * The one email doctor access sends. A plain fetch to Resend, as in Camp 404:
 * no SDK, one recipient, an idempotency key and a time limit.
 *
 * Resend keeps a copy of every message, so it says nothing about anyone's
 * health and does not name the person sharing.
 */
import "server-only";
import { appendFile } from "node:fs/promises";
import { SESSION_HOURS } from "@/lib/care/contract";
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

const READ = `You can then read it for ${SESSION_HOURS} hours`;
const INTRO = `Open it with the button below. ${READ}.`;
const LIMITS =
  "The link works once and stops working in 10 minutes. If it has run out, ask for a new one with the same email and code.";
const NOT_YOU = "If you did not ask for this, ignore this email.";
const FOOTER = "You get this email because someone entered this address and a valid code on a shared record.";

export function buildSignInEmail(url: string): { subject: string; text: string; html: string } {
  const title = "The record you asked for is ready";
  return {
    subject: "Your link to the shared record",
    text: [title + ".", `Open it here. ${READ}:\n${url}`, LIMITS, NOT_YOU, `Intake Tracker\n${FOOTER}`].join(
      "\n\n",
    ),
    html: renderEmail({
      title,
      paragraphs: [INTRO],
      button: { text: "Open the record", url },
      afterButton: [LIMITS, NOT_YOU],
      footer: FOOTER,
    }),
  };
}

/** "Not now" rather than "never": a rate limit, the same key in flight, or Resend's own failure. */
const isRetryable = (status: number, body: string): boolean =>
  status === 429 || status >= 500 || (status === 409 && body.includes("concurrent_idempotent_requests"));

/** Send the link. Returns whether it was accepted; never throws, and never logs the link or the address. */
export async function sendSignInEmail(to: string, url: string, idempotencyKey: string): Promise<boolean> {
  const email = buildSignInEmail(url);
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
