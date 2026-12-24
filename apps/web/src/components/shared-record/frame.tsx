import type { ReactNode } from "react";
import "@/components/shared-record/shared-record.css";

/** The panel every page of the shared record sits in. */
export function SharedFrame({ side, wide, children }: { side?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className="dark sr">
      <div className={wide ? "sr-frame wide" : "sr-frame"}>
        <div className="sr-bar">
          <h1>Shared health record</h1>
          {side && <div className="sr-side">{side}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function AccessEnded() {
  return (
    <SharedFrame>
      <div className="sr-in">
        <h2>This access has ended</h2>
        <p>Ask the patient if you still need to see the record.</p>
      </div>
    </SharedFrame>
  );
}
