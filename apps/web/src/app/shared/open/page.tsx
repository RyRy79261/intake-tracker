"use client";

import { useState } from "react";
import { AccessEnded, SharedFrame } from "@/components/shared-record/frame";
import { SESSION_HOURS, type OpenAnswer } from "@/lib/care/contract";
import { FAILED, callShared, secretInAddress } from "@/lib/care/shared-api";

/**
 * `/shared/open#<token>`, from the email. The link is only used up by the
 * button: mail programs open links by themselves to check them.
 */
export default function SharedOpenPage() {
  const [state, setState] = useState<"" | "busy" | "used" | "ended">("");
  const [problem, setProblem] = useState("");

  const open = async () => {
    setState("busy");
    setProblem("");
    const token = secretInAddress();
    if (!token) return setState("used");
    const got = await callShared<OpenAnswer>("open", { token });
    // Replaces this page, so Back does not return to a used link.
    if (got.ok) return window.location.replace("/shared/record");
    if (got.body.status === "ended" || got.body.status === "used") return setState(got.body.status);
    setState("");
    setProblem((got.status === 429 && got.body.error) || FAILED);
  };

  if (state === "ended") return <AccessEnded />;
  return (
    <SharedFrame>
      <div className="sr-in">
        {state === "used" ? (
          <>
            <h2>This link no longer works</h2>
            <p>Each emailed link works once, for 10 minutes. Open the link the patient gave you and ask for a new email.</p>
          </>
        ) : (
          <>
            <h2>The record is ready</h2>
            <p>You can read it for {SESSION_HOURS} hours. Nothing is stored on this computer.</p>
            <p className="sr-err" role="alert">
              {problem}
            </p>
            <button type="button" className="go" disabled={state === "busy"} onClick={() => void open()}>
              {state === "busy" ? "Opening" : "Open the record"}
            </button>
          </>
        )}
      </div>
    </SharedFrame>
  );
}
