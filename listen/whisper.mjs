// Writes down what is said, with the Whisper model. Works the same in the browser and in Node: it gets the opened models.

import { looks, path } from "./align.mjs";
import { MOMENTS, mel, PITCHES, RATE } from "./mel.mjs";
import { back, packed, PIECE, quiet, rounds, speech } from "./speech.mjs";
import { END, FIRST_LANGUAGE, keep, LANGUAGES, NEVER, NO_SPEECH, NO_TIMES, SPACE, START, WRITE, Words } from "./tokens.mjs";

const LAYERS = 4, HEADS = 6, WIDE = 64, MOST = 220;
const ALIGN = [[2, 2], [3, 0], [3, 2], [3, 3], [3, 4], [3, 5]]; // the heads that follow the sound in this model
// Real speech, also with loud music, stays far from these; what the model makes up for noise and music is past one of them.
const UNSURE = -1, NOBODY = 0.5;

// How sure the listener is that somebody speaks, for each piece.
async function listen(m, sound) {
  const s = await m.listener(), out = new Float32Array(Math.ceil(sound.length / PIECE)), sr = new m.Tensor("int64", BigInt64Array.of(BigInt(RATE)), []);
  let state = new m.Tensor("float32", new Float32Array(256), [2, 1, 128]);
  const x = new Float32Array(64 + PIECE); // with the end of the piece before
  for (let i = 0; i < out.length; i++) {
    x.copyWithin(0, PIECE);
    x.fill(0, 64);
    x.set(sound.subarray(i * PIECE, (i + 1) * PIECE), 64);
    const r = await s.run({ input: new m.Tensor("float32", x, [1, x.length]), state, sr });
    out[i] = (r.output.data)[0];
    state = r.stateN;
  }
  return out;
}

const past = (m) => Object.fromEntries(Array.from({ length: LAYERS }, (_, l) => ["decoder.key", "decoder.value", "encoder.key", "encoder.value"].map((n) => [`past_key_values.${l}.${n}`, new m.Tensor("float32", new Float32Array(0), [1, HEADS, 0, WIDE])])).flat());
const ask = (m, tokens, heard, old) => ({
  input_ids: new m.Tensor("int64", BigInt64Array.from(tokens, BigInt), [1, tokens.length]), encoder_hidden_states: heard,
  use_cache_branch: new m.Tensor("bool", Uint8Array.of(old ? 1 : 0), [1]), ...(old ?? past(m)),
});
// The log of how likely each number is.
function likely(x) {
  let top = -Infinity, sum = 0;
  for (const v of x) top = Math.max(top, v);
  for (const v of x) sum += Math.exp(v - top);
  return x.map((v) => v - top - Math.log(sum));
}
const best = (x) => { let b = 0; for (let i = 1; i < x.length; i++) if (x[i] > x[b]) b = i; return b; };

// The most likely words, one token after the other.
async function write(m, d, heard, head, stop) {
  const mine = d.outputNames.filter((n) => /^present\..*decoder/.test(n)), tokens = [];
  let r = await d.run(ask(m, head, heard, null), ["logits", ...d.outputNames.filter((n) => n.startsWith("present."))]), sum = 0;
  const old = {};
  const take = (names) => { for (const n of names) old[n.replace("present", "past_key_values")] = r[n]; };
  take(d.outputNames.filter((n) => n.startsWith("present.")));
  for (;;) {
    stop();
    const all = r.logits.data, x = all.slice(all.length - r.logits.dims[2]);
    for (const t of NEVER) x[t] = -Infinity;
    if (!tokens.length) x[SPACE] = x[END] = -Infinity;
    x.fill(-Infinity, END + 1);
    const p = likely(x), t = best(p);
    sum += p[t];
    if (t === END || tokens.length >= MOST) break;
    tokens.push(t);
    if (keep(tokens) < tokens.length) break;
    r = await d.run(ask(m, [t], heard, old), ["logits", ...mine]);
    take(mine);
  }
  return { tokens, sure: sum / (tokens.length + 1) };
}

// When each token starts and ends, in seconds of this round.
async function when(m, d, heard, head, tokens, seconds) {
  const all = [...head, ...tokens, END], names = [...new Set(ALIGN.map(([l]) => `cross_attentions.${l}`))], r = await d.run(ask(m, all, heard, null), names);
  const wide = heard.dims[1], moments = Math.min(wide, Math.max(1, Math.ceil(seconds * 50))), rows = tokens.length + 1, from = head.length - 1;
  const heads = ALIGN.map(([l, h]) => {
    const a = r[`cross_attentions.${l}`].data, out = new Float32Array(rows * moments);
    for (let t = 0; t < rows; t++) { const o = (h * all.length + from + t) * wide; out.set(a.subarray(o, o + moments), t * moments); }
    return out;
  });
  return path(looks(heads, rows, moments), rows, moments).map((x) => x / 50);
}

const LEFT = 0.9; // seconds of speech worth a second look
/** What of the parts comes after the last word. A word is never longer than about a second, so one that seems to go on ended before. */
export function left(parts, last) { const end = Math.round(Math.min(last.to, last.at + 0.5 + 0.06 * last.text.trim().length) * RATE); return parts.filter((p) => p.to > end).map((p) => ({ from: Math.max(p.from, end), to: p.to })); }

export async function hear(m, sound, onPart = () => {}, stop = () => {}, wanted = -1, told = {}) {
  if (quiet(sound)) return [];
  const parts = speech(await listen(m, sound), sound.length);
  onPart(0.1);
  if (!parts.length) return [];
  const all = rounds(parts), enc = await m.encoder(), out = [], heard = [];
  const long = (r) => r.reduce((n, p) => n + p.to - p.from, 0) / RATE;
  for (const r of all) {
    stop();
    heard.push((await enc.run({ input_features: new m.Tensor("float32", mel(packed(sound, r)), [1, PITCHES, MOMENTS]) })).last_hidden_state);
    onPart(0.1 + (0.5 * heard.length) / all.length);
  }
  // One language for the whole sound: each round votes, a longer one more.
  const dec = await m.decoder(), words = await m.words(), votes = new Float64Array(LANGUAGES), nobody = [];
  for (const [i, h] of heard.entries()) {
    const p = likely((await dec.run(ask(m, [START], h, null), ["logits"])).logits.data);
    nobody.push(Math.exp(p[NO_SPEECH]));
    for (let l = 0; l < LANGUAGES; l++) votes[l] += p[FIRST_LANGUAGE + l] * long(all[i]);
  }
  told.language = wanted >= 0 ? wanted : best(votes); const language = FIRST_LANGUAGE + told.language, head = [START, language, WRITE, NO_TIMES];
  const one = async (r, h, sure) => {
    const w = await write(m, dec, h, head, stop), tokens = w.tokens.slice(0, keep(w.tokens));
    if (!tokens.length || w.sure <= UNSURE || !sure) return null;
    const start = await when(m, dec, h, head, tokens, long(r));
    return words.split(tokens, language).map((x) => ({ ...back(start[x.from], start[x.to], r), text: x.text }));
  };
  for (const [i, h] of heard.entries()) {
    stop();
    let found = await one(all[i], h, nobody[i] < NOBODY);
    // The small model sometimes stops before the speech does: then it listens again from there.
    for (let r = all[i], turn = 0; found?.length && turn < 6; turn++) {
      out.push(...found); r = left(r, found.at(-1)); if (long(r) < LEFT) { found = null; break; }
      stop(); const again = (await enc.run({ input_features: new m.Tensor("float32", mel(packed(sound, r)), [1, PITCHES, MOMENTS]) })).last_hidden_state, p = likely((await dec.run(ask(m, [START], again, null), ["logits"])).logits.data);
      found = await one(r, again, Math.exp(p[NO_SPEECH]) < NOBODY);
    }
    onPart(0.6 + (0.4 * (i + 1)) / heard.length);
  }
  return out;
}
