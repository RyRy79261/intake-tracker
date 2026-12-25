"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { CodeInput } from "@/components/care/code-input";
import { AccessEnded, SharedFrame } from "@/components/shared-record/frame";
import { SESSION_HOURS, type SignInAnswer } from "@/lib/care/contract";
import { FAILED, callShared, secretInAddress } from "@/lib/care/shared-api";

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

function waitText(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  return seconds < 5400 ? `${Math.ceil(seconds / 60)} minutes` : `${Math.ceil(seconds / 3600)} hours`;
}

function explain(answer: SignInAnswer): string {
  switch (answer.status) {
    case "wrong":
      return `That email and code don't match. ${answer.triesLeft} ${answer.triesLeft === 1 ? "try" : "tries"} left.`;
    case "locked":
      return "Locked after too many tries. Ask the patient for a new code.";
    case "wait":
      if (answer.why === "minute") return `An email is already on its way. You can ask for another in ${waitText(answer.seconds)}.`;
      if (answer.why === "day") return `No more emails today. You can ask for another in ${waitText(answer.seconds)}.`;
      return `Too many tries. Wait ${waitText(answer.seconds)}.`;
    case "not_sent":
      return "The email could not be sent. Try again in a few minutes.";
    default:
      return FAILED;
  }
}

/** `/shared#<link>`: the email address and the code, for a one-time link by email. */
export default function SharedSignInPage() {
  // Null while the server renders: it never sees the part after the "#".
  const link = useSyncExternalStore(onHash, secretInAddress, () => null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [answer, setAnswer] = useState<SignInAnswer | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem("");
    const got = await callShared<SignInAnswer>("sign-in", { link, email, code });
    setBusy(false);
    const data = got.ok ? got.data : got.body.status ? (got.body as SignInAnswer) : null;
    setAnswer(data);
    // Full boxes would take only the last digit of the next try.
    if (data?.status === "wrong" || data?.status === "locked") setCode("");
    if (!data) setProblem((!got.ok && got.status === 429 && got.body.error) || FAILED);
    else if (data.status !== "sent" && data.status !== "ended") setProblem(explain(data));
  };

  if (answer?.status === "ended") return <AccessEnded />;
  if (link === null) return <SharedFrame>{null}</SharedFrame>;
  if (!link)
    return (
      <SharedFrame>
        <div className="sr-in">
          <h2>This link is not complete</h2>
          <p>Open the link from the email again. If you copied it, check that nothing was cut off at the end.</p>
        </div>
      </SharedFrame>
    );
  if (answer?.status === "sent")
    return (
      <SharedFrame>
        <div className="sr-in">
          <h2>Check your email</h2>
          <p>
            We sent a link to <b className="font-semibold">{email.trim()}</b>. It works once and stops working in 10 minutes. The record then
            stays open for {SESSION_HOURS} hours.
          </p>
          <p className="sr-mut">Nothing there after a minute? Look in the spam folder, then ask for a new one.</p>
          <button type="button" onClick={() => setAnswer(null)}>
            Ask for a new email
          </button>
        </div>
      </SharedFrame>
    );

  return (
    <SharedFrame>
      <div className="sr-in">
        <h2>A patient shared their record with you</h2>
        <p>Enter your email and the code the patient gave you. We email you a link that opens it. No account needed.</p>
        <form onSubmit={(e) => void submit(e)}>
          <label className="sr-field">
            Your email
            <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div className="mb-3">
            <label htmlFor="shared-code" className="mb-1 block text-sm text-muted-foreground">
              Code
            </label>
            <CodeInput id="shared-code" required value={code} onChange={setCode} />
          </div>
          <p className="sr-err mb-3" role="alert">
            {problem}
          </p>
          <button className="go" disabled={busy}>
            {busy ? "Sending" : "Email me the link"}
          </button>
        </form>
      </div>
    </SharedFrame>
  );
}
