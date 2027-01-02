// The page Text to speech in a browser, on a phone and a wide screen, with an Instant voice; the big files are never fetched here.   node --test tests/voice_browser.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { chromium, withSite } from "./studio_site.mjs";

test("write, pick, speak, save; and a clear word when the natural voices can not be loaded", { skip: !chromium && "Playwright is not installed", timeout: 120000 }, () => withSite(async (browser, at) => {
  for (const width of [360, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } }), faults = []; page.on("pageerror", (e) => faults.push(e.message));
    await page.goto(at("voice.html"));
    assert.equal(await page.locator("#voices li").count(), 25);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing sticks out");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("button, a.btn, select, summary")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent)), [], "big enough for a thumb");
    await page.click("#go"); assert.match(await page.textContent("#say"), /Write the words/);
    await page.fill("#find", "robot"); assert.deepEqual(await page.locator("#voices strong").allTextContents(), ["Bolt"]);
    await page.click("[aria-label='Keep Bolt as a favourite']"); await page.click("#voices .pick"); await page.fill("#find", "");
    await page.click("text=Favourites"); assert.equal(await page.locator("#voices li").count(), 1);
    await page.fill("#text", "Beep. <b>Hello</b> [pause 1s] world."); assert.ok(await page.isHidden("#accent-row")); assert.ok((await page.locator("#style option").allTextContents()).includes("Whisper")); await page.click("#go"); await page.waitForSelector("#made audio");
    assert.match(await page.textContent("#made"), /Bolt.*<b>Hello/); assert.match(await page.textContent("#say"), /^Done/);
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("text=Save the sound")]); assert.match(file.suggestedFilename(), /^bolt.*\.mp3$/);
    for (const [name, end] of [["WAV", "wav"], ["OGG", "ogg"]]) { await page.click(`#formats >> text=${name}`); assert.equal(await page.isHidden("#quality-row"), end === "wav"); await page.click("#go"); await page.waitForSelector(`#made a[download$=".${end}"]`); assert.ok(Math.abs(await page.locator("#made audio").first().evaluate((a) => new Promise((ok, no) => { a.onerror = () => no(new Error("not playable")); if (a.duration) ok(a.duration); a.onloadedmetadata = () => ok(a.duration); })) - (await page.locator("#made audio").last().evaluate((a) => a.duration))) < 0.3, end); }
    assert.ok((await page.locator("#made audio").first().evaluate((a) => new Promise((ok) => { if (a.duration) ok(a.duration); a.onloadedmetadata = () => ok(a.duration); }))) > 2);
    await page.click("text=All"); await page.click("li[data-id=nora] .pick"); await page.context().setOffline(true); await page.click("#go"); await page.waitForSelector("#say.wrong"); assert.match(await page.textContent("#say"), /could not be loaded/); assert.ok(await page.isEnabled("#go"));
    await page.context().setOffline(false); await page.reload(); assert.equal(await page.textContent("#name"), "Nora"); assert.ok(await page.isVisible("#accent-row")); assert.equal(await page.getAttribute("#formats >> text=OGG", "aria-pressed"), "true"); assert.match(await page.inputValue("#text"), /Hello/);
    assert.deepEqual(faults, []); await page.close();
  }
}));
