// What the speech model looks at: the sound as a picture of 80 pitches by 3000 moments (30 seconds), on the scale it was
// trained with. Sums only, no browser.
export const RATE = 16000, WINDOW = 30, PITCHES = 80, MOMENTS = 3000;
const SIZE = 400, HOP = 160, BINS = SIZE / 2 + 1;

// How much each of the 201 measured frequencies counts for each pitch: triangles, even up to 1000 Hz, then ever wider.
const hz = (m) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp((m - 15) * (Math.log(6.4) / 27)));
const MAX = 15 + Math.log(8) / (Math.log(6.4) / 27);
const filters = Array.from({ length: PITCHES }, (_, p) => {
  const [a, b, c] = [p, p + 1, p + 2].map((i) => hz((i * MAX) / (PITCHES + 1))), f = new Float32Array(BINS);
  for (let k = 0; k < BINS; k++) { const h = (k * RATE) / SIZE; f[k] = (Math.max(0, Math.min((h - a) / (b - a), (c - h) / (c - b))) * 2) / (c - a); }
  const from = f.findIndex((v) => v > 0);
  let to = BINS - 1;
  while (!f[to]) to--;
  return { from, to, f };
});
const hann = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const COS = Float64Array.from({ length: SIZE }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE)), SIN = Float64Array.from({ length: SIZE }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));

// The frequencies in `n` numbers, every `step`th from `at`: halved while that goes, then summed up plainly (25).
function parts(x, at, step, n, re, im, o) {
  if (n % 2) {
    for (let k = 0; k < n; k++) {
      let r = 0, i = 0;
      for (let j = 0; j < n; j++) { const a = ((j * k) % n) * step, v = x[at + j * step]; r += v * COS[a]; i -= v * SIN[a]; }
      re[o + k] = r; im[o + k] = i;
    }
    return;
  }
  const h = n / 2;
  parts(x, at, step * 2, h, re, im, o);
  parts(x, at + step, step * 2, h, re, im, o + h);
  for (let k = 0; k < h; k++) {
    const c = COS[k * step], s = SIN[k * step], r = re[o + h + k] * c + im[o + h + k] * s, i = im[o + h + k] * c - re[o + h + k] * s;
    re[o + h + k] = re[o + k] - r; im[o + h + k] = im[o + k] - i;
    re[o + k] += r; im[o + k] += i;
  }
}

// Up to 30 seconds of sound; what is missing counts as silence.
export function mel(sound) {
  const out = new Float32Array(PITCHES * MOMENTS).fill(-10), x = new Float64Array(SIZE), re = new Float64Array(SIZE), im = new Float64Array(SIZE), power = new Float64Array(BINS);
  const all = RATE * WINDOW, heard = (i) => { const j = i < 0 ? -i : i >= all ? 2 * all - 2 - i : i; return j < sound.length ? sound[j] : 0; };
  let top = -10;
  for (let m = 0; m < MOMENTS && m * HOP - SIZE / 2 < sound.length; m++) {
    for (let i = 0; i < SIZE; i++) x[i] = heard(m * HOP - SIZE / 2 + i) * hann[i];
    parts(x, 0, 1, SIZE, re, im, 0);
    for (let k = 0; k < BINS; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let p = 0; p < PITCHES; p++) {
      const { from, to, f } = filters[p];
      let v = 0;
      for (let k = from; k <= to; k++) v += f[k] * power[k];
      top = Math.max(top, out[p * MOMENTS + m] = Math.log10(Math.max(v, 1e-10)));
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], top - 8) + 4) / 4;
  return out;
}
