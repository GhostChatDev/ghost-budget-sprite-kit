// The sound cleaner: noise away, long pauses shorter, one even loudness, and, when wished, another voice. In this order, with what was done as numbers.
import { changed, CHANGES } from "./change.mjs";
import { loudnessOf, toLoudness } from "./loud.mjs";
import { withoutNoise } from "./noise.mjs";
import { shorterPauses } from "./pauses.mjs";

export const NOISE = { off: 0, soft: 10, normal: 18, strong: 30 }, LONGEST = 15 * 60; // seconds
export function problemOf({ noise = "normal", pause, loudness, voice = "none" } = {}) {
  if (!Object.hasOwn(NOISE, noise)) return `"noise" is one of: ${Object.keys(NOISE).join(", ")}.`; if (!Object.hasOwn(CHANGES, voice)) return `"voice" is one of: ${Object.keys(CHANGES).join(", ")}.`;
  if (pause !== undefined && pause !== 0 && !(pause >= 0.2 && pause <= 3)) return 'The longest "pause" is 0.2 to 3 seconds, or 0 to leave all pauses.'; if (loudness !== undefined && loudness !== 0 && !(loudness >= -30 && loudness <= -10)) return '"loudness" is -30 to -10 LUFS, or 0 to leave it.'; return null;
}
/** wave: one channel. noise: off, soft, normal, strong. pause: the longest stillness in seconds, 0 leaves them. loudness in LUFS, 0 leaves it. */
export function clean(wave, rate, { noise = "normal", pause = 0.6, loudness = -16, voice = "none" } = {}, told = () => {}) {
  if (wave.length > LONGEST * rate) throw new Error("This sound is longer than 15 minutes. Please cut it into parts."); if (wave.length < rate * 0.05) throw new Error("This sound is too short.");
  const was = loudnessOf(wave, rate); if (was < -70) throw new Error("This sound is silent."); let x = wave, away = null, cut = { removed: 0, cuts: [] };
  if (NOISE[noise]) { const got = withoutNoise(x, rate, NOISE[noise], (p) => told(p * 0.5)); x = got.wave; away = got.noise; } told(0.5);
  if (pause) { cut = shorterPauses(x, rate, pause); x = cut.wave; } if (voice !== "none") x = changed(x, rate, voice, (p) => told(0.5 + p * 0.4)); told(0.9);
  x = x === wave ? Float32Array.from(wave) : x; if (loudness) toLoudness(x, rate, loudness);
  return { wave: x, rate, seconds: x.length / rate, was: wave.length / rate, loudness: [was, loudnessOf(x, rate)], noise: away, removed: cut.removed, cuts: cut.cuts };
}
