/**
 * Finds heartbeats in one pass and turns them into a rate per ten seconds. An estimate for finding your way around a
 * long recording, not a medical measurement: where the trace is not clear it says nothing.
 */
export const HEART_BIN_SEC = 10;

/** Two standard second-order filters (Butterworth), 8 to 20 Hz: the band where a beat stands out most. */
function biquad(hz: number, rate: number, high: boolean): (x: number) => number {
  const w = (2 * Math.PI * hz) / rate;
  const c = Math.cos(w);
  const a = Math.sin(w) / Math.SQRT2;
  const k = 1 + a;
  const b = (high ? 1 + c : 1 - c) / 2 / k;
  const mid = (high ? -2 : 2) * b;
  const f1 = (2 * c) / k;
  const f2 = (1 - a) / k;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = b * (x + x2) + mid * x1 + f1 * y1 - f2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** A beat needs this share of the usual energy, or `LOW` of that when one is overdue by `OVERDUE` times the usual pace. */
const LEVEL = 0.2;
const LOW = 0.4;
/** This many beats in a row, each this many times stronger than expected, are a new signal and not a jolt. */
const JUMPS = 4;
const JUMP = 6;
const LEARN_SEC = 3;
const OVERDUE = 1.5;
const CLEAR = 4.5;
const CLEAR_UNEVEN = 6;
const UNEVEN = 0.1;

const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1] ?? NaN;

export class HeartFinder {
  private readonly beats: number[] = [];
  private readonly heights: number[] = [];
  /** Beats that open a stretch: the time before them says nothing about the rate. */
  private readonly opening = new Set<number>();
  private readonly noise: Float32Array;
  private readonly counted: Uint32Array;
  private step: ((x: number) => void) | null = null;
  private end: () => void = () => {};

  constructor(private readonly durationSec: number) {
    const bins = Math.ceil(durationSec / HEART_BIN_SEC) + 1;
    this.noise = new Float32Array(bins);
    this.counted = new Uint32Array(bins);
  }

  /** A new uninterrupted stretch. Nothing learned about timing is carried across the gap. */
  begin(startSec: number, rate: number): void {
    this.end();
    this.step = null;
    if (rate < 50) return; // too coarse to see a beat
    const q = Math.max(1, Math.round(rate / 125));
    const f = rate / q;
    const hp = biquad(8, f, true);
    const lp = biquad(Math.min(20, f * 0.4), f, false);
    const W = Math.round(0.1 * f);
    const ring = new Float64Array(W);
    const rest = Math.round(0.25 * f);
    const back = Math.round(0.15 * f);
    const near = Math.round(0.1 * f);
    const past = new Float32Array(256);
    const raw = new Float32Array(256);
    let zero = NaN, k = 0, area = 0, prev = 0, signal = 0, noise = 0, best = 0, bestAt = -1, first = true, lastBeat = -Infinity;
    const soon = Math.round(LEARN_SEC * f);
    let opened: number[] | null = [];

    // Recent beat distances, and the best peak that was turned down since the last beat: see `overdue`.
    let pace = 0;
    let strong: number[] = [];
    let spare: { at: number; energy: number; height: number; sec: number } | null = null;

    const describe = (energy: number) => {
      let height = 0;
      let at = bestAt;
      for (let g = Math.max(0, bestAt - back); g <= bestAt; g++) if (past[g & 255]! > height) { height = past[g & 255]!; at = g; }
      // The filters answer late. The true peak is where the unfiltered trace departs most just before.
      let level = 0;
      const from = Math.max(0, at - near);
      const to = Math.min(k - 1, at + 2);
      for (let g = from; g <= to; g++) level += raw[g & 255]!;
      level /= to - from + 1;
      let far = -1;
      let peak = at;
      for (let g = from; g <= to; g++) { const d = Math.abs(raw[g & 255]! - level); if (d > far) { far = d; peak = g; } }
      return { at: bestAt, energy, height, sec: startSec + (peak * q + (q - 1) / 2) / rate };
    };
    const accept = (beat: NonNullable<typeof spare>) => {
      if (first) this.opening.add(this.beats.length);
      else { const gap = beat.at - lastBeat; pace = pace ? pace + (Math.min(gap, 2 * pace) - pace) / 8 : gap; }
      first = false;
      this.beats.push(beat.sec);
      this.heights.push(beat.height);
      lastBeat = beat.at;
      signal += (Math.min(beat.energy, 4 * signal || beat.energy) - signal) / 8;
      // One jolt must not set the level. Beat after beat far above it is the electrodes going on: learn it anew.
      strong = beat.energy > JUMP * signal ? [...strong, beat.energy] : [];
      if (strong.length === JUMPS) { signal = median(strong); strong = []; }
      spare = null;
    };
    const settle = () => {
      const level = noise + LEVEL * (signal - noise);
      if (best > level) {
        // A beat is overdue: the best peak that was just too low in between was probably one.
        if (spare && pace && bestAt - lastBeat > OVERDUE * pace && bestAt - spare.at > rest) accept(spare);
        accept(describe(best));
      } else {
        if (best > LOW * level && bestAt - lastBeat > 1.2 * rest && (!spare || best > spare.energy)) spare = describe(best);
        noise += (best - noise) / 8;
      }
      best = 0;
      bestAt = k;
    };

    const take = (v: number) => {
      const y = lp(hp(v - zero));
      past[k & 255] = Math.abs(y);
      raw[k & 255] = v;
      const d = y - prev;
      prev = y;
      area += d * d - ring[k % W]!;
      ring[k % W] = d * d;
      if (k > near) {
        const bin = Math.floor((startSec + k / f) / HEART_BIN_SEC);
        this.noise[bin]! += Math.abs(y);
        this.counted[bin]!++;
        // A beat is a peak of energy above a level that follows recent beats and recent noise.
        if (area > best) { best = area; bestAt = k; }
        else if (bestAt >= 0 && k - bestAt >= rest) settle();
      }
      if (!first && (k - lastBeat) / f > 1.8) signal *= 1 - 0.7 / f; // nothing for a while: listen harder
      k++;
    };
    /** The first seconds are kept and looked at twice: once to learn how strong a beat is, then to find beats in them. */
    const start = () => {
      if (!opened?.length) return;
      const kept = opened;
      opened = null;
      zero = kept[0]!;
      const h = biquad(8, f, true);
      const l = biquad(Math.min(20, f * 0.4), f, false);
      const window: number[] = [];
      const strongest: number[] = [];
      let energy = 0;
      let last = 0;
      kept.forEach((v, i) => {
        const y = l(h(v - zero));
        window.push((y - last) ** 2);
        last = y;
        energy += window[i]! - (window[i - W] ?? 0);
        const second = Math.floor(i / f);
        if (i > near) strongest[second] = Math.max(strongest[second] ?? 0, energy);
      });
      // The middle one of the seconds: a single jolt must not set the level.
      signal = median(strongest.filter((e) => e !== undefined)) || 1;
      kept.forEach(take);
    };
    let sum = 0;
    let n = 0;
    this.step = (x) => {
      sum += x;
      if (++n < q) return;
      const v = sum / q;
      sum = 0;
      n = 0;
      if (!opened) take(v);
      else if (opened.push(v) >= soon) start();
    };
    this.end = () => {
      start();
      if (best > 0 && k - bestAt > near) settle();
    };
  }

  push(x: number): void {
    this.step?.(x);
  }

  finish(): { beatsSec: Float64Array; heartRate: Float32Array } {
    this.end();
    this.step = null;
    const { beats, heights } = this;
    const rate = new Float32Array(Math.ceil(this.durationSec / HEART_BIN_SEC)).fill(NaN);
    for (let bin = 0, i = 0; bin < rate.length; bin++) {
      const gaps: number[] = [];
      const tops: number[] = [];
      let covered = 0;
      for (; i < beats.length && beats[i]! < (bin + 1) * HEART_BIN_SEC; i++) {
        tops.push(heights[i]!);
        const gap = i && !this.opening.has(i) ? beats[i]! - beats[i - 1]! : 0;
        if (gap > 0.27 && gap < 2.4) { gaps.push(gap); covered += gap; }
      }
      if (gaps.length < 3 || covered < 6) continue;
      // Clear means that beats rise well above the rest of the trace. Noise is never evenly spaced, so a weaker trace
      // still counts when its beats are, and an uneven one has to stand out more.
      const clear = median(tops) / (this.noise[bin]! / this.counted[bin]!);
      const middle = median([...gaps]);
      const uneven = median(gaps.map((gap) => Math.abs(gap - middle))) / middle;
      if (clear < (uneven > UNEVEN ? CLEAR_UNEVEN : CLEAR)) continue;
      const bpm = 60 / (covered / gaps.length);
      const typical = 60 / middle;
      if (typical > 220) continue;
      // With an even rhythm the middle value ignores one missed beat. With an uneven one only the average is right.
      rate[bin] = Math.abs(bpm - typical) / typical < 0.25 ? bpm : typical;
    }
    return { beatsSec: Float64Array.from(beats), heartRate: rate };
  }
}
