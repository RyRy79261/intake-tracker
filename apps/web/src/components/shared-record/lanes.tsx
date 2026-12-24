"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { TimelineRow } from "@/lib/care/contract";
import { METRICS, METRIC_KEYS, type MetricKey } from "@/lib/care/metrics";
import { VIEWS, heartRateAt, leadsOn, type Ekg, type OpenEkg, type Series, type View } from "@/components/shared-record/ekg";
import { CLOSE_UP_SEC, drawTrace, hasSamples, leadIndex, paperOf, rateRange, rateScale, rateY, type TraceColors } from "@/components/shared-record/trace";
import { DAY, HOUR, MIN, SEC, axisTicks, clock, dayKey, dayText, lengthText, momentText, offsetMs, zoneName } from "@/components/shared-record/time";

/** What is on screen: from, to (Unix ms). Null is everything. */
export type Span = readonly [from: number, to: number];

const ZOOM = [
  ["All", 0],
  ["6 h", 6 * HOUR],
  ["1 h", HOUR],
  ["10 min", 10 * MIN],
  ["1 min", MIN],
  ["10 s", 10 * SEC],
] as const;
const CLOSEST = 4 * SEC;
/** The height of the EKG chart, as in shared-record.css. */
const CHART = 260;
/** With more button presses than this on screen, their lines would hide everything else. */
const MOST_LINES = 12;
const MARK_LANE = "marks";
const MARK_COLOR = "hsl(var(--water))";

/** Everything there is to see: the entries, and the EKG when it is from the same days. */
export function reachOf(rows: readonly TimelineRow[], ekg: OpenEkg | null): Span {
  let from = rows[0]?.at ?? Infinity;
  let to = rows.at(-1)?.at ?? -Infinity;
  if (ekg?.clock) {
    if (!rows.length) [from, to] = [ekg.from, ekg.to];
    else if (ekg.to > from - DAY && ekg.from < to + DAY) [from, to] = [Math.min(from, ekg.from), Math.max(to, ekg.to)];
  }
  if (!Number.isFinite(from)) [from, to] = [Date.now() - DAY, Date.now()];
  const margin = Math.max(5 * MIN, (to - from) * 0.015);
  return [from - margin, to + margin];
}

export const meetsReach = (ekg: OpenEkg, [from, to]: Span): boolean => ekg.clock !== null && ekg.from < to && ekg.to > from;

/** The window kept inside what there is. */
export function clampSpan(span: Span | null, [from, to]: Span): Span {
  if (!span) return [from, to];
  const width = Math.min(span[1] - span[0], to - from);
  const start = Math.min(Math.max(span[0], from), to - width);
  return [start, start + width];
}

/** One mark on a lane: an entry of the log, or a mark from the EKG file. */
interface Item {
  id: string;
  lane: MetricKey | typeof MARK_LANE;
  at: number;
  until: number | null;
  row: TimelineRow | null;
}

const laneName = (lane: Item["lane"]) => (lane === MARK_LANE ? "EKG marks" : METRICS[lane].label);
const laneColor = (lane: Item["lane"]) => (lane === MARK_LANE ? MARK_COLOR : METRICS[lane].color);

interface Props {
  rows: readonly TimelineRow[];
  zone: string;
  ekg: Ekg;
  open: OpenEkg | null;
  /** The time jumped to. */
  found: number | null;
  span: Span | null;
  onSpan: (span: Span | null) => void;
  pinned: string | null;
  onPin: (id: string | null) => void;
  children: ReactNode;
}

export function Lanes({ rows, zone, ekg, open, found, span, onSpan, pinned, onPin, children }: Props) {
  const plot = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; span: Span; id: number; moved: boolean } | null>(null);
  const wide = useRef<number | null>(null);
  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [look, setLook] = useState<"" | "drag" | "over-dot">("");

  const reach = useMemo(() => reachOf(rows, open), [rows, open]);
  const [from, to] = useMemo(() => clampSpan(span, reach), [span, reach]);
  const marks = open?.clock ? open.marks : NO_MARKS;
  const scale = useMemo(() => (open?.clock ? rateScale(open) : []), [open]);
  const lanes = useMemo(() => {
    const byLane = new Map<Item["lane"], Item[]>();
    if (marks.length) byLane.set(MARK_LANE, marks.map((m) => ({ id: m.id, lane: MARK_LANE, at: m.at, until: m.until, row: null })));
    for (const key of METRIC_KEYS) {
      const items = rows.filter((r) => r.metric === key).map((row) => ({ id: row.id, lane: key, at: row.at, until: null, row }));
      if (items.length) byLane.set(key, items);
    }
    return byLane;
  }, [rows, marks]);
  const items = useMemo(() => new Map([...lanes.values()].flat().map((item) => [item.id, item])), [lanes]);

  const show = useCallback(
    (a: number, z: number) => onSpan(z - a >= reach[1] - reach[0] - 1 ? null : clampSpan([a, z], reach)),
    [onSpan, reach],
  );
  /** Zoom to a length, around the kept-open card, the time jumped to or the middle. */
  const zoomTo = (length: number, around?: number) => {
    if (!length) return onSpan(null);
    const inside = (t: number | null | undefined): t is number => t != null && t >= from && t <= to;
    const pin = pinned === null ? undefined : items.get(pinned)?.at;
    const middle = around ?? (inside(pin) ? pin : inside(found) ? found : (from + to) / 2);
    show(middle - length / 2, middle + length / 2);
  };

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => clearTimeout(leave.current), []);

  // The marks are placed by hand: there can be thousands, and they move with every step of a drag.
  useLayoutEffect(() => {
    const box = plot.current;
    if (!box || !size.w) return;
    const x = (t: number) => ((t - from) / (to - from)) * size.w;
    for (const el of box.querySelectorAll<HTMLElement>(".sr-dot")) {
      const at = x(Number(el.dataset.t));
      const off = at < -2 || at > size.w + 2;
      el.style.left = `${off ? 0 : at}px`;
      el.style.visibility = off ? "hidden" : "";
    }
    // An entry is written beside its mark when there is room before the next one.
    for (const lane of box.querySelectorAll(".sr-lane")) {
      const tags = [...lane.querySelectorAll<HTMLElement>(".sr-tag")];
      let end = size.w;
      for (let i = tags.length - 1; i >= 0; i--) {
        const el = tags[i]!;
        const at = x(Number(el.dataset.t));
        const inside = at >= -2 && at <= size.w;
        const after = end - at - 10;
        // The last mark at the right edge is written on its left.
        const before = inside && end === size.w && after < 64 ? at - 10 - (i ? Math.max(0, x(Number(tags[i - 1]!.dataset.t)) + 8) : 0) : 0;
        const room = before >= 64 ? before : after;
        const shown = inside && room >= 64;
        el.style.left = shown && room === after ? `${at + 10}px` : "auto";
        el.style.right = shown && room === before ? `${size.w - at + 10}px` : "auto";
        el.style.maxWidth = `${shown ? room : 0}px`;
        el.style.visibility = shown ? "" : "hidden";
        // What the one before may use: up to this mark, or up to its words when they are on its left.
        if (at <= size.w) end = at - 8 - (shown && room === before ? el.offsetWidth + 2 : 0);
      }
    }
    for (const el of box.querySelectorAll<HTMLElement>(".sr-long")) {
      const a = Math.max(0, x(Number(el.dataset.t)));
      const z = Math.min(size.w, x(Number(el.dataset.z)));
      el.style.left = `${a}px`;
      el.style.width = `${Math.max(0, z - a)}px`;
    }
  }, [lanes, from, to, size]);

  useLayoutEffect(() => {
    for (const el of plot.current?.querySelectorAll<HTMLElement>(".sr-dot") ?? [])
      el.setAttribute("aria-pressed", String(el.dataset.id === pinned));
  }, [lanes, pinned]);

  useLayoutEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || !size.w || !size.h) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.round(size.w * ratio);
    el.height = Math.round(size.h * ratio);
    g.scale(ratio, ratio);
    if (open) drawTrace(g, size.w, size.h, open, from, to, colorsOf(el));
  }, [open, from, to, size]);

  // Close up, the samples themselves are read from the file.
  useEffect(() => {
    if (!open?.clock) return;
    const a = open.clock.toElapsed(from);
    const z = open.clock.toElapsed(to);
    if (open.view === "lead" && z - a <= CLOSE_UP_SEC && leadsOn(open).length && z > 0 && a < open.info.durationSec && !hasSamples(open, a, z)) void ekg.want(a, z - a);
  }, [ekg, open, from, to]);

  // Cards sit beside their mark, on whichever side has room, and stay on screen.
  const place = useCallback(() => {
    const box = plot.current;
    if (!box) return;
    const p = box.getBoundingClientRect();
    const top = Math.max(0, box.closest('[data-testid="window-body"]')?.getBoundingClientRect().top ?? 0) + 8;
    const taken: { left: number; right: number }[] = [];
    for (const card of cards.current?.querySelectorAll<HTMLElement>(".sr-card") ?? []) {
      const dot = box.querySelector(`.sr-dot[data-id="${CSS.escape(card.dataset.card!)}"]`)?.getBoundingClientRect();
      if (!dot) continue;
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const x = dot.left + dot.width / 2 - p.left;
      const sides = [x + 16, x - 16 - w].filter((l) => l >= 4 && l + w <= p.width - 4);
      const free = sides.find((l) => taken.every((o) => l >= o.right || l + w <= o.left));
      const left = free ?? sides[0] ?? Math.min(Math.max(4, x - w / 2), p.width - w - 4);
      const y = dot.bottom - h < top ? Math.max(top, dot.top) : dot.bottom - h;
      card.style.left = `${left}px`;
      card.style.top = `${y - p.top - (sides.length ? 0 : dot.height)}px`;
      taken.push({ left, right: left + w });
    }
  }, []);
  useLayoutEffect(place);
  useEffect(() => {
    window.addEventListener("scroll", place, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", place, { capture: true });
  }, [place]);

  const hover = (id: string | null) => {
    clearTimeout(leave.current);
    // A moment's grace, so the pointer can travel from the mark to its card.
    if (id) setHovered(id);
    else leave.current = setTimeout(() => setHovered(null), 220);
  };
  const pin = (id: string) => {
    clearTimeout(leave.current);
    setHovered(null);
    onPin(pinned === id ? null : id);
  };
  const unpin = useCallback(() => {
    const id = pinned;
    onPin(null);
    // Focus goes back to the mark. That would open its card again, so the card is closed after it.
    if (id) plot.current?.querySelector<HTMLElement>(`.sr-dot[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    clearTimeout(leave.current);
    setHovered(null);
  }, [onPin, pinned]);

  // Esc closes an open card first, before the app window behind it hears it.
  useEffect(() => {
    if (pinned === null && hovered === null) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[role="dialog"][data-state="open"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (pinned === null) setHovered(null);
      else unpin();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [pinned, hovered, unpin]);

  // React's own wheel listener cannot stop the page from zooming.
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest(".sr-card")) return;
      const box = canvas.current!.getBoundingClientRect();
      const width = to - from;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const t = from + ((e.clientX - box.left) / box.width) * width;
        const by = Math.min(Math.max(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.01), 0.4), 2.5);
        const q = Math.max(width * by, CLOSEST) / width;
        show(t - (t - from) * q, t + (to - t) * q);
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const step = (e.deltaX / box.width) * width;
        if (span) show(from + step, to + step);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [from, to, span, show]);

  /** The mark under the pointer: the closest on its lane, within 16 px. */
  const hit = (e: PointerEvent): string | null => {
    const lane = (e.target as Element).closest(".sr-lane");
    if (!lane) return null;
    const x = e.clientX - canvas.current!.getBoundingClientRect().left;
    let best: string | null = null;
    let distance = 16;
    for (const item of lanes.get((lane as HTMLElement).dataset.lane as Item["lane"]) ?? []) {
      const d = Math.abs(((item.at - from) / (to - from)) * size.w - x);
      if (d < distance && item.at >= from && item.at <= to) [best, distance] = [item.id, d];
    }
    return best;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button || (e.target as Element).closest(".sr-card, .sr-far")) return;
    drag.current = { x: e.clientX, span: [from, to], id: e.pointerId, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      if (!d.moved && Math.abs(dx) < 5) return;
      if (!d.moved) {
        d.moved = true;
        e.currentTarget.setPointerCapture(d.id);
        setHovered(null);
        setLook("drag");
      }
      const shift = (dx / size.w) * (d.span[1] - d.span[0]);
      if (span) show(d.span[0] - shift, d.span[1] - shift);
      return;
    }
    const card = (e.target as Element).closest<HTMLElement>(".sr-card");
    if (card) return hover(card.dataset.card!);
    const id = hit(e);
    hover(id);
    setLook(id ? "over-dot" : "");
    const x = e.clientX - canvas.current!.getBoundingClientRect().left;
    setCursor(x < 0 || x > size.w ? null : from + (x / size.w) * (to - from));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (look === "drag") setLook("");
    if (!d || d.moved || e.type !== "pointerup") return;
    const id = hit(e);
    if (id) pin(id);
  };
  const onPointerLeave = () => {
    hover(null);
    setCursor(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest(".sr-card") || e.ctrlKey || e.metaKey || e.altKey) return;
    const width = to - from;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const step = e.key === "ArrowLeft" ? -width / 5 : width / 5;
      if (span) show(from + step, to + step);
    } else if (e.key === "+" || e.key === "=" || e.key === "-") {
      e.preventDefault();
      const half = Math.max(width * (e.key === "-" ? 2 : 0.5), CLOSEST) / 2;
      show((from + to) / 2 - half, (from + to) / 2 + half);
    }
  };

  const match = (markId: string, at: number | null): boolean => {
    if (!ekg.match(markId, at)) return false;
    // Keep looking at the mark, wherever its new time is.
    const now = ekg.get();
    const mark = now.status === "open" ? now.marks.find((m) => m.id === markId) : undefined;
    if (span && mark) onSpan([mark.at - (to - from) / 2, mark.at + (to - from) / 2]);
    return true;
  };

  const visible = (id: string | null) => {
    const item = id === null ? undefined : items.get(id);
    return item && item.at >= from && item.at <= to ? item : undefined;
  };
  const kept = visible(pinned);
  const pointed = hovered !== pinned ? visible(hovered) : undefined;
  const rate = cursor === null || !open ? null : heartRateAt(open, cursor);
  const closeUp = to - from <= CLOSE_UP_SEC * SEC;
  const leads = open?.clock && open.view === "lead" ? leadsOn(open) : [];
  const paper = leads.length && closeUp && size.w ? paperOf(open!, size.w, CHART, (to - from) / SEC) : null;
  const range = open?.clock ? rateRange(open, open.clock.toElapsed(from), open.clock.toElapsed(to)) : null;
  const summary = !open?.clock
    ? ""
    : (range ? `Heart rate ${range[0] === range[1] ? range[0] : `${range[0]} to ${range[1]}`} bpm here` : "Heart rate not clear here") +
      (open.view === "lead" ? "" : ". Choose EKG to see single beats");
  /** The beats only show close up, so the EKG opens at 10 seconds. Leaving it goes back to the length seen before. */
  const choose = (view: View, around?: number) => {
    if (!open) return;
    if (view === "lead" && open.view !== "lead") wide.current = closeUp ? null : span === null ? 0 : to - from;
    if (view === "lead" && (!closeUp || around !== undefined)) {
      const pin = pinned === null ? undefined : items.get(pinned)?.at;
      const middle = around ?? [pin, found, (from + to) / 2].find((t): t is number => t != null && t >= from && t <= to)!;
      zoomTo(10 * SEC, Math.min(Math.max(middle, open.from + 5 * SEC), open.to - 5 * SEC));
    } else if (view !== "lead" && open.view === "lead" && wide.current !== null && closeUp) zoomTo(wide.current);
    ekg.show(view);
  };
  const presses = marks.filter((m) => m.marker.kind === "button" && m.at >= from && m.at <= to);
  const percent = (t: number) => `${((t - from) / (to - from)) * 100}%`;

  return (
    <>
      <div className="sr-zoom">
        <div className="sr-chips" role="group" aria-label="Time shown">
          {ZOOM.map(([name, length]) => (
            <button
              key={name}
              type="button"
              aria-pressed={length ? span !== null && Math.abs(to - from - length) < length * 0.02 : span === null}
              onClick={() => zoomTo(length)}
            >
              {name}
            </button>
          ))}
        </div>
        {children}
      </div>
      {open?.clock && (
        <div className="sr-series">
          <div className="sr-chips" role="group" aria-label="View of the EKG file">
            {(Object.keys(VIEWS) as View[])
              .filter((v) => open.series.some((s) => s.kind === v))
              .map((v) => (
                <button key={v} type="button" aria-pressed={open.view === v} onClick={() => choose(v)}>
                  {VIEWS[v]}
                </button>
              ))}
          </div>
          {open.view === "lead" && open.series.filter((s) => s.kind === "lead").length > 1 && (
            <div className="sr-leads" role="group" aria-label="Leads">
              {open.series
                .filter((s) => s.kind === "lead")
                .map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={open.on.includes(s.id)}
                    style={{ "--c": leadColor(open, s) } as CSSProperties}
                    onClick={() => ekg.toggle(s.id)}
                  >
                    {s.name}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
      <div className="sr-readout">
        {cursor === null
          ? summary
          : momentText(cursor, zone, to - from <= 12 * MIN) +
            (rate === null ? "" : rate ? `, about ${rate} bpm` : ", EKG not clear")}
      </div>
      {/* A chart that is dragged, zoomed and read with a pointer. Its marks are buttons, and the keys below do the same. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={plot}
        className={`sr-plot ${look}`}
        data-testid="lanes"
        tabIndex={0}
        role="group"
        aria-label="Lanes. Left and right arrows move, plus and minus zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onKeyDown={onKeyDown}
        // A pointer never clicks a mark itself (hit() decides), so this is the keyboard.
        onClick={(e) => {
          const dot = (e.target as Element).closest<HTMLElement>(".sr-dot");
          if (dot) pin(dot.dataset.id!);
        }}
        onFocus={(e) => {
          if (e.target.matches(".sr-dot:focus-visible")) hover(e.target.dataset.id!);
        }}
        onBlur={(e) => {
          if (e.target.matches(".sr-dot") && !(e.relatedTarget as Element | null)?.closest?.(".sr-card")) hover(null);
        }}
      >
        <div className="sr-ticks" aria-hidden="true">
          {axisTicks(from, to, size.w, zone).map(({ t, x, text }) => (
            <i key={t} style={{ left: x }}>
              {text}
            </i>
          ))}
        </div>
        <div className={open?.clock ? "sr-chart on" : "sr-chart"}>
          {open?.clock && (
            <div className="sr-axis">
              {(!paper || leads.length === 1) && <b>{VIEWS[open.view]}</b>}
              {open.view === "rate" && scale.length > 0 && <span>bpm</span>}
              {open.view === "rate" &&
                scale.map((bpm) => (
                  <i key={bpm} style={{ top: rateY(bpm, scale, CHART) }}>
                    {bpm}
                  </i>
                ))}
              {open.view === "motion" && <span>{open.outlines.motion ? "Higher is more" : "Reading the file"}</span>}
              {paper &&
                leads.length > 1 &&
                leads.map((s, i) => (
                  <em key={s.id} style={{ top: paper.zero[i], color: leadColor(open, s) }}>
                    {s.name}
                  </em>
                ))}
            </div>
          )}
          <canvas ref={canvas} aria-hidden="true" />
          {paper?.text && <p className="sr-scale">{paper.text}</p>}
          {open?.clock && open.view === "lead" && !paper && (
            <div className="sr-far">
              {leads.length ? "Single beats cannot be told apart at this zoom." : "No lead is switched on."}
              {leads.length > 0 && (
                <button type="button" onClick={() => choose("lead", Math.min(Math.max((from + to) / 2, open.from), open.to))}>
                  Zoom to 10 s
                </button>
              )}
            </div>
          )}
        </div>
        <div className="sr-lanes">
          {[...lanes].map(([lane, list]) => (
            <Lane key={lane} lane={lane} items={list} open={lane === MARK_LANE ? open : null} zone={zone} />
          ))}
        </div>
        <div className="sr-over">
          {presses.length <= MOST_LINES && presses.map((m) => <i key={m.id} className="press" style={{ left: percent(m.at) }} />)}
          {[kept, pointed].map(
            (item) =>
              item && (
                <i
                  key={`${item.id}${item === kept ? "-kept" : ""}`}
                  className="entry"
                  style={{ left: percent(item.at), "--c": laneColor(item.lane) } as CSSProperties}
                />
              ),
          )}
          {found !== null && found >= from && found <= to && <i style={{ left: percent(found) }} />}
          {cursor !== null && cursor >= from && cursor <= to && <i className="cursor" style={{ left: percent(cursor) }} />}
        </div>
        <div ref={cards}>
          {[kept, pointed].map(
            (item) =>
              item && (
                <Card
                  key={`${item.id}${item === kept ? "-kept" : ""}`}
                  item={item}
                  kept={item === kept}
                  zone={zone}
                  open={open}
                  rows={rows}
                  onClose={unpin}
                  onMatch={match}
                  onZoom={() => {
                    setHovered(null);
                    onPin(item.id);
                    zoomTo(10 * MIN, item.at);
                  }}
                  onBeats={() => {
                    setHovered(null);
                    onPin(item.id);
                    choose("lead", item.at);
                  }}
                />
              ),
          )}
        </div>
      </div>
      <p className="sr-in sr-mut">
        Point at a mark to read it, click to keep it open. Drag to move, pinch or Ctrl + scroll to zoom.
        {open &&
          ` The heart rate line is estimated from the EKG by this page, not by the recorder. Where it breaks off, the signal was not clear or the recorder paused. Slow drift is taken out of the EKG, which can shift the ST segment. ${ekg.doubt(open)}`}
      </p>
    </>
  );
}

const LEAD_COLORS = ["--fg", "--steel", "--alcohol", "--meds"];
const MOTION_COLOR = "--weight";
const leadColor = (open: OpenEkg, { id }: Series): string => `hsl(var(${LEAD_COLORS[leadIndex(open, id) % LEAD_COLORS.length]}))`;

const NO_MARKS: OpenEkg["marks"] = [];

function colorsOf(el: Element): TraceColors {
  const css = getComputedStyle(el);
  const token = (name: string) => `hsl(${css.getPropertyValue(name).trim()})`;
  return {
    leads: LEAD_COLORS.map(token),
    motion: token(MOTION_COLOR),
    rate: token("--bp"),
    mark: token("--water"),
    grid: token("--line"),
    font: `13px ${css.getPropertyValue("--font-plex-mono").trim() || "monospace"}`,
  };
}

/** One row of marks. Drawn once: Lanes moves them. */
const Lane = memo(function Lane({ lane, items, open, zone }: { lane: Item["lane"]; items: readonly Item[]; open: OpenEkg | null; zone: string }) {
  const name = laneName(lane);
  return (
    <div className={lane === MARK_LANE ? "sr-lane marks" : "sr-lane"} data-lane={lane} style={{ "--c": laneColor(lane) } as CSSProperties}>
      <span>{name}</span>
      <div>
        {items.map(({ id, at, until, row }) => {
          const title = row ? row.title : open?.marks.find((m) => m.id === id)?.title;
          const vague = row !== null && row.exact !== "exact";
          return (
            <span key={id}>
              {until !== null && until > at && <i className="sr-long" data-t={at} data-z={until} />}
              <button
                type="button"
                className={vague ? "sr-dot about" : "sr-dot"}
                data-id={id}
                data-t={at}
                aria-label={`${name}, ${row ? rowTime(row, zone) : momentText(at, zone, true)}, ${title}`}
              />
              <span className="sr-tag" data-t={at} aria-hidden="true">
                {row ? tagText(row) : title}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
});

/** What a mark says beside it: the value, not the lane's name again. */
const tagText = (row: TimelineRow): string =>
  row.title === METRICS[row.metric].label && row.detail ? row.detail.replaceAll("\n", ", ") : row.title;

const rowTime = (row: TimelineRow, zone: string): string =>
  row.exact === "day"
    ? `${dayText(dayKey(row.at, row.zone), "short")}, no time`
    : `${row.exact === "about" ? "~" : ""}${momentText(row.at, zone)}`;

const PRESSED_BY = {
  patient: "Pressed by the patient",
  device: "Written by the recorder or its software",
  reader: "Added by a person who read it",
  unknown: "",
} as const;

interface CardProps {
  item: Item;
  kept: boolean;
  zone: string;
  open: OpenEkg | null;
  rows: readonly TimelineRow[];
  onClose: () => void;
  onMatch: (markId: string, at: number | null) => boolean;
  onZoom: () => void;
  onBeats: () => void;
}

function Card({ item, kept, zone, open, rows, onClose, onMatch, onZoom, onBeats }: CardProps) {
  const [refused, setRefused] = useState(false);
  const { id, at, lane, row } = item;
  const mark = row ? undefined : open?.marks.find((m) => m.id === id);
  const rate = open ? heartRateAt(open, at) : null;
  const elsewhere = row && row.exact !== "day" && offsetMs(at, row.zone) !== offsetMs(at, zone);
  const matched = mark && open?.fixes.find((f) => f.mark === id);
  // An entry already matched may be further away than the rest.
  const near = mark?.marker.kind === "button" ? rows.filter((r) => r.exact === "exact" && Math.abs(r.at - at) <= 3 * HOUR) : [];

  return (
    <div
      className={kept ? "sr-card pinned" : "sr-card"}
      data-card={id}
      style={{ "--c": laneColor(lane) } as CSSProperties}
      {...(kept && { role: "region", "aria-label": "Kept open" })}
    >
      <header>
        <b>{laneName(lane)}</b>
        <time>{row ? rowTime(row, zone) : momentText(at, zone, true)}</time>
        {kept && (
          <button type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        )}
      </header>
      <div tabIndex={kept ? 0 : -1}>
        <b>{row?.title ?? mark?.title}</b>
        {(row?.detail || mark?.detail) && <p>{row?.detail || mark?.detail}</p>}
        {elsewhere && (
          <p className="sr-mut">
            {clock(at, row.zone)} in {zoneName(row.zone)}
          </p>
        )}
        {mark && mark.marker.untilSec !== null && <p>Lasts {lengthText(mark.marker.untilSec - mark.marker.atSec)}</p>}
        {mark && PRESSED_BY[mark.marker.source] && <p className="sr-mut">{PRESSED_BY[mark.marker.source]}</p>}
        {mark?.marker.doubt && <p className="sr-mut">{mark.marker.doubt}</p>}
        {rate !== null && (
          <p className="sr-mut">{rate ? `About ${rate} bpm on the EKG at this time` : "EKG not clear at this time"}</p>
        )}
        {kept && near.length > 0 && (
          <label>
            If the clocks differ: same moment as
            <select
              value={matched?.at ?? ""}
              onChange={(e) => setRefused(!onMatch(id, e.target.value ? Number(e.target.value) : null))}
            >
              <option value="">Not matched</option>
              {near.map((r) => (
                <option key={r.id} value={r.at}>
                  {clock(r.at, zone)} {METRICS[r.metric].label}: {r.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {refused && (
          <p className="sr-err" role="alert">
            This would put two presses in the wrong order.
          </p>
        )}
        <button type="button" onClick={onZoom}>
          Zoom to 10 min
        </button>
        {rate !== null && (
          <button type="button" onClick={onBeats}>
            Show the EKG
          </button>
        )}
      </div>
    </div>
  );
}
