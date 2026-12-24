"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type FormEvent } from "react";
import type { Timeline } from "@/lib/care/contract";
import type { MetricKey } from "@/lib/care/metrics";
import { getDeviceTimezone, zonedWallClockToInstant } from "@/lib/timezone";
import { Ekg } from "@/components/shared-record/ekg";
import { EkgBar } from "@/components/shared-record/ekg-bar";
import { entriesOf, laneRows } from "@/components/shared-record/entries";
import { Lanes, clampSpan, meetsReach, reachOf, type Span } from "@/components/shared-record/lanes";
import { Log, isNear } from "@/components/shared-record/log";
import { MetricFilter } from "@/components/shared-record/metric-filter";
import { MIN, clock, dayKey, mainZone, momentText, plural, zoneName } from "@/components/shared-record/time";
import "@/components/shared-record/shared-record.css";

/** Lanes need a name column and room for a day. */
const WIDE = 700;

interface Props {
  scope: readonly MetricKey[];
  /** The period in words. */
  period: string;
  timeline: Timeline;
  /** Gets the entries before the oldest one here. */
  onEarlier: () => Promise<void>;
}

/**
 * What a doctor reads: a log by day, and on a wide screen the same entries on
 * lanes with an EKG file behind them. Used by the doctor's page and by
 * "Preview as doctor".
 */
export function SharedRecordView({ scope, period, timeline, onEarlier }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zone] = useState(() => mainZone(timeline.rows, getDeviceTimezone()));
  const [ekg] = useState(() => new Ekg(zone));
  const ekgState = useSyncExternalStore(ekg.subscribe, ekg.get, ekg.get);
  const open = ekgState.status === "open" ? ekgState : null;

  const [view, setView] = useState<"Log" | "Lanes">("Log");
  const [picked, setPicked] = useState<readonly MetricKey[] | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [found, setFound] = useState<number | null>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [earlier, setEarlier] = useState<"" | "busy" | "failed">("");

  const shown = useMemo(() => (picked ? scope.filter((k) => picked.includes(k)) : scope), [picked, scope]);
  const rows = useMemo(() => timeline.rows.filter((r) => shown.includes(r.metric)), [timeline.rows, shown]);
  const entries = useMemo(() => entriesOf(rows), [rows]);
  const marks = useMemo(() => laneRows(rows), [rows]);
  const total = scope.reduce((n, k) => n + (timeline.counts[k] ?? 0), 0);
  const wide = width >= WIDE;
  const lanes = view === "Lanes" && wide;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Leaving the page lets go of the file.
  useEffect(() => () => ekg.close(), [ekg]);

  /** Show the whole recording, when it overlaps the log. */
  const frame = useCallback(() => {
    const now = ekg.get();
    if (now.status !== "open") return;
    const reach = reachOf(rows, now);
    setSpan(meetsReach(now, reach) ? clampSpan([now.from - MIN, now.to + MIN], reach) : null);
  }, [ekg, rows]);
  const openFiles = (files: readonly File[]) => {
    setView("Lanes");
    void ekg.open(files).then(frame);
  };

  const applyFilter = (keys: MetricKey[]) => {
    setPicked(keys.length === scope.length ? null : keys);
    setPinned(null);
    setSpan(null);
    setFiltering(false);
  };
  const jump = (t: number | null) => {
    setFound(t);
    if (t !== null) setSpan([t - 30 * MIN, t + 30 * MIN]);
  };
  const loadEarlier = async () => {
    setEarlier("busy");
    try {
      await onEarlier();
      setEarlier("");
    } catch {
      setEarlier("failed");
    }
  };

  const drop = {
    onDragOver: (e: DragEvent) => {
      if (![...e.dataTransfer.types].includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = wide ? "copy" : "none";
    },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      if (wide) openFiles([...e.dataTransfer.files]);
    },
  };
  const find = total > 0 && (
    <Find rows={timeline.rows} zone={zone} found={found} slim={lanes} near={found === null ? 0 : entries.filter((e) => isNear(e, found)).length} onJump={jump} />
  );

  return (
    <div ref={root} {...drop}>
      <div className="sr-tools">
        {wide ? (
          <div className="sr-chips" role="group" aria-label="View">
            {(["Log", "Lanes"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                {v}
              </button>
            ))}
          </div>
        ) : (
          width > 0 && <span className="sr-mut">Lanes and the EKG need a wider screen.</span>
        )}
        {wide && (
          <EkgBar
            ekg={ekg}
            state={ekgState}
            meets={open !== null && meetsReach(open, reachOf(rows, open))}
            onOpen={openFiles}
            onAnswer={(answers) => void ekg.answer(answers).then(frame)}
            onStart={(at) => {
              ekg.startAt(at);
              frame();
            }}
            onFileTime={() => {
              ekg.useFileTime();
              frame();
            }}
            onRemove={() => {
              ekg.close();
              setSpan(null);
            }}
          />
        )}
        <button type="button" className="filter" onClick={() => setFiltering(true)}>
          Filter{shown.length < scope.length && `: ${shown.length} of ${scope.length}`}
        </button>
      </div>
      {!lanes && find}
      {timeline.before !== null && (
        <div className="sr-in sr-row items-center">
          <span className="sr-mut">
            Showing the newest {timeline.rows.length.toLocaleString("en-GB")} of {plural(total, "record")}.
          </span>
          <button type="button" disabled={earlier === "busy"} onClick={() => void loadEarlier()}>
            {earlier === "busy" ? "Loading" : "Show earlier"}
          </button>
          {earlier === "failed" && (
            <span className="sr-err" role="alert">
              That did not load. Try again.
            </span>
          )}
        </div>
      )}
      {lanes && (rows.length > 0 || open) ? (
        <Lanes rows={marks} zone={zone} ekg={ekg} open={open} found={found} span={span} onSpan={setSpan} pinned={pinned} onPin={setPinned}>
          {find}
        </Lanes>
      ) : rows.length > 0 ? (
        <Log rows={entries} zone={zone} found={found} />
      ) : (
        <p className="sr-in">{shown.some((k) => timeline.counts[k])
            ? "Only earlier records match your filter. Load them with Show earlier."
            : total > 0
              ? "No records for the metrics in your filter."
              : "No records in this period."}</p>
      )}
      <p className="sr-in sr-mut">
        Logged by the patient, not clinical findings. ~ means an approximate time. Times are {zoneName(zone)}.
        {scope.includes("meds") && " Medications lists doses logged as taken or skipped, not doses still open."}
        {timeline.dataUpTo !== null && ` Last change received ${momentText(timeline.dataUpTo, zone)}.`}
      </p>
      {filtering && (
        <MetricFilter
          dark
          keys={scope}
          value={shown}
          counts={timeline.counts}
          period={period}
          lead="Pick the metrics to show in the log."
          onApply={applyFilter}
          onClose={() => setFiltering(false)}
        />
      )}
    </div>
  );
}

interface FindProps {
  rows: Timeline["rows"];
  zone: string;
  found: number | null;
  near: number;
  slim: boolean;
  onJump: (t: number | null) => void;
}

/** Go to a day and time. */
function Find({ rows, zone, found, near, slim, onJump }: FindProps) {
  const first = rows[0];
  const last = rows.at(-1);
  const days = { min: first && dayKey(first.at, zone), max: last && dayKey(last.at, zone) };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const t = zonedWallClockToInstant(String(form.get("day")), String(form.get("time")), zone);
    if (t !== null) onJump(t);
  };
  return (
    <form className={slim ? "sr-find slim" : "sr-find"} onSubmit={submit}>
      <label>
        Day
        <input name="day" type="date" required {...days} defaultValue={found === null ? days.max : dayKey(found, zone)} />
      </label>
      <label>
        Time
        <input name="time" type="time" required defaultValue={found === null ? "12:00" : clock(found, zone)} />
      </label>
      <button>Jump to time</button>
      {found !== null &&
        (slim ? (
          <button type="button" onClick={() => onJump(null)}>
            Clear
          </button>
        ) : (
          <p role="status">
            {near} {near === 1 ? "entry" : "entries"} within 30 min of <b className="font-mono">{clock(found, zone)}</b>.{" "}
            <button type="button" className="plain" onClick={() => onJump(null)}>
              Clear
            </button>
          </p>
        ))}
    </form>
  );
}
