// Where somebody speaks. The speech model only gets those parts: it makes up words when it hears silence or music.
// Sums only, no browser.
import { RATE, WINDOW } from "./mel.mjs";

export const PIECE = 512; // the listener model judges 32 thousandths of a second at a time
                                                // in samples
const s = (x) => Math.round(x * RATE);
const SURE = 0.5, DROP = 0.35, SHORTEST = s(0.25), HOLE = s(0.35), AROUND = s(0.15), MOST = s(WINDOW - 0.5);

// Too quiet to hold a voice at all: then no model is even started.
export function quiet(sound) {
  for (let i = 0; i < sound.length; i += PIECE) {
    let e = 0;
    const end = Math.min(sound.length, i + PIECE);
    for (let j = i; j < end; j++) e += sound[j] * sound[j];
    if (Math.sqrt(e / PIECE) > 0.001) return false; // -60 dB
  }
  return true;
}

// From how sure the listener is, piece by piece, to the parts with speech. A part too long for the speech model is cut where it is stillest.
export function speech(sure, length) {
  const found = [];
  let from = -1, still = -1;
  for (let i = 0; i <= sure.length; i++) {
    const v = i < sure.length ? sure[i] : 0;
    if (v >= SURE) { if (from < 0) from = i; still = -1; }
    else if (from >= 0 && (v < DROP || i === sure.length)) {
      if (still < 0) still = i;
      if ((i - still) * PIECE >= HOLE || i === sure.length) { found.push({ from: from * PIECE, to: still * PIECE }); from = still = -1; }
    }
  }
  const out = [];
  for (const p of found) {
    if (p.to - p.from < SHORTEST) continue;
    const a = Math.max(out.at(-1)?.to ?? 0, p.from - AROUND), b = Math.min(length, p.to + AROUND);
    let at = a;
    while (b - at > MOST) {
      let cut = Math.floor((at + MOST) / PIECE);
      for (let i = cut; i * PIECE > at + MOST * 0.6; i--) if (sure[i] < sure[cut]) cut = i;
      out.push({ from: at, to: cut * PIECE });
      at = cut * PIECE;
    }
    out.push({ from: at, to: b });
  }
  return out;
}

// The parts, packed together into as few rounds of 30 seconds as it takes. Long pauses fall out.
export function rounds(parts) {
  const out = [];
  let full = Infinity;
  for (const p of parts) {
    const n = p.to - p.from;
    if (full + n > MOST) { out.push([]); full = 0; }
    out.at(-1).push(p);
    full += n;
  }
  return out;
}
export function packed(sound, parts) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.to - p.from, 0));
  let at = 0;
  for (const p of parts) { out.set(sound.subarray(p.from, p.to), at); at += p.to - p.from; }
  return out;
}
// Times in the packed sound, as times in the whole one. A word that seems to go on after a pause ended before it.
export function back(from, to, parts) {
  let left = 0;
  for (const p of parts) {
    const n = p.to - p.from, a = from * RATE - left, b = to * RATE - left;
    if (a < n || p === parts.at(-1)) return { at: Math.min(p.to, p.from + a) / RATE, to: (b < n ? p.from + b : Math.max(p.from + Math.min(a, n), p.to - AROUND)) / RATE };
    left += n;
  }
  return { at: from, to };
}
