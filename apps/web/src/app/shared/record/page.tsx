"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessEnded, SharedFrame } from "@/components/shared-record/frame";
import { SharedRecordView } from "@/components/shared-record/shared-record-view";
import { mainZone } from "@/components/shared-record/time";
import type { SessionRefusal, SharedRecord, Timeline } from "@/lib/care/contract";
import { periodText, withEarlier } from "@/lib/care/period";
import { FAILED, callShared, type Answered } from "@/lib/care/shared-api";
import { getDeviceTimezone } from "@/lib/timezone";

const CHECK_EVERY_MS = 60_000;

type State = { is: "loading" } | { is: "failed" } | { is: SessionRefusal } | { is: "open"; record: SharedRecord; loadedAt: number };

const refusal = (got: Answered<unknown>): SessionRefusal | null => (got.ok ? null : (got.body.refused ?? null));

/**
 * `/shared/record`: the log and the lanes. Access is checked again every
 * minute and whenever the page comes back into view; the moment it is
 * refused, the record is dropped from the page.
 */
export default function SharedRecordPage() {
  const [state, setState] = useState<State>({ is: "loading" });
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const got = await callShared<SharedRecord>("record");
    setNow(Date.now());
    if (got.ok) return setState({ is: "open", record: got.data, loadedAt: Date.now() });
    setState({ is: refusal(got) ?? "failed" });
  }, []);
  useEffect(() => void load(), [load]);

  const open = state.is === "open";
  const endsAt = open ? state.record.sessionEndsAt : 0;
  const session = open ? state.record.sessionId : undefined;
  useEffect(() => {
    if (!open) return;
    let asked = Date.now();
    const check = async () => {
      asked = Date.now();
      const got = await callShared<{ sessionEndsAt: number }>("session", undefined, session);
      const refused = refusal(got);
      if (refused) return setState({ is: refused });
      if (got.ok) setState((was) => (was.is === "open" ? { ...was, record: { ...was.record, sessionEndsAt: got.data.sessionEndsAt } } : was));
    };
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) setState({ is: "signed_out" });
      else if (t - asked >= CHECK_EVERY_MS) void check();
    }, 5000);
    const onShow = () => {
      if (document.visibilityState === "visible") void check();
    };
    // "pageshow" also fires when Back brings the page out of the browser's memory.
    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(tick);
      window.removeEventListener("pageshow", onShow);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [open, endsAt, session]);

  const earlier = async () => {
    if (state.is !== "open") return;
    const got = await callShared<Timeline>(`record?before=${state.record.before}`, undefined, session);
    const refused = refusal(got);
    if (refused) return setState({ is: refused });
    if (!got.ok) throw new Error(FAILED);
    setState((was) => (was.is === "open" ? { ...was, record: withEarlier(was.record, got.data) } : was));
  };
  const signOut = async () => {
    const got = await callShared("sign-out", {}, session);
    if (got.ok) setState({ is: "signed_out" });
    else window.alert("Could not sign out. Check your connection and try again.");
  };

  if (state.is === "ended") return <AccessEnded />;
  if (state.is === "loading")
    return (
      <SharedFrame>
        <p className="sr-in" role="status">
          Loading the record
        </p>
      </SharedFrame>
    );
  if (state.is === "failed")
    return (
      <SharedFrame>
        <div className="sr-in">
          <h2>The record did not load</h2>
          <p>{FAILED}</p>
          <button
            type="button"
            className="go"
            onClick={() => {
              setState({ is: "loading" });
              void load();
            }}
          >
            Try again
          </button>
        </div>
      </SharedFrame>
    );
  if (state.is !== "open")
    return (
      <SharedFrame>
        <div className="sr-in">
          <h2>You are signed out</h2>
          <p>
            To read the record again, open the link the patient gave you and ask for a new email. One browser holds one record: opening
            another closes the first.
          </p>
        </div>
      </SharedFrame>
    );

  const { record } = state;
  const zone = mainZone(record.rows, getDeviceTimezone());
  const period = periodText(record, zone);
  const minutes = Math.max(1, Math.ceil((record.sessionEndsAt - now) / 60_000));
  return (
    <SharedFrame
      wide
      side={
        <>
          {period}. Session ends in {minutes >= 60 && `${Math.floor(minutes / 60)} h `}
          {minutes % 60} min
          <button type="button" className="print:hidden" onClick={() => void signOut()}>
            Sign out
          </button>
        </>
      }
    >
      <SharedRecordView key={state.loadedAt} scope={record.scope} period={period} timeline={record} onEarlier={earlier} />
    </SharedFrame>
  );
}
