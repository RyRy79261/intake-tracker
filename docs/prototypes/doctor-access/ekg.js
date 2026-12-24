// Reads an EKG recording (EDF, as a Bittium Faros writes it) in the browser. Nothing leaves the machine.
// The file is streamed once for an outline and a heart rate; close-up samples are read from disk when needed.
// The heart rate is an estimate from a simple beat finder. It is not a medical measurement.
const EKG = (() => {
  const BIN = 10, STEP = 0.2, CHUNK = 6 << 20; // seconds per heart rate value, seconds per outline value, bytes per read
  const fail = m => { throw Object.assign(new Error(m), { plain: true }); };

  async function open(file) {
    const text = async (a, b) => new TextDecoder('latin1').decode(await file.slice(a, b).arrayBuffer());
    const h = await text(0, 256);
    if (file.size < 512 || h.slice(0, 8).trim() !== '0') fail('This is not an EDF file. Export the recording as EDF and try again.');
    if (h.slice(192, 236).startsWith('EDF+D')) fail('This EDF has gaps in it (EDF+D), which this page cannot read yet.');
    const ns = +h.slice(252, 256), head = +h.slice(184, 192), dur = +h.slice(244, 252);
    if (!(ns > 0 && ns <= 512) || head !== 256 * (ns + 1) || !(dur > 0)) fail('The start of this EDF file is damaged.');
    const s = await text(256, head), sig = []; let at = 0;
    for (const [key, w] of [['label', 16], ['type', 80], ['unit', 8], ['pmin', 8], ['pmax', 8], ['dmin', 8], ['dmax', 8], ['filter', 80], ['n', 8]]) {
      for (let i = 0; i < ns; i++) (sig[i] ??= {})[key] = s.slice(at + i * w, at + (i + 1) * w).trim();
      at += ns * w;
    }
    let off = 0;
    for (const x of sig) { x.n = +x.n; x.off = off; off += x.n; x.fs = x.n / dur; x.gain = (x.pmax - x.pmin) / (x.dmax - x.dmin); x.zero = x.pmin - x.dmin * x.gain; if (/^mV$/i.test(x.unit)) { x.gain *= 1000; x.zero *= 1000; } }
    const recBytes = off * 2, recs = Math.floor((file.size - head) / recBytes); // counts what is there, so a cut-off file still opens
    const leads = sig.filter(x => /ecg|ekg/i.test(x.label)), ecg = leads[0];
    if (!ecg) fail('There is no EKG in this file. It holds: ' + sig.map(x => x.label).join(', ') + '.');
    if (!recs || !(ecg.fs >= 100) || !Number.isFinite(ecg.gain)) fail('There is no usable EKG in this file.');
    const [d, m, y] = h.slice(168, 176).split('.').map(Number), [H, M, S] = h.slice(176, 184).split('.').map(Number);
    return { head, recBytes, recs, dur, ecg, leads: leads.length, marker: sig.find(x => /marker/i.test(x.label)), seconds: recs * dur,
      start: Date.UTC(y + (y < 85 ? 2000 : 1900), m - 1, d, H, M, S), // the recorder's own clock, held as UTC so no time zone moves it
      device: (h.slice(88, 168).match(/DEVTYPE=([^_\s]+)/) || [])[1] || '' };
  }

  async function scan(file, info, progress = () => {}) {
    const { ecg, marker, recs, recBytes, head, dur, seconds } = info, fs = ecg.fs;
    const q = Math.max(1, Math.round(fs / 125)), f = fs / q; // beats are found at about 125 samples a second
    const lo = new Int16Array(Math.ceil(seconds / STEP) + 1), hi = new Int16Array(lo.length), bins = Math.ceil(seconds / BIN);
    const noise = new Float32Array(bins), count = new Uint32Array(bins), beats = [], tops = [], marks = [];
    // Band-pass 8 to 20 Hz: two standard second-order filters.
    const biquad = (hz, high) => { const w = 2 * Math.PI * hz / f, c = Math.cos(w), a = Math.sin(w) / Math.SQRT2, k = 1 + a, b = (high ? 1 + c : 1 - c) / 2 / k; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      return x => { const y = b * (x + x2) + (high ? -2 : 2) * b * x1 + 2 * c / k * y1 - (1 - a) / k * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
    const hp = biquad(8, true), lp = biquad(20, false), W = Math.round(0.1 * f), ring = new Float64Array(W), rest = Math.round(0.25 * f), back = Math.round(0.15 * f), past = new Float32Array(256);
    let base = null, sum = 0, n = 0, acc = 0, k = 0, area = 0, prev = 0, sp = 0, np = 0, best = 0, bestAt = -1, e = -1, mn = 0, mx = 0;
    const flush = () => { if (e >= 0) { lo[e] = Math.max(-32768, mn); hi[e] = Math.min(32767, mx); } };
    const k1 = 1 / (0.6 * fs);
    const per = Math.max(1, Math.floor(CHUNK / recBytes));
    for (let r = 0; r < recs; r += per) {
      const m = Math.min(per, recs - r), v = new Int16Array(await file.slice(head + r * recBytes, head + (r + m) * recBytes).arrayBuffer());
      for (let j = 0; j < m; j++) {
        const o = j * recBytes / 2;
        if (marker) for (let i = 0; i < marker.n; i++) if (v[o + marker.off + i] * marker.gain + marker.zero > 0.5) marks.push((r + j) * dur + i / marker.fs);
        for (let i = 0, p = o + ecg.off; i < ecg.n; i++, n++) {
          const x = v[p + i] * ecg.gain + ecg.zero; base = base === null ? x : base + (x - base) * k1; const z = x - base, c = Math.floor(n / fs / STEP);
          if (c !== e) { flush(); e = c; mn = mx = z; } else if (z < mn) mn = z; else if (z > mx) mx = z;
          acc += x; if (++sum < q) continue;
          const y = lp(hp(acc / q)); acc = 0; sum = 0; past[k & 255] = y < 0 ? -y : y;
          const d = y - prev; prev = y; area += d * d - ring[k % W]; ring[k % W] = d * d;
          const bin = Math.floor(k / f / BIN); if (bin < bins) { noise[bin] += Math.abs(y); count[bin]++; }
          // A beat is a peak of energy above a level that follows recent beats (sp) and recent noise (np).
          const lvl = np + 0.3 * (sp - np);
          if (area > best) { best = area; bestAt = k; }
          else if (bestAt >= 0 && k - bestAt >= rest) {
            if (k > 2 * f && best > lvl) { let a = 0, w = bestAt; for (let g = Math.max(0, bestAt - back); g <= bestAt; g++) if (past[g & 255] > a) { a = past[g & 255]; w = g; }
              beats.push(w / f); tops.push(a); sp += (Math.min(best, 4 * sp || best) - sp) / 8; } else np += (best - np) / 8;
            best = 0; bestAt = k;
          }
          if (k === Math.round(2 * f)) sp = best || 1;
          if (beats.length && k / f - beats[beats.length - 1] > 1.8) sp *= 1 - 0.7 / f; // nothing for a while: listen harder
          k++;
        }
      }
      progress((r + m) / recs); if (typeof document !== 'undefined') await new Promise(d => setTimeout(d));
    }
    flush();
    const rate = new Uint8Array(bins), mid = a => a.sort((x, y) => x - y)[a.length >> 1]; // 0 means not clear enough to say
    for (let b = 0, i = 0; b < bins; b++) {
      const rr = [], tp = [];
      for (; i < beats.length && beats[i] < (b + 1) * BIN; i++) { tp.push(tops[i]); if (i) { const d = beats[i] - beats[i - 1]; if (d > 0.27 && d < 2.4) rr.push(d); } }
      if (rr.length < 3) continue;
      const covered = rr.reduce((s, x) => s + x, 0), bpm = 60 / mid(rr), clear = mid([...tp]) / (noise[b] / count[b]);
      if (clear > 4.5 && covered > 6 && bpm <= 220) rate[b] = Math.round(bpm);
    }
    const tall = []; for (let i = 0; i < lo.length; i += Math.ceil(lo.length / 20000)) tall.push(hi[i] - lo[i]); tall.sort((a, b) => a - b);
    return { lo, hi, rate, marks, height: tall[Math.floor(tall.length * 0.93)] || 1000, beats: Float64Array.from(beats), STEP, BIN };
  }

  // The samples between two moments, in seconds from the start, in microvolts.
  async function read(file, { head, recBytes, recs, dur, ecg }, from, to) {
    const a = Math.max(0, Math.floor(from / dur)), b = Math.min(recs, Math.ceil(to / dur)); if (b <= a) return null;
    const v = new Int16Array(await file.slice(head + a * recBytes, head + b * recBytes).arrayBuffer()), out = new Float32Array((b - a) * ecg.n);
    for (let r = 0; r < b - a; r++) for (let i = 0, p = r * recBytes / 2 + ecg.off; i < ecg.n; i++) out[r * ecg.n + i] = v[p + i] * ecg.gain + ecg.zero;
    return { from: a * dur, fs: ecg.fs, v: out };
  }
  return { open, scan, read };
})();
if (typeof importScripts === 'function') onmessage = async ({ data }) => {
  try { postMessage({ done: await EKG.scan(data.file, data.info, p => postMessage({ p })) }); } catch (e) { postMessage({ error: e.message, plain: e.plain }); }
};
if (typeof module !== 'undefined') module.exports = EKG;
