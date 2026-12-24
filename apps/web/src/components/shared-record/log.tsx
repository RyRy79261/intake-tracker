"use client";

import { Fragment, memo, useEffect, useRef, type CSSProperties } from "react";
import { METRICS } from "@/lib/care/metrics";
import type { Entry } from "@/components/shared-record/entries";
import { MIN, clock, dayKey, dayText, offsetMs, zoneName } from "@/components/shared-record/time";

/** "Around this time" means within half an hour. */
export const isNear = (row: Entry, found: number | null): boolean =>
  found !== null && row.exact !== "day" && Math.abs(row.at - found) <= 30 * MIN;

function distance(ms: number): string {
  const min = Math.round(ms / MIN);
  return min === 0 ? "same time" : `${Math.abs(min)} min ${min < 0 ? "before" : "after"}`;
}

/** Every entry, oldest first, under a heading per day. */
export const Log = memo(function Log({ rows, zone, found }: { rows: readonly Entry[]; zone: string; found: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (found === null || !rows.length) return;
    const nearest = rows.reduce((a, b) => (Math.abs(b.at - found) < Math.abs(a.at - found) ? b : a));
    const target = rows.find((r) => isNear(r, found)) ?? nearest;
    ref.current?.querySelector(`[data-id="${CSS.escape(target.id)}"]`)?.scrollIntoView({ block: "center" });
  }, [found, rows]);

  let day = "";
  return (
    <div ref={ref}>
      {rows.map((row) => {
        const key = dayKey(row.at, row.zone);
        const heading = key !== day;
        day = key;
        const near = isNear(row, found);
        // Logged while travelling: the clock there is not the page's clock.
        const elsewhere = offsetMs(row.at, row.zone) !== offsetMs(row.at, zone);
        return (
          <Fragment key={row.id}>
            {heading && <h3 className="sr-day">{dayText(key)}</h3>}
            <div className={near ? "sr-ev hit" : "sr-ev"} data-id={row.id} style={{ "--c": METRICS[row.metric].color } as CSSProperties}>
              {row.exact === "day" ? (
                <span className="sr-mut">No time</span>
              ) : (
                <time dateTime={new Date(row.at).toISOString()}>
                  {row.exact === "about" && "~"}
                  {clock(row.at, row.zone)}
                </time>
              )}
              <div>
                {row.lines.map((line, i) => (
                  <p key={i}>
                    <b>{line.title}</b> {line.detail && <small>{line.detail}</small>}
                  </p>
                ))}
                {row.totals && <small className="totals">{row.totals}</small>}
                {elsewhere && row.exact !== "day" && <small>{zoneName(row.zone)} time</small>}
              </div>
              <em>{near ? distance(row.at - found!) : ""}</em>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
});
