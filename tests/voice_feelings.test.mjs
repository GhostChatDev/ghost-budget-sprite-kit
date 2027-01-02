// Feelings of the natural voices, the words that choose them, and the files: MP3 and OGG of our own making.   node --test tests/voice_feelings.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runToolDirect } from "../mcp/tools.mjs";
import { FEELINGS } from "../voice/math/feel.mjs";
import { speak } from "../voice/math/speak.mjs";
import { mp3Of, KBPS } from "../voice/mp3.mjs";
import { FILTER, PAIRS } from "../voice/mp3-tables.mjs";
import { oggOf } from "../voice/formats.mjs";
import { talksLike } from "../voice/natural/model.mjs";
import { atStrength, feelingOf, MOODS } from "../voice/natural/moods.mjs";
import { beats, melody, middle } from "../voice/natural/pitch.mjs";
import { shaped, sung } from "../voice/natural/shape.mjs";
import { plan, talk } from "../voice/talk.mjs";

const RATE = 24000, line = speak("I found the letter under the old bridge. Nobody knew it was there.", { kind: "her", rate: RATE, room: 0 }).wave, voice = Float32Array.from(line), tune = melody(voice, RATE);
const spread = (t) => { const m = middle(t), l = [...t].filter((v) => v > 0).map((v) => 12 * Math.log2(v / m)); return Math.sqrt(l.reduce((s, v) => s + v * v, 0) / l.length); }, power = (x) => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length);

test("the melody is measured right, also when it glides", () => {
  let p = 0; const glide = Float32Array.from({ length: RATE }, (_, i) => { p += (120 + (180 * i) / RATE) / RATE; let v = 0; for (let h = 1; h < 12; h++) v += Math.sin(2 * Math.PI * h * p) / h; return v * 0.2; }), t = melody(glide, RATE);
  for (const at of [40, 100, 160]) assert.ok(Math.abs(t[at] / (120 + 0.9 * at) - 1) < 0.02, `${at}: ${t[at]}`);
  assert.equal(middle(melody(new Float32Array(RATE), RATE)), 0); assert.ok(beats(voice, RATE, tune).every((b, i, all) => !i || b.at > all[i - 1].at));
});
test("speech that is not changed comes back as it was; a new melody lands where it was asked", () => {
  const same = sung(voice, RATE, tune, tune); let e = 0, d = 0; for (let i = 0; i < voice.length; i++) { e += voice[i] ** 2; d += (voice[i] - same[i]) ** 2; } assert.ok(10 * Math.log10(e / d) > 30);
  const up = melody(Float32Array.from(sung(voice, RATE, tune, tune.map((h) => h * 1.15))), RATE); assert.ok(Math.abs(middle(up) / middle(tune) - 1.15) < 0.03);
});
test("each feeling moves the voice as people do, and keeps its length", () => {
  assert.deepEqual(Object.keys(MOODS), FEELINGS); const got = Object.fromEntries(FEELINGS.map((f) => { const wave = shaped(voice, RATE, MOODS[f]), t = melody(wave, RATE); assert.equal(wave.length, voice.length); assert.ok(wave.every(Number.isFinite), f); return [f, { high: middle(t), wide: spread(t), loud: power(wave), tone: [...t].filter(Boolean).length }]; }));
  const was = { high: middle(tune), wide: spread(tune), loud: power(voice), tone: [...tune].filter(Boolean).length };
  for (const f of ["happy", "excited", "scared"]) assert.ok(got[f].high > was.high * 1.06, f); for (const f of ["sad", "sleepy"]) { assert.ok(got[f].high < was.high * 0.95, f); assert.ok(got[f].wide < was.wide, f); assert.ok(got[f].loud < was.loud, f); }
  assert.ok(got.excited.wide > was.wide); assert.ok(got.angry.loud > was.loud + 1); assert.ok(got.whisper.tone < was.tone * 0.1, "a whisper has no tone");
  assert.equal(shaped(new Float32Array(900), RATE, MOODS.sad).length, 900);
});
test("the strength of a feeling, and another way of talking in the same throat", () => {
  const none = atStrength("sad", 0); assert.deepEqual([none.up, none.pace, none.like[1]], [0, 1, 0]); assert.ok(atStrength("sad", 1.5).up < MOODS.sad.up); assert.equal(atStrength("normal"), null);
  const mix = talksLike(new Float32Array(512).fill(1), new Float32Array(512).fill(3), 0.5); assert.deepEqual([mix[0], mix[127], mix[128], mix[255], mix[256]], [1, 1, 2, 2, 1]);
});
test("auto: the words of a sentence choose the feeling, and plain words stay warm", () => {
  for (const [t, f] of [["She cried all night.", "sad"], ["\"Shh,\" he whispered.", "whisper"], ["How dare you! Get out!", "angry"], ["Wow, we did it!", "excited"], ["Are you a real dragon?", "curious"], ["I am so afraid of the ghost.", "scared"], ["They laughed and smiled.", "happy"], ["Good night, little one.", "sleepy"], ["The box is on the table.", "warm"], ["I am not afraid of you.", "warm"]]) assert.equal(feelingOf(t), f, t);
  const { steps } = plan("The sun was up. Are you there? She cried. She wept. [Bolt] Wow, look!", { voice: "nora", feeling: "auto" }); assert.deepEqual(steps.map((s) => `${s.voice.id} ${s.feeling}`), ["nora warm", "nora curious", "nora sad", "bolt excited"]); assert.equal(steps[2].text, "She cried. She wept.");
});
test("a natural voice is asked with its feeling, strength and accent", async () => {
  const asked = [], natural = async () => ({ speak: async (text, o) => { asked.push(o); return { wave: voice, strange: [] }; } });
  await talk({ text: "Hello. [sad] Oh. [calm] Well.", voice: "Nora", strength: 0.5, accent: "british" }, { natural }); await talk({ text: "Hi.", voice: "Edith" }, { natural }); await talk({ text: "Hi.", voice: "Edith", accent: "american" }, { natural });
  assert.deepEqual(asked.map((o) => [o.feeling, o.british]), [[undefined, true], ["sad", true], [undefined, true], [undefined, true], [undefined, false]]); assert.equal(asked[1].strength, 0.5); assert.equal(asked[2].speed, 0.9);
});
// A small reader of our MP3: head, side information, and that each moment ends where it says.
test("the MP3: right heads, one size for each moment, no moment over its room", () => {
  for (const [side, text] of Object.values(PAIRS)) { const c = text.split(" "); assert.equal(c.length, side * side); assert.ok(Math.abs(c.reduce((n, w) => n + 2 ** -parseInt(w[0], 36), 0) - 1) < 1e-9); } assert.equal(FILTER.length, 257);
  const loud = Float32Array.from({ length: 12000 }, (_, i) => (i % 97 < 48 ? 1 : -1)); // the hardest: square and at the top
  for (const kbps of KBPS) for (const x of [voice, loud, new Float32Array(10)]) { const m = mp3Of(x, kbps), size = 3 * kbps; assert.equal(m.length % size, 0); assert.ok((m.length / size) * 576 >= x.length + 1000); for (let i = 0; i < m.length; i += size) { assert.deepEqual([m[i], m[i + 1], m[i + 3]], [0xff, 0xf3, 0xc4]); const bits = ((m[i + 5] & 127) << 5) | (m[i + 6] >> 3); assert.ok(bits <= (size - 13) * 8); } }
  assert.throws(() => mp3Of(voice, 65), /MP3 can have/);
});
test("the OGG: pages in order, whole packets, the right end", () => {
  const packets = Array.from({ length: 120 }, (_, i) => new Uint8Array(i === 3 ? 510 : 80).fill(i)), o = oggOf(packets, 115000, 312), v = new DataView(o.buffer); let at = 0, n = 0, end = 0, body = 0;
  while (at < o.length) { assert.equal(String.fromCharCode(...o.slice(at, at + 4)), "OggS"); assert.equal(v.getUint32(at + 18, true), n); end = Number(v.getBigInt64(at + 6, true)); const marks = o.slice(at + 27, at + 27 + o[at + 26]), long = marks.reduce((a, b) => a + b, 0); if (n > 1) body += long; at += 27 + marks.length + long; n += 1; }
  assert.equal(n, 5); assert.equal(end, 115312); assert.equal(body, packets.reduce((a, p) => a + p.length, 0));
});
test("make_voice gives an MP3 when asked", async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  try { const said = JSON.parse((await runToolDirect("make_voice", { text: "Wow, look!", voice: "Ada", feeling: "auto", format: "mp3" }, { outDir })).content[0].text); assert.match(said.mp3Path, /\.mp3$/); assert.equal(fs.statSync(said.mp3Path).size, said.sizeBytes); } finally { fs.rmSync(outDir, { recursive: true, force: true }); }
});
