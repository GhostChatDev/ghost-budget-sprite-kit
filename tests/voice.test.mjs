// Text to speech without the big model: the math voice, the voices, long texts, the reader of the natural voices and its files.   node --test tests/voice.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FEELINGS } from "../voice/math/feel.mjs";
import { lufs } from "../voice/math/level.mjs";
import { spoken } from "../voice/math/normal.mjs";
import { speak, WAYS } from "../voice/math/speak.mjs";
import { checked, FILES, FIRST, FROM } from "../voice/natural/files.mjs";
import { mixed, naturalVoice, numbersOf, trimmed } from "../voice/natural/model.mjs";
import { read, turned, wordList } from "../voice/natural/reader.mjs";
import { MOST, PIECE, pieces, plan, problemOf, srtOf, talk, wavOf } from "../voice/talk.mjs";
import { GROUPS, STYLES, stylesOf, VOICES, voiceOf } from "../voice/voices.mjs";
import { runToolDirect } from "../mcp/tools.mjs";

const top = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), there = (f) => fs.existsSync(new URL(`../${f}`, import.meta.url));

test("the math voice sounds as it always did, and every feeling is whole and even in loudness", () => {
  const sha = (kind) => createHash("sha1").update(new Uint8Array(speak("Welcome to our shop! Save 25% today. Who wins, and why?", { kind }).wave.buffer)).digest("hex").slice(0, 12);
  assert.deepEqual([sha("her"), sha("him"), sha("robot")], ["703750f36efa", "0709585169eb", "99867f8d05a7"]);
  const line = "One night, she saw a *bright* light. What could it be?";
  for (const kind of Object.keys(WAYS)) for (const feeling of FEELINGS) { const s = speak(line, { kind, feeling }), name = `${kind} ${feeling}`; assert.ok(top(s.wave) <= 0.95, name); assert.ok(Math.abs(lufs(s.wave, s.rate) + 18) < 1.5, name); assert.equal(s.words.map((w) => w.text).join(" "), line.replaceAll("*", "")); }
});

test("numbers, prices, dates and addresses are read as people say them", () => {
  for (const [t, want] of [["$19.99", "nineteen dollars and ninety nine cents"], ["1,250", "one thousand two hundred and fifty"], ["May 3", "may third"], ["9:30pm", "nine thirty =p =m"], ["Dr. Smith", "doctor smith"], ["24/7", "twenty four seven"]]) assert.equal(spoken(t).flatMap((w) => w.say).join(" "), want, t);
});

test("every voice is whole: its group, its picture, its sample, its files, a name of its own", () => {
  assert.equal(VOICES.length, 25); assert.equal(new Set(VOICES.flatMap((v) => [v.id, v.name.toLowerCase()])).size, 25);
  for (const v of VOICES) {
    assert.ok(GROUPS.includes(v.group), v.id); assert.ok(there(`site/assets/heroes/${v.face}.png`), v.face); assert.ok(there(`site/assets/voices/${v.id}.mp3`), v.id);
    if (v.mix) for (const id of Object.keys(v.mix)) { assert.ok(FILES[`${id}.bin`], id); if (v.british) assert.ok(Object.keys(v.mix).some((id) => id[0] === "b"), v.id); }
    else { assert.ok(["high", "size", "pace"].every((k) => Number.isFinite(v.way[k])), v.id); assert.ok(FEELINGS.includes(v.feeling)); }
  }
  assert.ok(GROUPS.every((g) => VOICES.some((v) => v.group === g))); assert.equal(voiceOf("WALTER").id, "walter"); assert.equal(voiceOf("toString"), undefined);
});

test("a long text is cut at sentences, nothing is lost and no piece is too long", () => {
  const long = `${"The fox ran over the hill, and the moon looked on. ".repeat(40)}${"word ".repeat(200)}${"x".repeat(700)}`, cut = pieces(long);
  assert.ok(cut.every((p) => p.length <= PIECE)); assert.equal(cut.join("").replace(/\s/g, ""), long.replace(/\s/g, ""));
  const odd = 'It costs $3.50. "Really?" she said. Visit example.com now... ok'; assert.equal(pieces(odd).join(" "), odd);
});

test("marks in the text change the voice, the feeling and the pause; what is not known is said", () => {
  const { steps, odd } = plan("[Bolt] Beep. [sad] No. [lively] [sad] [pause 2s] [Walter] Hi. [sad] Well. [blue] 你好 fine.\nNew line.");
  assert.deepEqual(steps.map((s) => s.pause ?? `${s.voice.id} ${s.feeling ?? ""} ${s.text}`), ["bolt  Beep.", "bolt sad No.", 2, "walter  Hi.", "walter sad Well.", "walter sad 你好 fine.", 0.55, "walter sad New line."]);
  assert.match(odd.join("|"), /Bolt has no "lively"\|\[blue\] is no voice.*\|only English/);
});

test("rude orders get one plain sentence", () => {
  for (const [order, says] of [[{}, /Write the words/], [{ text: "  " }, /Write the words/], [{ text: "a".repeat(MOST + 1) }, /the most/], [{ text: "hi", voice: "__proto__" }, /no voice/], [{ text: "hi", voice: "Ada", feeling: "lively" }, /Ada can speak/], [{ text: "hi", speed: 9 }, /"speed" goes from 0.5 to 2/], [{ text: "hi", volume: NaN }, /"volume"/], [{ text: "你好" }, /nothing in it/], [{ text: "[pause 2s]" }, /nothing in it/]]) assert.match(problemOf(order), says);
});

test("a dialogue of Instant voices: in order, even, with pauses, as a right WAV file and subtitles", async () => {
  const heard = [], made = await talk({ text: "Hello there! [pause 1s] [Boulder] Who walks here? [Ada] Me.", voice: "Ada", volume: 100 }, { told: (a, b) => heard.push(`${a}/${b}`) });
  assert.deepEqual(made.lines.map((l) => l.voice), ["ada", "boulder", "ada"]); assert.deepEqual(heard, ["1/3", "2/3", "3/3"]);
  assert.ok(made.lines[1].at - made.lines[0].to >= 1); assert.ok(top(made.wave) < 0.99 && Math.abs(lufs(made.wave, made.rate) + 18) < 1.5);
  const wav = wavOf(made.wave, made.rate), view = new DataView(wav.buffer); assert.equal(view.getUint32(24, true), 24000); assert.equal(view.getUint32(40, true), wav.length - 44); assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.match(srtOf(made.lines), /^1\n00:00:00,000 --> 00:00:0\d,\d{3}\nHello there!\n\n2\n/);
  const quick = await talk({ text: "Hello there, my friend.", voice: "Otto", speed: 2 }, {}), slow = await talk({ text: "Hello there, my friend.", voice: "Otto", speed: 0.5 }, {}); assert.ok(quick.seconds * 2 < slow.seconds);
  await assert.rejects(talk({ text: "Hi.", voice: "Ada" }, { stop: () => true }), /Stopped/);
});

const LIST = wordList("the ði\na A\nknight nˈIt\nrecord ɹˈɛkəɹd\nrecord|VERB ɹəkˈɔɹd\napple ˈæpᵊl\nbox bˈɑks\nmake mˈAk\nrun ɹˈʌn\ntry tɹˈI\nstar stˈɑɹ\nlight lˈIt\nlive lˈIv\nhe hi\n");
test("the reader of the natural voices: the list, endings, two ways of one word, and our rules", () => {
  const s = (t) => read(t, LIST).sounds.replace(/\.$/, "");
  assert.equal(s("the apple"), "ði ˈæpᵊl"); assert.equal(s("The knight's box."), "ðə nˈIts bˈɑks"); assert.equal(s("boxes making running tried starlight"), "bˈɑksᵻz mˈAkɪŋ ɹˈʌnɪŋ tɹˈId stˈɑɹlˌIt");
  assert.match(s("to record a record"), /ɹəkˈɔɹd ɐ ɹˈɛkəɹd$/); assert.deepEqual(read("Zorblax the knight", LIST).strange, ["zorblax"]);
  assert.equal(turned("b'Rd"), "bˈɜɹd"); assert.equal(turned("b'VtR"), "bˈʌtəɹ"); assert.equal(turned("g'o", true), "ɡˈQ");
  for (const c of "pbtdkgfvszhmnlrwjCJTDSZNiIeEaAcoUuVR@YWO'") for (const gb of [false, true]) assert.equal(numbersOf(turned(c, gb)).length, [...turned(c, gb)].length, `${c} is known to the model`);
});

test("the speaker: numbers in the right shape, long rows in parts, ends cut, a mix of voices", async () => {
  const runs = [], ort = { Tensor: class { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } }, InferenceSession: { create: async () => ({ outputNames: ["waveform"], run: async (i) => { runs.push(i); return { waveform: { data: Float32Array.from({ length: 24000 }, (_, k) => (k < 8000 || k > 16000 ? 0 : Math.sin(k / 9) * 0.3)) } }; } }) } };
  const numbers = (v) => new Uint8Array(new Float32Array(510 * 256).fill(v).buffer), files = { "kokoro.onnx": new Uint8Array(4), "words-us.txt": new TextEncoder().encode(`apple ${"ˈæpᵊl".repeat(3)}\n`), "one.bin": numbers(1), "two.bin": numbers(4) };
  const v = naturalVoice(ort, async (name) => files[name]), made = await v.speak("apple ".repeat(160), { mix: { one: 2, two: 1 }, pitch: 1.25 });
  assert.ok(runs.length >= 2); for (const r of runs) { assert.ok(r.input_ids.dims[1] <= 502); assert.deepEqual(r.style.dims, [1, 256]); assert.equal(r.style.data[0], 2); assert.ok(Math.abs(r.speed.data[0] - 0.8) < 1e-6); }
  assert.ok(made.wave.every(Number.isFinite) && made.wave.length > 8000 && made.wave.length < 24000 * runs.length);
  assert.equal(trimmed(new Float32Array(500)).length, 0); assert.deepEqual([...mixed([[[0, 4], 1], [[4, 0], 3]])], [3, 1]);
});

test("the files of the natural voices are asked for by an exact commit and checked", async () => {
  assert.match(FROM, /^https:\/\/raw\.githubusercontent\.com\/GhostChatDev\/Comet-Kit\/[0-9a-f]{64}$/); assert.ok(FIRST.every((f) => FILES[f])); for (const [size, sum] of Object.values(FILES)) { assert.ok(size < 100e6); assert.match(sum, /^[0-9a-f]{64}$/); }
  await assert.rejects(checked("ort.mjs", new Uint8Array(FILES["ort.mjs"][0])), /did not arrive whole/);
});

test("make_voice writes a WAV and subtitles, and says plainly what is wrong", async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  try {
    const got = await runToolDirect("make_voice", { text: "Hello! [Bolt] Beep.", voice: "Ada", feeling: "happy" }, { outDir }), said = JSON.parse(got.content[0].text);
    assert.ok(!got.isError); assert.equal(fs.statSync(said.wavPath).size, said.sizeBytes); assert.match(fs.readFileSync(said.srtPath, "utf8"), /Beep\./); assert.deepEqual(said.lines.map((l) => l.voice), ["Ada", "Bolt"]);
    for (const args of [{}, { text: "hi", voice: "Bob" }, { text: "hi", speed: 9 }, { text: "hi", voice: "Ada", feeling: "lively" }, { text: "hi", voice: "Ada", format: "ogg" }, { text: "hi", accent: "welsh" }, { text: "hi", strength: 3 }]) assert.ok((await runToolDirect("make_voice", args, { outDir })).isError);
  } finally { fs.rmSync(outDir, { recursive: true, force: true }); }
});
test("styles fit their voices", () => { for (const v of VOICES) assert.deepEqual(stylesOf(v, FEELINGS), ["auto", ...(v.mix ? Object.keys(STYLES) : []), ...FEELINGS]); });
