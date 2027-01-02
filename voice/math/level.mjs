// The end of the chain: the right rate, no hum below the voice, an even loudness of about -18 LUFS and no peak over 0.95.
import { INSIDE } from "./wave.mjs";

// Any rate from the inside rate, with a soft (windowed sinc) filter of 24 points.
export function atRate(x, rate) {
  if (rate === INSIDE) return x;
  const n = Math.max(1, Math.round((x.length * rate) / INSIDE)), out = new Float64Array(n), cut = Math.min(1, rate / INSIDE) * 0.96, W = Math.ceil(12 / cut), FINE = 64, table = new Float64Array((2 * W + 1) * FINE + 1);
  for (let i = 0; i < table.length; i++) { const t = i / FINE - W, w = Math.abs(t) >= W ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * t) / W); table[i] = (t === 0 ? cut : Math.sin(Math.PI * cut * t) / (Math.PI * t)) * w; }
  for (let i = 0; i < n; i++) {
    const at = (i * INSIDE) / rate, k0 = Math.floor(at), f = (1 - (at - k0)) * FINE, j = Math.floor(f), q = f - j; let s = 0;
    for (let k = k0 - W + 1, m = j; k <= k0 + W; k++, m += FINE) if (k >= 0 && k < x.length) s += x[k] * (table[m] + (table[m + 1] - table[m]) * q);
    out[i] = s;
  }
  return out;
}

const through = (x, { b, a }) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
export function shelf(f, db, rate) { const g = 10 ** (db / 20), k = Math.tan((Math.PI * f) / rate), q = 0.7071752, h = g ** 0.4996667, a0 = 1 + k / q + k * k; return { b: [(g + (h * k) / q + k * k) / a0, (2 * (k * k - g)) / a0, (g - (h * k) / q + k * k) / a0], a: [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0] }; }
export function high(f, q, rate) { const k = Math.tan((Math.PI * f) / rate), a0 = 1 + k / q + k * k; return { b: [1 / a0, -2 / a0, 1 / a0], a: [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0] }; }

// Loudness as in ITU-R BS.1770: blocks of 0.4 s, the quiet ones don't count.
export function lufs(x, rate) {
  const y = through(through(x, shelf(1681.97, 3.99984, rate)), high(38.135, 0.5003, rate)), sum = new Float64Array(y.length + 1); for (let i = 0; i < y.length; i++) sum[i + 1] = sum[i] + y[i] * y[i];
  const size = Math.min(y.length, Math.round(0.4 * rate)), hop = Math.max(1, Math.round(0.1 * rate)), blocks = []; for (let i = 0; i + size <= y.length; i += hop) blocks.push((sum[i + size] - sum[i]) / size);
  const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), db = (p) => -0.691 + 10 * Math.log10(p + 1e-15), loudOnes = blocks.filter((p) => db(p) > -70), gate = db(mean(loudOnes)) - 10;
  return db(mean(loudOnes.filter((p) => db(p) > gate)));
}
// Turns a wave to the loudness asked for; what would go over the top is turned down for a moment, never cut off.
export function level(x, rate, want = -18, top = 0.93) {
  let y = through(x, high(70, 0.7, rate));
  for (let turn = 0; turn < 2; turn++) {
    const now = lufs(y, rate); if (!Number.isFinite(now) || now < -100) return y.fill(0);
    const gain = 10 ** ((want - now) / 20), ahead = Math.round(0.004 * rate), back = Math.exp(-1 / (0.05 * rate)), need = new Float64Array(y.length + 1).fill(1);
    for (let i = y.length - 1; i >= 0; i--) { const a = Math.abs(y[i] * gain), g = a > top ? top / a : 1; need[i] = Math.min(g, need[i + 1] + 0.5 / ahead); }
    const z = new Float64Array(y.length); let g = 1; for (let i = 0; i < y.length; i++) { g = Math.min(need[i], 1 - (1 - g) * back); z[i] = y[i] * gain * g; } y = z;
  }
  const a = Math.min(y.length >> 1, Math.round(0.005 * rate)); for (let i = 0; i < a; i++) { y[i] *= i / a; y[y.length - 1 - i] *= i / a; }
  return y;
}
