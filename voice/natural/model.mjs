// Opens the voice model (Kokoro) and lets it speak. The same in the page's worker and in Node: it gets the engine and a way to fetch files.
import { atRate } from "../math/level.mjs";
import { INSIDE } from "../math/wave.mjs";
import { atStrength } from "./moods.mjs";
import { read, wordList } from "./reader.mjs";
import { shaped } from "./shape.mjs";

export const RATE = 24000, MOST = 500; // letters of sound in one go
const ROW = 256;
// The model's own numbers for its letters (config.json of Kokoro-82M).
const LETTERS = { ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10, "\"": 11, "(": 12, ")": 13, "“": 14, "”": 15, " ": 16, "A": 24, "I": 25, "O": 31, "Q": 33, "S": 35, "T": 36, "W": 39, "Y": 41, "ᵊ": 42, "a": 43, "b": 44, "c": 45, "d": 46, "e": 47, "f": 48, "h": 50, "i": 51, "j": 52, "k": 53, "l": 54, "m": 55, "n": 56, "o": 57, "p": 58, "q": 59, "r": 60, "s": 61, "t": 62, "u": 63, "v": 64, "w": 65, "x": 66, "y": 67, "z": 68, "ɐ": 70, "ɑ": 69, "ɒ": 71, "æ": 72, "ɔ": 76, "ð": 81, "ə": 83, "ɛ": 86, "ɜ": 87, "ɡ": 92, "ɪ": 102, "ŋ": 112, "ɹ": 123, "ɾ": 125, "ʃ": 131, "ʊ": 135, "ʌ": 138, "ʒ": 147, "θ": 119, "ʤ": 82, "ʧ": 133, "ˈ": 156, "ˌ": 157, "ː": 158, "ᵻ": 177 };
export const numbersOf = (sounds) => [...sounds].map((c) => LETTERS[c]).filter((n) => n !== undefined);

/** Several voices in one: each number is the mean of theirs, by their share. So we make voices that the model never learned. */
export function mixed(parts) {
  const all = parts.reduce((n, [, share]) => n + share, 0), out = new Float32Array(parts[0][0].length);
  for (const [numbers, share] of parts) for (let i = 0; i < out.length; i++) out[i] += (numbers[i] * share) / all;
  return out;
}
/** The same throat, with a part of another voice's way of talking: in each row the first half is the sound, the second half the melody and the pace. */
export function talksLike(own, other, share) { const out = own.slice(); for (let i = 0; i < out.length; i++) if (i % ROW >= ROW / 2) out[i] += (other[i] - own[i]) * share; return out; }
/** Cuts the stillness off both ends; the pauses are ours to set. */
export function trimmed(x, still = 0.006, keep = Math.round(0.06 * RATE)) {
  let a = 0, b = x.length; while (a < b && Math.abs(x[a]) < still) a++; while (b > a && Math.abs(x[b - 1]) < still) b--;
  return a === x.length ? x.slice(0, 0) : x.slice(Math.max(0, a - keep), Math.min(x.length, b + keep));
}

/** Every voice equally loud where it speaks; the feeling makes it louder or softer after that. */
export function even(x, want = 0.1) { let e = 0, n = 0; for (const v of x) if (Math.abs(v) > 0.003) { e += v * v; n++; } const g = n ? Math.min(12, want / Math.sqrt(e / n)) : 1; return x.map((v) => v * g); }

/** ort: the engine. file(name): the bytes of one of the files in list.json. */
export function naturalVoice(ort, file) {
  const once = new Map(), get = (key, make) => { if (!once.has(key)) once.set(key, make().catch((e) => { once.delete(key); throw e; })); return once.get(key); };
  const list = (british) => get(`words${british}`, async () => wordList(new TextDecoder().decode(await file(british ? "words-gb.txt" : "words-us.txt"))));
  const model = () => get("model", async () => ort.InferenceSession.create(await file("kokoro.onnx"), { executionProviders: ["wasm"], logSeverityLevel: 3 }));
  const numbers = (id) => get(id, async () => { const b = await file(`${id}.bin`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); });
  const voice = (mix) => get(JSON.stringify(mix), async () => mixed(await Promise.all(Object.entries(mix).map(async ([id, share]) => [await numbers(id), share]))));
  const run = async (ids, style, speed) => {
    const row = Math.min(ids.length, style.length / ROW - 1) * ROW, s = await model();
    const out = await s.run({ input_ids: new ort.Tensor("int64", BigInt64Array.from([0, ...ids, 0], BigInt), [1, ids.length + 2]), style: new ort.Tensor("float32", style.slice(row, row + ROW), [1, ROW]), speed: new ort.Tensor("float32", [speed], [1]) });
    return Float32Array.from(out[s.outputNames[0]].data);
  };
  return {
    /** text: a sentence or two. mix: { voice: share }. A higher pitch is a smaller throat: spoken slower, then played faster. feeling: one of moods.mjs, and how strong. */
    async speak(text, { mix, british = false, speed = 1, pitch = 1, feeling, strength = 1 }) {
      const mood = feeling ? atStrength(feeling, strength) : null; if (mood) speed *= mood.pace;
      const { sounds, strange } = read(text, await list(british), british), ids = numbersOf(mood?.loud ? sounds.replace(/\.(?=\s|$)/g, "!") : sounds), own = await voice(mix), style = mood?.like ? talksLike(own, await numbers(mood.like[0]), mood.like[1]) : own, pace = Math.min(2, Math.max(0.5, speed / pitch));
      if (!ids.some((n) => n > 16)) return { wave: new Float32Array(0), strange };
      const parts = []; for (let at = 0; at < ids.length;) { let to = Math.min(ids.length, at + MOST); if (to < ids.length) { const gap = ids.lastIndexOf(16, to); if (gap > at) to = gap; } parts.push(await run(ids.slice(at, to), style, pace)); at = to; }
      const whole = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { whole.set(p, at); at += p.length; }
      const wave = trimmed(whole); const high = even(pitch === 1 ? wave : Float32Array.from(atRate(wave, INSIDE / pitch))); return { wave: mood ? shaped(high, RATE, mood) : high, strange };
    },
  };
}
