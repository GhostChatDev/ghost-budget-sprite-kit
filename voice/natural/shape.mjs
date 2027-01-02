// Our own math that puts a feeling into a spoken sentence: the melody is bent beat by beat (pitch marks and overlap, Moulines and Charpentier 1990),
// so the voice stays the same person. Then the loudness, the brightness, the breath and, for a whisper, a voice without its tone.
import { chance } from "../math/feel.mjs";
import { beats, HOP, melody, middle } from "./pitch.mjs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** The melody, bent: the same moments, other heights. Moments without a tone stay so. */
export function bent(tune, m, seconds) {
  const mid = middle(tune), out = new Float32Array(tune.length); if (!mid) return out;
  const last = tune.findLastIndex((v) => v > 0) * HOP, first = tune.findIndex((v) => v > 0) * HOP, long = Math.max(0.3, last - first);
  for (let f = 0; f < tune.length; f++) {
    if (!tune[f]) continue;
    const t = f * HOP, part = (t - first) / long, end = clamp((t - (last - 0.35)) / 0.35, 0, 1);
    const own = clamp(12 * Math.log2(tune[f] / mid), -12, 12);
    const tremble = m.shake * (Math.sin(2 * Math.PI * 6.1 * t + 1.7 * Math.sin(2 * Math.PI * 0.9 * t)) + 0.35 * chance(Math.floor(t * 23)));
    out[f] = clamp(mid * 2 ** ((own * m.wide + m.up + m.drift * (part - 0.5) + m.tail * end * end + tremble) / 12), 55, 640);
  }
  return out;
}
/** Speaks the wave again on another melody. throat: over 1 is a smaller one. */
export function sung(x, rate, tune, goal, throat = 1) {
  const from = beats(x, rate, tune), y = new Float64Array(x.length); if (from.length < 3) return Float64Array.from(x);
  const cover = new Float64Array(x.length); let k = 0;
  for (let t = from[0].at; t < x.length;) {
    while (k + 1 < from.length && Math.abs(from[k + 1].at - t) <= Math.abs(from[k].at - t)) k++;
    const b = from[k], next = from[k + 1], far = next ? next.at - b.at : b.long, moment = Math.min(goal.length - 1, Math.round(b.at / rate / HOP));
    const step = b.tone && goal[moment] && tune[moment] ? Math.max(12, (Math.min(far, b.long * 1.6) * tune[moment]) / goal[moment]) : far, half = Math.round(Math.max(far, b.long)); // on the same melody it lands on the same beats
    for (let i = -half; i <= half; i++) {
      const to = Math.round(t) + i; if (to < 0 || to >= y.length) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1)), p = b.at + (b.tone ? i * throat : i), j = Math.floor(p), q = p - j;
      if (j >= 0 && j + 1 < x.length) y[to] += w * (x[j] * (1 - q) + x[j + 1] * q); cover[to] += w;
    }
    t += step;
  }
  for (let i = 0; i < y.length; i++) y[i] /= Math.max(0.6, cover[i]); // closer beats lie over each other more
  return y;
}
const smooth = (x, rate, s) => { const a = Math.exp(-1 / (s * rate)), y = new Float64Array(x.length); let v = 0; for (let i = 0; i < x.length; i++) y[i] = v = a * v + (1 - a) * x[i]; for (let i = x.length - 1, b = y[i] ?? 0; i >= 0; i--) y[i] = b = a * b + (1 - a) * y[i]; return y; };
/** One sentence with a feeling. x: the wave; m: one of MOODS. The length stays the same. */
export function shaped(x, rate, m) {
  const tune = melody(x, rate); let gain, y = m.whisper ? whispered(x, rate).map((v, i, all) => v * (gain ??= Math.sqrt(x.reduce((s, w) => s + w * w, 0) / (all.reduce((s, w) => s + w * w, 0) || 1)))) : sung(x, rate, tune, bent(tune, m), m.smile);
  const body = smooth(y.map(Math.abs), rate, 0.03); let loud = 0, n = 0; for (const v of body) if (v > 0.004) { loud += v; n++; } loud = loud / Math.max(1, n) || 1;
  const turn = 10 ** (m.db / 20), lift = 10 ** (m.bright / 20) - 1, a = 1 - Math.exp((-2 * Math.PI * 2000) / rate); let low = 0, low2 = 0, h = 0;
  for (let i = 0; i < y.length; i++) {
    low += a * (y[i] - low); low2 += a * (low - low2); const tall = y[i] - low2, noise = chance(i) - h; h += 0.25 * (chance(i) - h);
    const g = clamp((body[i] / loud + 0.05) ** (m.punch - 1), 0.5, 1.8);
    y[i] = (y[i] + lift * tall * 0.8 + m.air * body[i] * 1.6 * noise) * g * turn;
  }
  return Float32Array.from(y);
}
/** The same words without a tone: each 20 ms the shape of the mouth is kept (linear prediction) and filled with breath. */
export function whispered(x, rate, order = 26) {
  const hop = Math.round(0.01 * rate), size = hop * 2, out = new Float64Array(x.length + size), w = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));
  const pre = new Float64Array(x.length); for (let i = 0; i < x.length; i++) pre[i] = x[i] - 0.9 * (x[i - 1] ?? 0);
  const old = new Float64Array(order);
  for (let at = 0; at < x.length; at += hop) {
    const r = new Float64Array(order + 1); for (let l = 0; l <= order; l++) for (let i = l; i < size; i++) r[l] += (pre[at + i] ?? 0) * w[i] * (pre[at + i - l] ?? 0) * w[i - l];
    if (r[0] < 1e-9) continue; r[0] *= 1.0005;
    const a = new Float64Array(order + 1); a[0] = 1; let e = r[0];
    for (let i = 1; i <= order; i++) { let s = r[i]; for (let j = 1; j < i; j++) s += a[j] * r[i - j]; const k = -s / e, b = a.slice(); for (let j = 1; j < i; j++) a[j] = b[j] + k * b[i - j]; a[i] = k; e *= 1 - k * k; }
    for (let j = 1; j <= order; j++) a[j] *= 0.975 ** j; // a softer mouth, or it whistles
    const g = Math.sqrt(e / (size * 0.375)) * 1.9, y = new Float64Array(size); // noise of the same strength through the same mouth
    for (let i = 0; i < size; i++) { let v = g * chance(at * 3 + i); for (let j = 1; j <= order; j++) if (i >= j) v -= a[j] * y[i - j]; y[i] = v; }
    for (let i = 0; i < size; i++) out[at + i] += y[i] * w[i];
  }
  return out.slice(0, x.length);
}
