// The melody of a voice, measured: how high it is at each moment, and where each beat of the throat lies. Sums only.
export const HOP = 0.005; // seconds between two looks

/** How high the voice is every 5 ms, in Hz; 0 where there is no tone (s, f, stillness). */
export function melody(x, rate, low = 65, top = 520) {
  const by = Math.max(1, Math.round(rate / 8000)), r = rate / by, n = Math.floor(x.length / by), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < by; k++) s += x[i * by + k]; y[i] = s / by; }
  const a = Math.floor(r / top), b = Math.ceil(r / low), W = Math.round(0.032 * r), frames = Math.floor(x.length / rate / HOP) + 1, out = new Float32Array(frames), fit = new Float32Array(b + 2);
  for (let f = 0; f < frames; f++) {
    const at = Math.round(f * HOP * r) - ((W + b) >> 1); if (at < 0 || at + W + b + 1 >= n) continue;
    let e0 = 0; for (let i = 0; i < W; i++) e0 += y[at + i] ** 2; if (e0 / W < 2e-6) continue;
    let e1 = 0; for (let i = 0; i < W; i++) e1 += y[at + a - 1 + i] ** 2;
    let most = 0;
    for (let lag = a - 1; lag <= b + 1; lag++) {
      let s = 0; for (let i = 0; i < W; i++) s += y[at + i] * y[at + lag + i];
      fit[lag] = s / Math.sqrt(e0 * e1 + 1e-12); if (lag >= a && lag <= b && fit[lag] > most) most = fit[lag];
      e1 += y[at + lag + W] ** 2 - y[at + lag] ** 2;
    }
    if (most < 0.6) continue;
    for (let lag = a; lag <= b; lag++) if (fit[lag] >= 0.88 * most && fit[lag] >= fit[lag - 1] && fit[lag] >= fit[lag + 1]) { // the first good one: a longer one is the same tone, an octave down
      const d = fit[lag - 1] - 2 * fit[lag] + fit[lag + 1]; out[f] = r / (lag + (d ? (0.5 * (fit[lag - 1] - fit[lag + 1])) / d : 0)); break;
    }
  }
  const calm = out.slice(); // a single wild value goes: the middle one of five
  for (let f = 2; f < frames - 2; f++) { const near = [out[f - 2], out[f - 1], out[f], out[f + 1], out[f + 2]].filter((v) => v > 0).sort((p, q) => p - q); calm[f] = near.length < 3 ? 0 : near[near.length >> 1]; }
  return calm;
}
export const middle = (list) => { const l = Array.from(list).filter((v) => v > 0).sort((p, q) => p - q); return l.length ? l[l.length >> 1] : 0; };

/** Where each beat of the throat lies, in samples: { at, long (to the next), tone }. Without a tone: every 5 ms. */
export function beats(x, rate, tune) {
  const out = [], f0 = (t) => tune[Math.min(tune.length - 1, Math.round(t / rate / HOP))] ?? 0;
  const peak = (from, to) => { let b = Math.max(0, Math.round(from)), e = Math.min(x.length - 1, Math.round(to)), k = b; for (let i = b; i <= e; i++) if (x[i] * sign > x[k] * sign) k = i; return k; };
  let up = 0, down = 0; for (let i = 0; i < x.length; i++) { if (x[i] > 0) up += x[i] ** 4; else down += x[i] ** 4; } const sign = up >= down ? 1 : -1; // the side with the sharper peaks
  for (let t = 0, tone = false; t < x.length;) {
    const hz = f0(t);
    if (!hz) { out.push({ at: Math.round(t), long: HOP * rate, tone: false }); t += HOP * rate; tone = false; continue; }
    const long = rate / hz, at = tone ? peak(t - long * 0.2, t + long * 0.2) : peak(t, t + long), last = out.at(-1);
    if (last && at - last.at < long * 0.4) { t += long * 0.5; tone = false; continue; }
    out.push({ at, long, tone: true }); t = at + long; tone = true;
  }
  return out;
}
