// Our own MP3 maker, straight from the standard: one channel, 24000 numbers a second (MPEG-2 Layer III), a fixed size for each moment.
// 32 bands, a cosine transform in each, rounding as fine as the room allows, and the shortest code words. Nothing of it was ever in a library.
import { FILTER, PAIRS } from "./mp3-tables.mjs";

export const MP3_RATE = 24000, KBPS = [32, 48, 64, 80, 96, 128, 160];
const BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], N = 576, SIDE = 9;
const EDGES = [0]; for (const w of [6, 6, 6, 6, 6, 6, 8, 10, 12, 14, 16, 18, 22, 26, 32, 38, 46, 54, 62, 70, 76, 36]) EDGES.push(EDGES.at(-1) + w);
const WINDOW = Float64Array.from({ length: 512 }, (_, i) => ((i <= 256 ? FILTER[i] : FILTER[512 - i] * (((i >> 6) + ((512 - i) >> 6)) % 2 ? -1 : 1)) / 65536 / 32));
const BAND = Float64Array.from({ length: 32 * 64 }, (_, n) => Math.cos(((2 * (n >> 6) + 1) * ((n & 63) - 16) * Math.PI) / 64));
const COSINE = Float64Array.from({ length: 18 * 36 }, (_, n) => { const k = Math.floor(n / 36), i = n % 36; return (Math.sin((Math.PI / 36) * (i + 0.5)) * Math.cos((Math.PI / 72) * (2 * i + 19) * (2 * k + 1))) / 9; });
const WING = [-0.6, -0.535, -0.33, -0.185, -0.095, -0.041, -0.0142, -0.0037].map((c) => [1 / Math.sqrt(1 + c * c), c / Math.sqrt(1 + c * c)]);
const CODES = Object.fromEntries(Object.entries(PAIRS).map(([n, [side, text]]) => { const all = text.split(" "); return [n, { side, long: Uint8Array.from(all, (c) => parseInt(c[0], 36)), code: Uint32Array.from(all, (c) => parseInt(c.slice(1), 36)) }]; }));
const LINBITS = { 16: [1, 2, 3, 4, 6, 8, 10, 13], 24: [4, 5, 6, 7, 8, 9, 11, 13] }, FITS = [[1, [1]], [2, [2, 3]], [3, [5, 6]], [5, [7, 8, 9]], [7, [10, 11, 12]], [15, [13, 15]]];

class Bits {
  constructor(bytes) { this.out = new Uint8Array(bytes); this.at = 0; }
  put(value, count) { for (let i = count - 1; i >= 0; i--, this.at++) if ((value >>> i) & 1) this.out[this.at >> 3] |= 128 >> (this.at & 7); }
}
/** The table that needs the fewest bits for these pairs: [table, its code words, extra bits for big numbers, bits]. */
function cheapest(q, from, to) {
  let top = 0; for (let i = from; i < to; i++) if (q[i] > top) top = q[i];
  if (!top) return [0, null, 0, 0];
  const count = (c, extra) => { let bits = 0; for (let i = from; i < to; i += 2) { const x = Math.min(15, q[i]), y = Math.min(15, q[i + 1]); bits += c.long[x * c.side + y] + (x > 0) + (y > 0) + (x === 15 ? extra : 0) + (y === 15 ? extra : 0); } return bits; };
  let best = null; const tryIt = (n, code, extra) => { const bits = count(CODES[code], extra); if (!best || bits < best[3]) best = [n, CODES[code], extra, bits]; };
  const small = FITS.find(([most]) => top <= most); if (small) for (const n of small[1]) tryIt(n, n, 0);
  if (top > 7) for (const code of [16, 24]) { const k = LINBITS[code].findIndex((b) => top - 15 < 2 ** b); if (k >= 0) tryIt(code + k, code, LINBITS[code][k]); }
  return best;
}
/** How the 576 numbers are written: three parts with a table each, then the small ones by four. */
function layout(q) {
  let end = N; while (end > 0 && !q[end - 1] && !q[end - 2]) end -= 2;
  let small = end; while (small >= 4 && q[small - 1] <= 1 && q[small - 2] <= 1 && q[small - 3] <= 1 && q[small - 4] <= 1) small -= 4;
  const fours = (end - small) / 4, big = small; let bitsSmall = 4 * fours; for (let i = big; i < end; i++) bitsSmall += q[i];
  let bands = 0; while (bands < 22 && EDGES[bands] < big) bands++;
  let best = null; for (const [p, r] of [[0.33, 0.33], [0.25, 0.4], [0.5, 0.25], [0.2, 0.25]]) {
    const r0 = Math.max(1, Math.min(16, Math.round(bands * p))), r1 = Math.max(1, Math.min(8, Math.round(bands * r), 22 - r0)), a = Math.min(big, EDGES[r0]), b = Math.min(big, EDGES[r0 + r1]), parts = [[0, a], [a, b], [b, big]].map(([f, t]) => [f, t, ...cheapest(q, f, t)]), bits = bitsSmall + parts.reduce((n, x) => n + x[5], 0);
    if (!best || bits < best.bits) best = { bits, parts, r0, r1, big, fours };
  }
  return best;
}
/** wave: numbers from -1 to 1, 24000 a second. kbps: the size, thousand bits a second. */
export function mp3Of(wave, kbps = 64) {
  const rate = BITRATES.indexOf(kbps); if (rate < 1) throw new Error(`An MP3 can have ${KBPS.join(", ")} kbps.`);
  const size = (72 * kbps * 1000) / MP3_RATE, room = (size - 4 - SIDE) * 8, moments = Math.ceil((wave.length + 1105) / N), file = new Uint8Array(size * moments);
  const line = new Float64Array(512 + N), old = new Float64Array(N), now = new Float64Array(N), xr = new Float64Array(N), strong = new Float64Array(N), q = new Int32Array(N), y = new Float64Array(64);
  for (let m = 0; m < moments; m++) {
    line.copyWithin(0, N); for (let i = 0; i < N; i++) line[512 + i] = wave[m * N + i] ?? 0;
    for (let s = 0; s < 18; s++) {
      const newest = 512 + s * 32 + 31; y.fill(0); for (let i = 0; i < 512; i++) y[i & 63] += WINDOW[i] * line[newest - i];
      for (let b = 0; b < 32; b++) { let v = 0; for (let i = 0; i < 64; i++) v += BAND[b * 64 + i] * y[i]; now[b * 18 + s] = b & s & 1 ? -v : v; }
    }
    let top = 0;
    for (let b = 0; b < 32; b++) for (let k = 0; k < 18; k++) { let v = 0; for (let i = 0; i < 18; i++) v += COSINE[k * 36 + i] * old[b * 18 + i] + COSINE[k * 36 + 18 + i] * now[b * 18 + i]; xr[b * 18 + k] = v; }
    old.set(now);
    for (let b = 1; b < 32; b++) for (const [i, [cs, ca]] of WING.entries()) { const u = b * 18 - 1 - i, d = b * 18 + i, a = xr[u], c = xr[d]; xr[u] = a * cs + c * ca; xr[d] = c * cs - a * ca; }
    for (let i = 0; i < N; i++) { strong[i] = Math.abs(xr[i]) ** 0.75; if (strong[i] > top) top = strong[i]; }
    // The finest rounding that still has room: found by halving.
    const round = (gain) => { const f = 2 ** ((-3 / 16) * (gain - 210)); if (top * f > 8000) return null; for (let i = 0; i < N; i++) q[i] = Math.floor(strong[i] * f + 0.4054); const l = layout(q); return l.bits <= room ? l : null; };
    let lo = 90, hi = 255; while (lo < hi) { const mid = (lo + hi) >> 1; if (round(mid)) hi = mid; else lo = mid + 1; }
    const l = round(hi), out = new Bits(size);
    out.put(0xfff3, 16); out.put((rate << 4) | 4, 8); out.put(0xc4, 8); // MPEG-2, Layer III, no check sum; 24000; one channel
    out.put(0, 9); out.put(l.bits, 12); out.put(l.big / 2, 9); out.put(hi, 8); out.put(0, 9); out.put(0, 1); for (const p of l.parts) out.put(p[2], 5); out.put(l.r0 - 1, 4); out.put(l.r1 - 1, 3); out.put(0, 1); out.put(1, 1);
    const sign = (i) => { if (q[i]) out.put(xr[i] < 0 ? 1 : 0, 1); };
    for (const [from, to, table, c, extra] of l.parts) if (table) for (let i = from; i < to; i += 2) {
      const x = Math.min(15, q[i]), z = Math.min(15, q[i + 1]), k = x * c.side + z; out.put(c.code[k], c.long[k]);
      if (x === 15 && extra) out.put(q[i] - 15, extra); sign(i); if (z === 15 && extra) out.put(q[i + 1] - 15, extra); sign(i + 1);
    }
    for (let i = l.big, n = 0; n < l.fours; n++, i += 4) { out.put(15 - (q[i] * 8 + q[i + 1] * 4 + q[i + 2] * 2 + q[i + 3]), 4); for (let k = 0; k < 4; k++) sign(i + k); }
    file.set(out.out, m * size);
  }
  return file;
}
