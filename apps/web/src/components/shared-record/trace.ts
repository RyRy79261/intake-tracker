/** Draws the chart above the lanes: the heart rate, the beats on EKG paper or the movement, each on its own scale. */
import { leadsOn, type OpenEkg, type Outline } from "@/components/shared-record/ekg";

/** With more seconds than this on screen single beats cannot be told apart, and the EKG is not drawn. */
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

/** The grid behind the beats, and the height of a millivolt on it. */
export interface Paper {
  /** Pixels per unit of the lead. */
  perUnit: number;
  /** Pixels between two lines: across for time, down for height. Small lines are left out when they would touch. */
  small: { sec: number; px: number } | null;
  big: { sec: number; px: number };
  /** Where the zero line of each lead that is switched on sits, from the top. */
  zero: readonly number[];
  text: string;
}

const SMALL_BOX_SEC = 0.04;
/**
 * EKG paper runs at 25 mm a second with 10 mm to the millivolt, so a small box is 0.04 s and 0.1 mV and is square.
 * The chart keeps that shape at any width. Beats too tall for their strip get half the height, as on a real recorder.
 */
export function paperOf(ekg: OpenEkg, width: number, height: number, spanSec: number): Paper {
  const leads = leadsOn(ekg);
  const band = height / Math.max(1, leads.length);
  const tallest = Math.max(1e-9, ...leads.map((l) => ekg.outlines[l.id]?.height ?? 0));
  const micro = leads.every((l) => ekg.info.channels.find((c) => c.id === l.channels[0])?.unit === "uV");
  const zeros = (small: number, big = small) => {
    // On a large line, unless a strip is too low for that: then two leads would share one.
    const line = band >= big * 1.5 ? big : small;
    return leads.map((_, i) => Math.max(1, Math.round((band * (i + 0.62)) / line)) * line);
  };
  const box = (width / spanSec) * SMALL_BOX_SEC;
  if (!micro) {
    const line = box * 5 >= 6 ? 5 * SMALL_BOX_SEC : 1;
    const px = (width / spanSec) * line;
    return { perUnit: (band * 0.6) / tallest, small: null, big: { sec: line, px: 0 }, zero: zeros(1), text: px >= 6 ? `Lines every ${line} s. The file does not say how high a millivolt is.` : "" };
  }
  if (box >= 2) {
    let mv = 0.1;
    while ((tallest / 1000 / mv) * box > band * 0.8 && mv < 3) mv *= 2;
    const [small, big] = [mv, mv * 5].map((v) => String(Number(v.toFixed(2))));
    return {
      perUnit: box / mv / 1000,
      small: { sec: SMALL_BOX_SEC, px: box },
      big: { sec: SMALL_BOX_SEC * 5, px: box * 5 },
      zero: zeros(box, box * 5),
      text: `Small box 0.04 s, ${small} mV. Large box 0.2 s, ${big} mV.`,
    };
  }
  // Further out the boxes would touch: lines at every second and millivolt.
  const perMv = Math.min(60, (band * 0.6) / (tallest / 1000));
  const mv = [1, 2, 5, 10].find((v) => v * perMv >= 14) ?? 20;
  return { perUnit: perMv / 1000, small: null, big: { sec: 1, px: mv * perMv }, zero: zeros(1), text: `Lines every 1 s and ${mv} mV.` };
}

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
  const s0 = ekg.clock.toElapsed(from);
  const span = ekg.clock.toElapsed(to) - s0;
  if (ekg.view === "rate") {
    drawGrid(g, width, height, ekg, color);
    drawHeartRate(g, width, height, ekg, s0, span, color);
  } else if (ekg.view === "motion") {
    if (ekg.outlines.motion) drawMovement(g, width, height, ekg.outlines.motion, s0, span, color);
  } else if (span <= CLOSE_UP_SEC) drawBeats(g, width, height, ekg, s0, span, color);
  g.globalAlpha = 1;
}

/** One upright line per pixel. A pixel without any sample stays empty, so a pause of the recorder looks like a pause. */
function drawMovement(g: CanvasRenderingContext2D, width: number, height: number, { cellSec, max, height: usual }: Outline, s0: number, span: number, color: TraceColors): void {
  g.lineWidth = 1;
  g.globalAlpha = 0.8;
  g.strokeStyle = color.motion;
  g.beginPath();
  for (let x = 0; x < width; x++) {
    const z = s0 + ((x + 1) / width) * span;
    if (z < 0) continue;
    let i = Math.max(0, Math.floor((s0 + (x / width) * span) / cellSec));
    if (i >= max.length) break;
    const end = Math.min(max.length, Math.max(i + 1, Math.floor(z / cellSec)));
    let sum = 0;
    let n = 0;
    for (; i < end; i++) {
      if (Number.isNaN(max[i]!)) continue;
      sum += max[i]!;
      n++;
    }
    if (!n) continue;
    g.moveTo(x + 0.5, Math.max(0, height - 0.7 - (sum / n / usual) * height * 0.6));
    g.lineTo(x + 0.5, height);
  }
  g.stroke();
}

function drawBeats(g: CanvasRenderingContext2D, width: number, height: number, ekg: OpenEkg, s0: number, span: number, color: TraceColors): void {
  const leads = leadsOn(ekg);
  if (!leads.length) return;
  const s1 = s0 + span;
  const xOf = (sec: number) => ((sec - s0) / span) * width;
  const paper = paperOf(ekg, width, height, span);
  const lines = (sec: number, px: number, alpha: number) => {
    g.globalAlpha = alpha;
    g.beginPath();
    // Counted from the start of the recording, so the grid moves with the beats.
    for (let i = Math.ceil(s0 / sec); i * sec <= s1; i++) {
      g.moveTo(xOf(i * sec), 0);
      g.lineTo(xOf(i * sec), height);
    }
    if (px)
      for (let y = paper.zero[0]! % px; y <= height; y += px) {
        g.moveTo(0, y);
        g.lineTo(width, y);
      }
    g.stroke();
  };
  g.strokeStyle = color.grid;
  g.lineWidth = 1;
  if (paper.small) lines(paper.small.sec, paper.small.px, 0.35);
  if ((paper.big.sec / span) * width >= 6) lines(paper.big.sec, paper.big.px, 1);

  const { raw } = ekg;
  if (!raw || !hasSamples(ekg, s0, s1)) return;
  g.globalAlpha = 1;
  g.lineWidth = 1.5;
  leads.forEach((lead, i) => {
    const mid = paper.zero[i]!;
    g.strokeStyle = color.leads[leadIndex(ekg, lead.id) % color.leads.length]!;
    for (const { startSec, rate, z } of raw.traces[lead.id]!) {
      if (startSec > s1 || startSec + z.length / rate < s0) continue;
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
        if (drawing) g.lineTo(x, mid - v * paper.perUnit);
        else g.moveTo(x, mid - v * paper.perUnit);
        drawing = true;
      }
      g.stroke();
    }
  });

  // The file's own names for beats that are not ordinary.
  g.fillStyle = color.mark;
  g.font = color.font;
  g.textAlign = "center";
  for (const { atSec, code, codes } of ekg.beats)
    for (let i = lowerBound(atSec, s0); i < atSec.length && atSec[i]! < s1; i++) {
      const name = codes[code[i]!]!;
      if (name !== "N") g.fillText(name, xOf(atSec[i]!), 16);
    }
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
