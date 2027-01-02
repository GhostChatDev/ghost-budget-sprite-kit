// Takes a steady noise (fan, hiss, hum, rain) out of a sound. The quietest moments show what the noise is made of; then every frequency
// of every moment is turned down as far as it is noise (Ephraim and Malah 1984, the gain by Wiener). Our own math, no model.
function turns(n) {
  const rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2); let bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size *= 2) { const half = size / 2, step = n / size; for (let at = 0; at < n; at += size) for (let k = 0, t = 0; k < half; k++, t += step) { const a = at + k, b = a + half, c = cos[t], s = -sin[t], xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
  };
}
/** x: one channel. deepest: how many dB the noise may be turned down. -> { wave, noise: how loud it was in dB, or null when there is none } */
export function withoutNoise(x, rate, deepest = 18, told = () => {}) {
  const N = 2 ** Math.round(Math.log2(rate * 0.032)), H = N / 4, B = N / 2 + 1, frames = Math.ceil((x.length + N) / H), turn = turns(N), w = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)), re = new Float64Array(N), im = new Float64Array(N);
  const load = (f) => { const at = f * H - N + H; for (let i = 0; i < N; i++) { re[i] = (x[at + i] ?? 0) * w[i]; im[i] = 0; } };
  const loud = new Float64Array(frames); for (let f = 0; f < frames; f++) { const at = f * H - N + H; let e = 0; for (let i = 0; i < N; i++) { const v = x[at + i] ?? 0; e += v * v; } loud[f] = e / N; }
  // The noise: the quietest tenth of all moments, but not where the sound is switched off.
  const calm = loud.map((_, f) => (loud[f] + (loud[f - 1] ?? loud[f]) + (loud[f + 1] ?? loud[f]) + (loud[f - 2] ?? loud[f]) + (loud[f + 2] ?? loud[f])) / 5), on = [...calm.keys()].filter((f) => calm[f] > 1e-8 && f > 3 && f < frames - 4).sort((a, b) => calm[a] - calm[b]), few = on.slice(0, Math.max(8, Math.floor(on.length / 10)));
  const middle = on.length ? calm[on[Math.floor(on.length * 0.9)]] : 0, floor = few.length ? few.reduce((s, f) => s + calm[f], 0) / few.length : 0;
  const off = calm.reduce((n, v, f) => n + (v <= 1e-8 && f > 3 && f < frames - 4), 0), none = { wave: Float32Array.from(x), noise: null };
  if (few.length < 8 || off > few.length || middle / floor < 2.5) return none; // switched off now and then, or one even sound: nothing tells noise from sound
  const noise = new Float64Array(B), twice = new Float64Array(B); for (const f of few) { load(f); turn(re, im); for (let k = 0; k < B; k++) { const e = re[k] * re[k] + im[k] * im[k]; noise[k] += e / few.length; twice[k] += (e * e) / few.length; } }
  let wild = 0; for (let k = 1; k < B - 1; k++) wild += twice[k] / (noise[k] * noise[k] + 1e-30) / (B - 2);
  if (wild > 4) return none; // a hiss has 2 here, a hum 1; soft speech and rooms full of people far more
  const even = noise.map((v, k) => 1.4 * (v * 2 + (noise[k - 1] ?? v) + (noise[k + 1] ?? v)) / 4 + 1e-12), least = 10 ** (-deepest / 20), before = new Float64Array(B).fill(1), out = new Float32Array(x.length), g = new Float64Array(B);
  for (let f = 0; f < frames; f++) {
    load(f); turn(re, im);
    for (let k = 0; k < B; k++) { const over = (re[k] * re[k] + im[k] * im[k]) / even[k], likely = 0.96 * before[k] + 0.04 * Math.max(0, over - 1), gain = Math.max(least, likely / (1 + likely)); before[k] = gain * gain * over; g[k] = gain; }
    for (let k = 0; k < N; k++) { const q = k < B ? g[k] : g[N - k]; re[k] *= q; im[k] *= -q; } // turned back with the same wheel: the other way round
    turn(re, im); const at = f * H - N + H; for (let i = 0; i < N; i++) if (at + i >= 0 && at + i < out.length) out[at + i] += (re[i] / N) * w[i] / 1.5;
    if (f % 500 === 0) told(f / frames);
  }
  return { wave: out, noise: 10 * Math.log10(floor) };
}
