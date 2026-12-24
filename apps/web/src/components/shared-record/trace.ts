/** Draws the EKG behind the lanes for one window of time. */
import type { OpenEkg } from "@/components/shared-record/ekg";

/** Below this many seconds on screen the samples themselves are drawn. */
export const CLOSE_UP_SEC = 125;
/** From this many seconds on, the heart rate is the picture and the trace fades. */
const FAR_SEC = 1300;

export interface TraceColors {
  trace: string;
  rate: string;
  mark: string;
  muted: string;
  font: string;
}

/** The first index whose value is not below `v`. */
export function lowerBound(sorted: ArrayLike<number>, v: number): number {
  let a = 0;
  let z = sorted.length;
  while (a < z) {
    const mid = (a + z) >> 1;
    if (sorted[mid]! < v) a = mid + 1;
    else z = mid;
  }
  return a;
}

/** Whether the samples read so far cover the window. */
export const hasSamples = ({ raw, overview, info }: OpenEkg, fromSec: number, toSec: number): boolean =>
  raw !== null &&
  raw.lead === overview.channel &&
  raw.from <= Math.max(0, fromSec) &&
  raw.to >= Math.min(info.durationSec, toSec);

export function drawTrace(
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  ekg: OpenEkg,
  from: number,
  to: number,
  color: TraceColors,
): void {
  if (!ekg.clock || !(width > 0)) return;
  const { overview, raw } = ekg;
  const s0 = ekg.clock.toElapsed(from);
  const s1 = ekg.clock.toElapsed(to);
  const span = s1 - s0;
  const mid = height * 0.6;
  const scale = (height * 0.5) / ekg.height;
  const xOf = (sec: number) => ((sec - s0) / span) * width;

  // One upright line per pixel. A pixel without any sample stays empty, so a
  // pause of the recorder looks like a pause.
  const columns = (low: Float32Array, high: Float32Array, step: number, start: number) => {
    g.beginPath();
    for (let x = 0; x < width; x++) {
      const a = s0 + (x / width) * span - start;
      const z = s0 + ((x + 1) / width) * span - start;
      if (z < 0) continue;
      let i = Math.max(0, Math.floor(a / step));
      if (i >= low.length) break;
      const end = Math.min(low.length, Math.max(i + 1, Math.floor(z / step)));
      let p = Infinity;
      let q = -Infinity;
      for (; i < end; i++) {
        if (low[i]! < p) p = low[i]!;
        if (high[i]! > q) q = high[i]!;
      }
      if (p > q) continue;
      g.moveTo(x + 0.5, Math.max(0, mid - q * scale));
      g.lineTo(x + 0.5, Math.min(height, mid - p * scale) + 0.7);
    }
    g.stroke();
  };

  g.lineWidth = 1;
  g.strokeStyle = color.trace;
  g.font = color.font;
  if (span <= CLOSE_UP_SEC) {
    if (raw && hasSamples(ekg, s0, s1)) {
      g.globalAlpha = 0.62;
      for (const { startSec, rate, z } of raw.traces) {
        if (startSec > s1 || startSec + z.length / rate < s0) continue;
        if ((span * rate) / width > 2) columns(z, z, 1 / rate, startSec);
        g.lineWidth = 1.3;
        g.beginPath();
        let drawing = false;
        const end = Math.min(z.length, Math.ceil((s1 - startSec) * rate) + 1);
        for (let i = Math.max(0, Math.floor((s0 - startSec) * rate)); i < end; i++) {
          const v = z[i]!;
          if (Number.isNaN(v)) {
            drawing = false;
            continue;
          }
          const x = xOf(startSec + i / rate);
          if (drawing) g.lineTo(x, mid - v * scale);
          else g.moveTo(x, mid - v * scale);
          drawing = true;
        }
        g.stroke();
        g.lineWidth = 1;
      }
    } else {
      g.globalAlpha = 0.3;
      columns(overview.min, overview.max, overview.cellSec, 0);
    }
    // The file's own names for beats that are not ordinary.
    g.globalAlpha = 1;
    g.fillStyle = color.mark;
    g.textAlign = "center";
    for (const { atSec, code, codes } of ekg.beats)
      for (let i = lowerBound(atSec, s0); i < atSec.length && atSec[i]! < s1; i++) {
        const name = codes[code[i]!]!;
        if (name !== "N") g.fillText(name, xOf(atSec[i]!), height - 6);
      }
  } else {
    g.globalAlpha = span > FAR_SEC ? 0.13 : 0.3;
    columns(overview.min, overview.max, overview.cellSec, 0);
    drawHeartRate(g, width, height, ekg, s0, span, color);
  }

  g.globalAlpha = 1;
  g.strokeStyle = color.mark;
  g.lineWidth = 1;
  g.setLineDash([4, 3]);
  g.beginPath();
  for (const { marker, sec } of ekg.marks) {
    const x = xOf(sec);
    if (marker.kind !== "button" || x < 0 || x > width) continue;
    g.moveTo(x, 0);
    g.lineTo(x, height);
  }
  g.stroke();
  g.setLineDash([]);
}

function drawHeartRate(
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  { overview: { heartBinSec, heartRate } }: OpenEkg,
  s0: number,
  span: number,
  color: TraceColors,
): void {
  const yOf = (bpm: number) => height - 6 - ((bpm - 40) / 150) * (height - 12);
  g.textAlign = "right";
  for (const bpm of [60, 100, 140, 180]) {
    const y = yOf(bpm);
    g.globalAlpha = 0.35;
    g.strokeStyle = color.muted;
    g.setLineDash([2, 5]);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(width - 34, y);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
    g.fillStyle = color.muted;
    g.fillText(String(bpm), width - 4, y + 4);
  }

  // The average as a line, and behind it a bar from lowest to highest where
  // several values share a pixel. It breaks where there is no clear signal.
  const group = Math.max(1, Math.ceil(1.5 / ((heartBinSec / span) * width)));
  const first = Math.max(0, Math.floor(s0 / heartBinSec));
  const last = Math.min(heartRate.length, Math.ceil((s0 + span) / heartBinSec));
  const bars: [number, number, number][] = [];
  g.strokeStyle = color.rate;
  g.lineWidth = 1.8;
  g.beginPath();
  let drawing = false;
  for (let i = first - (first % group); i < last; i += group) {
    let n = 0;
    let sum = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let j = i; j < Math.min(i + group, heartRate.length); j++) {
      const v = heartRate[j]!;
      if (Number.isNaN(v)) continue;
      n++;
      sum += v;
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    if (!n) {
      drawing = false;
      continue;
    }
    const x = (((i + group / 2) * heartBinSec - s0) / span) * width;
    if (drawing) g.lineTo(x, yOf(sum / n));
    else g.moveTo(x, yOf(sum / n));
    drawing = true;
    if (high > low) bars.push([x, yOf(low), yOf(high)]);
  }
  g.stroke();
  g.globalAlpha = 0.4;
  g.lineWidth = 1.5;
  g.beginPath();
  for (const [x, low, high] of bars) {
    g.moveTo(x, low);
    g.lineTo(x, high);
  }
  g.stroke();
}
