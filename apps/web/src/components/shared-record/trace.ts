/** Draws the chart above the lanes: everything the recorder wrote that is switched on, in one picture at every zoom. */
import { leadsOn, type OpenEkg, type Outline } from "@/components/shared-record/ekg";

/** Below this many seconds on screen the samples themselves are drawn. */
export const CLOSE_UP_SEC = 125;

export interface TraceColors {
  /** One per lead, in the order of the buttons. */
  leads: readonly string[];
  motion: string;
  rate: string;
  mark: string;
  grid: string;
  font: string;
}

/** The heart rates on the chart's axis, lowest first. One scale for the whole recording, so zooming never changes it. */
export function rateScale({ overview: { heartRate } }: OpenEkg): number[] {
  let low = Infinity;
  let high = -Infinity;
  for (const v of heartRate) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  if (low > high) return [];
  let from = Math.floor((low - 5) / 20) * 20;
  let to = Math.ceil((high + 5) / 20) * 20;
  if (to - from < 60) [from, to] = [Math.max(0, from - 20), Math.max(0, from - 20) + 80];
  const step = to - from > 100 ? 40 : 20;
  to = from + Math.ceil((to - from) / step) * step;
  return Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
}

/** Where a heart rate sits, from the top. The DOM labels and the line both use it. */
export const rateY = (bpm: number, scale: readonly number[], height: number): number =>
  height - 14 - ((bpm - scale[0]!) / (scale.at(-1)! - scale[0]!)) * (height - 28);

/** Lowest and highest heart rate in a window (10-second averages), or null when none is clear. */
export function rateRange({ overview: { heartRate, heartBinSec } }: OpenEkg, fromSec: number, toSec: number): [number, number] | null {
  let low = Infinity;
  let high = -Infinity;
  const end = Math.min(heartRate.length, Math.ceil(toSec / heartBinSec));
  for (let i = Math.max(0, Math.floor(fromSec / heartBinSec)); i < end; i++) {
    const v = heartRate[i]!;
    if (v < low) low = v;
    if (v > high) high = v;
  }
  return low > high ? null : [Math.round(low), Math.round(high)];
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

/** Whether the samples of every lead that is switched on were read for this window. */
export const hasSamples = (ekg: OpenEkg, fromSec: number, toSec: number): boolean => {
  const { raw, info } = ekg;
  return (
    raw !== null &&
    raw.from <= Math.max(0, fromSec) &&
    raw.to >= Math.min(info.durationSec, toSec) &&
    leadsOn(ekg).every((l) => l.id in raw.traces)
  );
};

/** The place of a lead's colour among all leads, so switching one off never recolours another. */
export const leadIndex = ({ series }: OpenEkg, id: string): number => series.filter((s) => s.kind === "lead").findIndex((s) => s.id === id);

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
  const { outlines, raw } = ekg;
  const s0 = ekg.clock.toElapsed(from);
  const s1 = ekg.clock.toElapsed(to);
  const span = s1 - s0;
  const xOf = (sec: number) => ((sec - s0) / span) * width;

  // One upright line per pixel. A pixel without any sample stays empty, so a
  // pause of the recorder looks like a pause.
  const columns = (low: Float32Array, high: Float32Array, step: number, start: number, mid: number, scale: number) => {
    g.beginPath();
    for (let x = 0; x < width; x++) {
      const a = s0 + (x / width) * span - start;
      const z = s0 + ((x + 1) / width) * span - start;
      if (z < 0) continue;
      let i = Math.max(0, Math.floor(a / step));
      if (i >= low.length) break;
      const end = Math.min(low.length, Math.max(i + 1, Math.floor(z / step)));
      let p = 0;
      let q = 0;
      let n = 0;
      // The middle of the cells, not the extremes: over minutes one jolt would hide every beat.
      for (; i < end; i++) {
        if (Number.isNaN(low[i]!)) continue;
        p += low[i]!;
        q += high[i]!;
        n++;
      }
      if (!n) continue;
      g.moveTo(x + 0.5, Math.max(0, mid - (q / n) * scale));
      g.lineTo(x + 0.5, Math.min(height, mid - (p / n) * scale) + 0.7);
    }
    g.stroke();
  };

  const showRate = ekg.on.includes("rate");
  const motion: Outline | undefined = ekg.on.includes("motion") ? outlines.motion : undefined;
  const leads = leadsOn(ekg);
  if (showRate) drawGrid(g, width, height, ekg, color);

  g.lineWidth = 1;
  if (motion) {
    // Along the bottom, or the whole height when it is alone.
    const room = leads.length || showRate ? height * 0.24 : height * 0.9;
    g.globalAlpha = 0.6;
    g.strokeStyle = color.motion;
    columns(motion.min, motion.max, motion.cellSec, 0, height, room / motion.height);
  }

  // Each lead has a band of its own, so two leads never cover each other.
  const floor = height * (motion && leads.length ? 0.82 : 1);
  const band = floor / Math.max(1, leads.length);
  const closeUp = span <= CLOSE_UP_SEC;
  leads.forEach((lead, i) => {
    const outline = outlines[lead.id];
    if (!outline) return;
    const mid = band * (i + 0.7);
    const scale = (band * 0.55) / outline.height;
    const traces = closeUp && raw && hasSamples(ekg, s0, s1) ? raw.traces[lead.id] : undefined;
    g.save();
    g.beginPath();
    g.rect(0, band * i, width, band);
    g.clip();
    g.strokeStyle = color.leads[leadIndex(ekg, lead.id) % color.leads.length]!;
    if (!traces) {
      g.globalAlpha = showRate ? 0.4 : 0.75;
      columns(outline.min, outline.max, outline.cellSec, 0, mid, scale);
    } else {
      g.globalAlpha = 0.9;
      for (const { startSec, rate, z } of traces) {
        if (startSec > s1 || startSec + z.length / rate < s0) continue;
        g.lineWidth = 1.3;
        g.beginPath();
        let drawing = false;
        const end = Math.min(z.length, Math.ceil((s1 - startSec) * rate) + 1);
        for (let k = Math.max(0, Math.floor((s0 - startSec) * rate)); k < end; k++) {
          const v = z[k]!;
          if (Number.isNaN(v)) {
            drawing = false;
            continue;
          }
          const x = xOf(startSec + k / rate);
          if (drawing) g.lineTo(x, mid - v * scale);
          else g.moveTo(x, mid - v * scale);
          drawing = true;
        }
        g.stroke();
      }
    }
    g.restore();
  });

  if (closeUp && leads.length) {
    // The file's own names for beats that are not ordinary.
    g.globalAlpha = 1;
    g.fillStyle = color.mark;
    g.font = color.font;
    g.textAlign = "center";
    for (const { atSec, code, codes } of ekg.beats)
      for (let i = lowerBound(atSec, s0); i < atSec.length && atSec[i]! < s1; i++) {
        const name = codes[code[i]!]!;
        if (name !== "N") g.fillText(name, xOf(atSec[i]!), height - 6);
      }
  }
  if (showRate) drawHeartRate(g, width, height, ekg, s0, span, color);
  g.globalAlpha = 1;
}

function drawGrid(g: CanvasRenderingContext2D, width: number, height: number, ekg: OpenEkg, color: TraceColors): void {
  const scale = rateScale(ekg);
  g.globalAlpha = 1;
  g.lineWidth = 1;
  g.strokeStyle = color.grid;
  g.beginPath();
  for (const bpm of scale) {
    const y = Math.round(rateY(bpm, scale, height)) + 0.5;
    g.moveTo(0, y);
    g.lineTo(width, y);
  }
  g.stroke();
}

function drawHeartRate(
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  ekg: OpenEkg,
  s0: number,
  span: number,
  color: TraceColors,
): void {
  const { heartBinSec, heartRate } = ekg.overview;
  const scale = rateScale(ekg);
  if (!scale.length) return;
  const yOf = (bpm: number) => rateY(bpm, scale, height);
  // The average as a line, and behind it a bar from lowest to highest where
  // several values share a pixel. It breaks where there is no clear signal.
  const group = Math.max(1, Math.ceil(1.5 / ((heartBinSec / span) * width)));
  // One more on either side, so the line reaches the edges.
  const first = Math.max(0, Math.floor(s0 / heartBinSec) - group);
  const last = Math.min(heartRate.length, Math.ceil((s0 + span) / heartBinSec) + group);
  const bars: [number, number, number][] = [];
  g.strokeStyle = color.rate;
  g.lineWidth = 2;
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
