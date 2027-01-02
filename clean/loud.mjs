// The loudness of a long sound (ITU-R BS.1770) and bringing it to a wished one, in place, so that a phone has room for it.
import { high, shelf } from "../voice/math/level.mjs";
const filter = ({ b, a }) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x) => { const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
const db = (p) => -0.691 + 10 * Math.log10(p + 1e-15);
export function loudnessOf(x, rate) {
  const one = filter(shelf(1681.97, 3.99984, rate)), two = filter(high(38.135, 0.5003, rate)), hop = Math.round(0.1 * rate), tenth = []; let e = 0; for (let i = 0; i < x.length; i++) { const v = two(one(x[i])); e += v * v; if ((i + 1) % hop === 0) { tenth.push(e / hop); e = 0; } } if (!tenth.length) tenth.push(e / Math.max(1, x.length));
  const blocks = tenth.length < 4 ? [tenth.reduce((a, b) => a + b, 0) / tenth.length] : tenth.slice(3).map((_, i) => (tenth[i] + tenth[i + 1] + tenth[i + 2] + tenth[i + 3]) / 4), mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), heard = blocks.filter((p) => db(p) > -70), gate = db(mean(heard)) - 10;
  return db(mean(heard.filter((p) => db(p) > gate)));
}
/** Changes x itself. Peaks are turned down for a moment, never cut off. No rumble below 70 Hz. */
export function toLoudness(x, rate, want = -16, top = 0.93) {
  const low = filter(high(70, 0.7, rate)); for (let i = 0; i < x.length; i++) x[i] = low(x[i]);
  const need = new Float32Array(x.length + 1), ahead = 0.5 / Math.round(0.004 * rate), back = Math.exp(-1 / (0.05 * rate));
  for (let turn = 0; turn < 2; turn++) {
    const now = loudnessOf(x, rate); if (now < -70) return x; const gain = Math.min(32, 10 ** ((want - now) / 20)); need[x.length] = 1;
    for (let i = x.length - 1; i >= 0; i--) { const a = Math.abs(x[i] * gain); need[i] = Math.min(a > top ? top / a : 1, need[i + 1] + ahead); }
    let g = 1; for (let i = 0; i < x.length; i++) { g = Math.min(need[i], 1 - (1 - g) * back); x[i] = Math.max(-top, Math.min(top, x[i] * gain * g)); }
  }
  return x;
}
