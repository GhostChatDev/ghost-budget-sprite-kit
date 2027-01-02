// Speech to text and the sound cleaner, without the big files: captions, WAV reading, the cleaning math, the two AI tools.   node --test tests/sound_in.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runToolDirect } from "../mcp/tools.mjs";
import { changed, CHANGES } from "../clean/change.mjs";
import { clean, problemOf } from "../clean/clean.mjs";
import { loudnessOf, toLoudness } from "../clean/loud.mjs";
import { withoutNoise } from "../clean/noise.mjs";
import { shorterPauses } from "../clean/pauses.mjs";
import { linesOf, srt, textOf, vtt } from "../listen/captions.mjs";
import { FILES } from "../listen/files.mjs";
import { LANGUAGE_CODES, WELL } from "../listen/languages.mjs";
import { readWav, resampled } from "../listen/wav.mjs";
import { left } from "../listen/whisper.mjs";
import { lufs } from "../voice/math/level.mjs";
import { speak } from "../voice/math/speak.mjs";
import { melody, middle } from "../voice/natural/pitch.mjs";
import { wavOf } from "../voice/talk.mjs";

const RATE = 24000, voice = Float32Array.from(speak("I found the letter under the old bridge. Nobody knew it was there.", { kind: "her", rate: RATE, room: 0 }).wave), still = (s) => new Float32Array(Math.round(s * RATE));
const joined = (...l) => { const o = new Float32Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { o.set(x, at); at += x.length; } return o; }, power = (x) => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length + 1e-14), apart = (a, b) => power(a) - power(a.map((v, i) => v - b[i]));
let seed = 7; const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5, hiss = (n, much) => Float32Array.from({ length: n }, (_, i) => much * (chance() * 2 + 0.5 * Math.sin((2 * Math.PI * 100 * i) / RATE)));

test("words become lines people can read", () => {
  const w = (text, at, to) => ({ text, at, to }), lines = linesOf([w(" Hello", 0, 0.4), w(" there.", 0.4, 0.8), w(" How", 0.9, 1), w(" are", 1, 1.1), w(" you?", 1.1, 1.4), w(" Fine", 4, 4.2)]);
  assert.deepEqual(lines.map((l) => l.text), ["Hello there.", "How are you?", "Fine"]); assert.equal(lines[0].to, 0.9, "never over the next"); assert.equal(textOf(lines), "Hello there. How are you?\n\nFine");
  const long = linesOf(Array.from({ length: 60 }, (_, i) => w(" words", i * 0.3, i * 0.3 + 0.3))); assert.ok(long.every((l, i) => l.text.length <= 74 && l.to - l.at <= 6.01 && (!i || l.at >= long[i - 1].to - 1e-9))); assert.equal(long.map((l) => l.text).join(" ").split(" ").length, 60);
  assert.equal(linesOf([w("今日", 0, 0.5), w("は", 0.5, 0.7)])[0].text, "今日は");
  assert.match(srt([{ at: 3661.5, to: 3663, text: "One" }]), /^1\n01:01:01,500 --> 01:01:03,000\nOne\n$/); assert.match(vtt([{ at: 0, to: 1, text: "a < b & c" }]), /^WEBVTT\n\n00:00:00\.000 --> 00:00:01\.000\na &lt; b &amp; c/); assert.deepEqual(linesOf([]), []);
});
test("where the small listener stops early, the rest is heard again", () => {
  const parts = [{ from: 0, to: 32000 }, { from: 48000, to: 96000 }]; assert.deepEqual(left(parts, { at: 1.5, to: 6, text: "night." }), [{ from: 48000, to: 96000 }]); assert.deepEqual(left(parts, { at: 4, to: 4.4, text: "me" }), [{ from: 70400, to: 96000 }]); assert.deepEqual(left(parts, { at: 5.7, to: 6, text: "me" }), []);
});
test("a WAV of any usual kind is read, a torn one is refused in plain words", () => {
  const make = (kind, bits, channels, write) => { const n = 50, b = Buffer.alloc(44 + n * channels * (bits / 8)); b.write("RIFF", 0); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(kind, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(8000, 24); b.writeUInt16LE((channels * bits) / 8, 32); b.writeUInt16LE(bits, 34); b.write("data", 36); b.writeUInt32LE(b.length - 44, 40); for (let i = 0; i < n * channels; i++) write(b, 44 + (i * bits) / 8); return new Uint8Array(b); };
  for (const [k, bits, ch, w] of [[1, 8, 1, (b, p) => b.writeUInt8(192, p)], [1, 16, 2, (b, p) => b.writeInt16LE(16384, p)], [1, 24, 1, (b, p) => b.writeIntLE(4194304, p, 3)], [1, 32, 2, (b, p) => b.writeInt32LE(1073741824, p)], [3, 32, 1, (b, p) => b.writeFloatLE(0.5, p)]]) { const r = readWav(make(k, bits, ch, w)); assert.equal(r.rate, 8000); assert.equal(r.wave.length, 50); assert.ok(r.wave.every((v) => Math.abs(v - 0.5) < 1e-4), `${k} ${bits}`); }
  assert.throws(() => readWav(new Uint8Array(100)), /no WAV/); assert.throws(() => readWav(make(7, 8, 1, () => {})), /can not be read/); assert.throws(() => readWav(wavOf(voice, RATE).slice(0, 44).fill(0, 36)), /no sound/);
  const tone = Float32Array.from({ length: 9600 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000)), low = resampled(tone, 48000, 16000); assert.equal(low.length, 3200); for (let i = 200; i < 3000; i++) assert.ok(Math.abs(low[i] - Math.sin((2 * Math.PI * 440 * i) / 16000)) < 0.01); assert.ok(power(resampled(tone.map((_, i) => Math.sin((2 * Math.PI * 12000 * i) / 48000)), 48000, 16000).slice(100, -100)) < -50, "nothing folds down");
});
test("a steady noise goes, the speech stays; still sounds are left alone", () => {
  const clear = joined(still(0.6), voice, still(0.6)), dirty = clear.map((v, i) => v + hiss(1, 0.006)[0] + 0 * i), r = withoutNoise(dirty, RATE, 18); assert.ok(r.noise !== null);
  const quiet = [0.15 * RATE, 0.45 * RATE]; assert.ok(power(dirty.slice(...quiet)) - power(r.wave.slice(...quiet)) > 15); assert.ok(apart(clear, r.wave) > apart(clear, dirty) + 1, "closer to the clear one than before");
  assert.equal(withoutNoise(clear, RATE).noise, null); assert.ok(apart(clear, withoutNoise(clear, RATE).wave) > 60); assert.equal(withoutNoise(hiss(RATE, 0.1), RATE).noise, null, "noise alone: nothing to tell it from");
});
test("long pauses get short, short ones and the words stay", () => {
  const x = joined(still(1), voice, still(2), voice, still(0.2), voice, still(1.5)), r = shorterPauses(x, RATE, 0.5); assert.ok(r.removed > 2.6 && r.removed < 4, String(r.removed)); assert.equal(x.length - r.wave.length, Math.round(r.removed * RATE));
  assert.ok(Math.abs(r.wave.reduce((s, v) => s + v * v, 0) / x.reduce((s, v) => s + v * v, 0) - 1) < 0.002); assert.equal(shorterPauses(voice, RATE, 2).removed, 0); assert.equal(shorterPauses(still(2), RATE).removed, 0);
});
test("the loudness is measured as the older meter does, and reached without a peak cut off", () => {
  assert.ok(Math.abs(loudnessOf(voice, RATE) - lufs(voice, RATE)) < 0.2); const y = toLoudness(voice.map((v) => v * 0.05), RATE, -16); assert.ok(Math.abs(loudnessOf(y, RATE) + 16) < 1); assert.ok(y.every((v) => Math.abs(v) <= 0.9301));
});
test("another voice: the height moves as its name says, the length stays", () => {
  const high = (x) => middle(melody(x, RATE)), was = high(voice); for (const [v, lo, hi] of [["child", 1.25, 1.6], ["deep", 0.7, 0.87], ["giant", 0.55, 0.75]]) { const q = high(changed(voice, RATE, v)) / was; assert.ok(q > lo && q < hi, `${v} ${q}`); }
  assert.ok(Math.abs(high(changed(voice, RATE, "robot")) - 120) < 4); for (const v of Object.keys(CHANGES)) { const y = changed(voice, RATE, v); assert.ok(Math.abs(y.length - voice.length) <= 2 && y.every(Number.isFinite), v); } assert.equal(changed(still(1), RATE, "child").length, RATE);
});
test("orders are checked, silence and very long sounds are told", () => {
  assert.equal(problemOf({}), null); for (const o of [{ noise: "much" }, { voice: "toString" }, { pause: 9 }, { loudness: -5 }]) assert.ok(problemOf(o)); assert.throws(() => clean(still(1), RATE), /silent/); assert.throws(() => clean(new Float32Array(RATE * 901), RATE), /15 minutes/);
  assert.equal(new Set(LANGUAGE_CODES).size, 99); assert.ok(WELL.every((c) => LANGUAGE_CODES.includes(c))); assert.ok(Object.values(FILES).every(([n, sum]) => n > 1000 && /^[0-9a-f]{64}$/.test(sum)));
});
test("the AI tools: a clean sound from the output folder, and no way out of it", async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "sound-")), run = (name, args) => runToolDirect(name, args, { outDir });
  try {
    fs.writeFileSync(path.join(outDir, "talk.wav"), wavOf(joined(voice, still(2), voice), RATE)); fs.symlinkSync("/etc/hostname", path.join(outDir, "link.wav")); fs.writeFileSync(path.join(outDir, "bad.wav"), "hello");
    const said = JSON.parse((await run("make_clean_sound", { sound: "talk.wav", format: "mp3", voice: "deep" })).content[0].text); assert.match(path.basename(said.mp3Path), /^talk-clean-1\.mp3$/); assert.ok(said.pausesRemovedSeconds > 1); assert.ok(Math.abs(said.loudnessLufs.after + 16) < 1.5);
    for (const sound of ["../talk.wav", "/etc/passwd", "a/b.wav", "link.wav", "bad.wav", "none.wav", "talk.mp3"]) for (const tool of ["make_clean_sound", "make_transcript"]) { const a = await run(tool, { sound }); assert.equal(a.isError, true, `${tool} ${sound}`); assert.ok(a.content[0].text.length < 400); }
    assert.match((await run("make_transcript", {})).content[0].text, /talk\.wav/);
  } finally { fs.rmSync(outDir, { recursive: true, force: true }); }
});
