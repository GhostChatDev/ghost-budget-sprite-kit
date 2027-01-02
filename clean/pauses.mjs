// Long pauses become short: where nothing is said for longer than `longest` seconds, the middle of the stillness is cut out, with a soft join.
const TICK = 0.01;
export function shorterPauses(x, rate, longest = 0.6) {
  const n = Math.round(rate * TICK), ticks = Math.floor(x.length / n), d = new Float64Array(ticks); for (let t = 0; t < ticks; t++) { let e = 0; for (let i = t * n; i < (t + 1) * n; i++) e += x[i] * x[i]; d[t] = 10 * Math.log10(e / n + 1e-10); }
  const s = [...d].sort((a, b) => a - b), floor = s[Math.floor(ticks * 0.08)] ?? 0, top = s[Math.floor(ticks * 0.95)] ?? 0; if (ticks < 20 || top < -60 || top - floor < 12) return { wave: x, removed: 0, cuts: [] };
  const line = Math.max(floor + 5, top - 32), cuts = []; let from = 0;
  const end = (t) => { const long = (t - from) * TICK; if (long > longest + 0.05) { const keep = longest / 2, edge = from === 0 ? 0 : keep, last = t >= ticks ? 0 : keep; const a = Math.round((from * TICK + edge) * rate), b = Math.round((t * TICK - last) * rate); if (b - a > rate * 0.03) cuts.push([a, Math.min(b, x.length)]); } };
  for (let t = 0; t < ticks; t++) if (d[t] > line && (d[t + 1] > line || d[t + 2] > line)) { end(t); from = t + 1; } // one click alone does not end a pause
  end(ticks); if (!cuts.length) return { wave: x, removed: 0, cuts };
  const gone = cuts.reduce((k, [a, b]) => k + b - a, 0), out = new Float32Array(x.length - gone), soft = Math.round(0.012 * rate); let to = 0, at = 0;
  for (const [a, b] of [...cuts, [x.length, x.length]]) { out.set(x.subarray(at, a), to); to += a - at; if (b < x.length || a < x.length) { const m = Math.min(soft, a - at, x.length - b); for (let i = 0; i < m; i++) { const q = (i + 1) / (m + 1); out[to - m + i] = x[a - m + i] * (1 - q) + (x[b - m + i] ?? 0) * q; } } at = b; }
  return { wave: out, removed: gone / rate, cuts: cuts.map(([a, b]) => [a / rate, b / rate]) };
}
