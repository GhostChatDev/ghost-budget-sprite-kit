// The pages Speech to text and Sound cleaner in a browser, on a phone and a wide screen. The listener is never fetched here, unless
// COMET_KIT_VOICES names a folder that has its files: then it listens for real.   node --test tests/sound_in_browser.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium, withSite } from "./studio_site.mjs";
import { speak } from "../voice/math/speak.mjs";
import { wavOf } from "../voice/talk.mjs";

const RATE = 24000, voice = speak("I found the letter under the old bridge.", { kind: "her", rate: RATE }).wave, x = new Float32Array(voice.length * 2 + RATE * 2); x.set(voice); x.set(voice, voice.length + RATE * 2);
const file = { name: "My talk.wav", mimeType: "audio/wav", buffer: Buffer.from(wavOf(x, RATE)) }, have = process.env.COMET_KIT_VOICES, real = have && fs.existsSync(path.join(have, "whisper-decoder.onnx")), skip = !chromium && "Playwright is not installed";
const fits = async (page) => { assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing sticks out"); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("button, a.btn, label.btn, select")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent)), [], "big enough for a thumb"); };
const SIZES = [360, 1280];

test("clean: choose, clean, hear both, save", { skip, timeout: 120000 }, () => withSite((browser, at) => Promise.all(SIZES.map(async (width) => {
  const page = await browser.newPage({ viewport: { width, height: 800 } }), faults = []; page.on("pageerror", (e) => faults.push(e.message)); await page.goto(at("clean.html")); await fits(page);
  await page.click("#go"); assert.match(await page.textContent("#say"), /Choose a sound/); await page.setInputFiles("#in input", { name: "x.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("no sound") }); await page.click("#go"); await page.waitForSelector("#say.wrong"); assert.match(await page.textContent("#say"), /finds no sound/);
  await page.setInputFiles("#in input", file); assert.equal(await page.textContent("[data-name]"), "My talk.wav"); await page.selectOption("#voice", "giant"); await page.click("#go"); await page.waitForSelector("#done:not([hidden])"); await fits(page);
  assert.match(await page.textContent("#facts"), /seconds of pauses were cut out, in 1 place\..*LUFS/); const [got] = await Promise.all([page.waitForEvent("download"), page.click("#save")]); assert.equal(got.suggestedFilename(), "my_talk-clean.mp3");
  assert.ok(await page.locator("#after").evaluate((a) => new Promise((ok) => { if (a.duration) ok(a.duration); a.onloadedmetadata = () => ok(a.duration); })) < x.length / RATE - 1); assert.deepEqual(faults, []); await page.close();
}))));
test("transcript: a clear word when the listener can not be loaded; for real when its files are here", { skip, timeout: 120000 }, () => withSite((browser, at) => Promise.all(SIZES.map(async (width) => {
  const page = await browser.newPage({ viewport: { width, height: 800 } }), faults = []; page.on("pageerror", (e) => faults.push(e.message));
  await page.context().route("https://raw.githubusercontent.com/**", (r) => { const from = real && path.join(have, path.basename(new URL(r.request().url()).pathname)); return from && fs.existsSync(from) ? r.fulfill({ body: fs.readFileSync(from), headers: { "access-control-allow-origin": "*" } }) : r.abort(); });
  await page.goto(at("transcript.html")); await fits(page); assert.equal(await page.locator("#language option").count(), 19); await page.click("#go"); assert.match(await page.textContent("#say"), /Choose a sound/); await page.setInputFiles("#in input", file); await page.click("#go");
  if (!real) { await page.waitForSelector("#say.wrong"); assert.match(await page.textContent("#say"), /listener could not be loaded/); assert.ok(await page.isEnabled("#go")); } else {
    await page.waitForSelector("#done:not([hidden])", { timeout: 90000 }); await fits(page); assert.match(await page.locator(".lines textarea").first().inputValue(), /letter under the old bridge/i); assert.match(await page.textContent("#say"), /in English/);
    await page.locator(".lines textarea").first().fill("My own words."); const [got] = await Promise.all([page.waitForEvent("download"), page.click("[data-save=srt]")]); assert.equal(got.suggestedFilename(), "my_talk.srt"); assert.match(fs.readFileSync(await got.path(), "utf8"), /^1\n00:00:0.*\nMy own words\./); if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `transcript-${width}.png`), fullPage: true });
  }
  assert.deepEqual(faults, []); await page.close();
}))));
