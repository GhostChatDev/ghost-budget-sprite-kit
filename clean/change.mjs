// Another voice from a recording: the melody is moved beat by beat, the throat made smaller or larger, or the tone taken away. Our own math.
import { bent, sung, whispered } from "../voice/natural/shape.mjs";
import { melody } from "../voice/natural/pitch.mjs";
import { resampled } from "../listen/wav.mjs";
import { high } from "../voice/math/level.mjs";

const PLAIN = { wide: 1, up: 0, drift: 0, tail: 0, shake: 0 };
export const CHANGES = {
  none: { name: "As it is" }, child: { name: "Child", up: 6, wide: 1.2, throat: 1.2 }, deep: { name: "Deep", up: -4, wide: 0.9, throat: 0.88 }, giant: { name: "Giant", up: -7, wide: 0.85, throat: 0.76 },
  mouse: { name: "Mouse", up: 11, wide: 1.3, throat: 1.42 }, robot: { name: "Robot", flat: 120, throat: 1 }, old: { name: "Old", up: 1, wide: 1.15, shake: 0.9, throat: 0.97 }, whisper: { name: "Whisper" }, radio: { name: "Radio" },
};
const PART = 20; // seconds at once: a voice may change within a long recording
function part(x, rate, how) {
  const c = CHANGES[how]; if (how === "whisper") return resampled(Float32Array.from(whispered(resampled(x, rate, 24000), 24000)), 24000, rate).subarray(0, x.length);
  const tune = melody(x, rate); if (!tune.some(Boolean)) return x; return sung(x, rate, tune, c.flat ? tune.map((v) => (v ? c.flat : 0)) : bent(tune, { ...PLAIN, ...c }), c.throat);
}
function radio(x, rate) {
  const { b, a } = high(420, 0.9, rate), k = 1 - Math.exp((-2 * Math.PI * 2600) / rate); let x1 = 0, x2 = 0, y1 = 0, y2 = 0, l = 0, m = 0;
  return x.map((v) => { const y = b[0] * v + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; l += k * (Math.tanh(y * 5) - l); m += k * (l - m); return m * 0.5; });
}
export function changed(x, rate, how, told = () => {}) {
  if (how === "none" || !CHANGES[how]) return x; if (how === "radio") return radio(x, rate);
  const out = new Float32Array(x.length), long = PART * rate, over = Math.round(0.05 * rate);
  for (let at = 0; at < x.length; at += long) { const from = Math.max(0, at - over), y = part(x.slice(from, at + long), rate, how); for (let i = 0; i < y.length && from + i < out.length; i++) { const to = from + i, q = to < at ? (i + 1) / (over + 1) : 1; out[to] = out[to] * (1 - q) + y[i] * q; } told(Math.min(1, (at + long) / x.length)); }
  return out;
}
