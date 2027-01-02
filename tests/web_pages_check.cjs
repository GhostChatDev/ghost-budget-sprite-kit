// Opens the web pages at 390 and 1280 px wide and fails on any console error,
// sideways scroll, a sprite that opens as a speck, or a builder that does not build.
//   python3 tools/make_site.py && node tests/web_pages_check.cjs [folder that stands in for cdn.jsdelivr.net] [folder for pictures]
// Needs playwright. Without the first folder the pages use the real jsDelivr.
const { chromium } = require("playwright");
const fs = require("fs");
const http = require("http");
const path = require("path");

const [cdn, shots] = process.argv.slice(2);
const root = path.join(__dirname, "..");
const site = path.join(root, "dist", "site");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm" };
const typeOf = (file) => TYPES[path.extname(file)] || "application/octet-stream";
const LONG = `Could not read ${"a_very_long_name_without_spaces_".repeat(8)}.png`;

const server = http.createServer((req, res) => {
  const file = path.join(site, new URL(req.url, "http://x").pathname);
  if (!file.startsWith(site) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": typeOf(file) }).end(fs.readFileSync(file));
});

const failures = [];
const ok = (good, text) => { if (!good) failures.push(text); console.log(`${good ? "ok  " : "FAIL"} ${text}`); };
const textOf = (page) => page.locator("#status").textContent();

async function open(context, width, url) {
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(`${url} ${width}: ${e}`));
  page.on("console", (m) => { if (m.type() === "error") failures.push(`${url} ${width}: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${server.address().port}/${url}`);
  return page;
}

async function checkWidth(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
  if (cdn) {
    await context.route("https://cdn.jsdelivr.net/**", (route) => {
      const file = path.join(cdn, new URL(route.request().url()).pathname);
      return fs.existsSync(file)
        ? route.fulfill({ body: fs.readFileSync(file), contentType: typeOf(file), headers: { "access-control-allow-origin": "*" } })
        : route.fulfill({ status: 404 });
    });
  }
  const finish = async (page, name, box = "status") => {
    if (shots) await page.screenshot({ path: path.join(shots, `${name}_${width}.png`), fullPage: true });
    // A long error must wrap inside the page, not run out of it.
    const cut = await page.evaluate(([long, box]) => {
      const status = document.getElementById(box);
      status.textContent = long;
      return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, status.getBoundingClientRect().right) - innerWidth;
    }, [LONG, box]);
    ok(cut <= 0, `${name} ${width}: a long error stays on the page (${Math.round(cut)} px over)`);
    await page.close();
  };

  // The classic sprite viewer now lives at sprites.html; index.html is the Comet Kit start page.
  const view = async () => {
    const page = await open(context, width, "sprites.html");
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Loaded"));
    const scale = await page.locator("#scale-label").textContent();
    ok(parseInt(scale, 10) >= 4, `sprites ${width}: opens at ${scale}`);
    await finish(page, "sprites");
  };
  const phaser = async () => {
    const page = await open(context, width, "phaser.html");
    await page.waitForFunction(() => /Loaded|Failed/.test(document.getElementById("status").textContent));
    const text = await textOf(page);
    ok(/^Loaded.*\(([4-6])x/.test(text), `phaser ${width}: ${text}`);
    await finish(page, "phaser");
  };
  const build = async () => {
    const page = await open(context, width, "build.html");
    await page.click("#load-btn");
    await page.waitForFunction(() => /ready|error/.test(document.getElementById("status").className + document.getElementById("load-btn").textContent), null, { timeout: 120000 });
    ok((await textOf(page)).startsWith("Builder ready"), `build ${width}: ${await textOf(page)}`);
    await page.setInputFiles("#sheet-input", path.join(root, "art", "rover_views.png"));
    await page.click("#build-btn:not([disabled])");
    await page.waitForFunction(() => /Done|refused|rror/.test(document.getElementById("status").textContent), null, { timeout: 60000 });
    ok((await textOf(page)).startsWith("Done"), `build ${width}: ${await textOf(page)}`);
    ok(/16 slices of 11×14/.test(await page.locator("#summary").textContent()), `build ${width}: the rover strip has its size`);
    await finish(page, "build");
  };
  const gallery = async () => {
    const page = await open(context, width, "gallery.html");
    await page.waitForFunction(() => /things|not load/.test(document.getElementById("status").textContent));
    ok((await page.locator(".card").count()) === 67, `gallery ${width}: ${await textOf(page)}`);
    await page.fill("#search", "water");
    const watery = await page.locator(".card:visible strong").allTextContents();
    ok(["Well", "Stone well", "Rowboat", "Fountain with blue water", "Water trough for horses"].every((t) => watery.includes(t)), `gallery ${width}: the search finds the wet things: ${watery.join(", ")}`);
    await page.locator(".card:visible").first().click();
    await page.waitForTimeout(300);
    const box = await page.locator("#box").boundingBox();
    ok(box.x >= 0 && box.x + box.width <= width, `gallery ${width}: the opened thing fits the page`);
    if (shots) await page.screenshot({ path: path.join(shots, `gallery_open_${width}.png`) });
    ok((await page.locator("#prompt").textContent()).startsWith("A round grey stone well"), `gallery ${width}: the prompt shows`);
    ok(await page.locator("#recipe").isVisible(), `gallery ${width}: the recipe can be downloaded`);
    await page.click("#hear");
    await page.waitForFunction(() => Number(document.getElementById("hear").dataset.seconds) > 0);
    ok(true, `gallery ${width}: the well's sound plays`);
    await page.click("#copy");
    const copied = await page.waitForFunction(() => /Copied|Selected/.test(document.getElementById("copy").textContent), null, { timeout: 5000, polling: 50 })
      .then(() => true, () => false); // copying answers a moment after the click, and the word stays for two seconds: looked for by the clock, as a page beside nineteen others may not be drawn that often
    ok(copied, `gallery ${width}: the prompt can be copied`);
    await page.click("#close");
    await page.locator(".card:visible").last().click();
    ok(!(await page.locator("#copy").isVisible()), `gallery ${width}: no copy button without a prompt`);
    await page.click("#close");
    await page.fill("#search", "wizard");
    await page.locator(".card:visible").click();
    await page.waitForFunction(() => document.getElementById("box").open);
    ok((await page.locator("#about").textContent()).includes("voxels"), `gallery ${width}: a template made from words opens and turns`);
    ok((await page.locator("#png").getAttribute("href")).startsWith("data:image/png"), `gallery ${width}: its strip can be downloaded`);
    await page.click("#close");
    await page.fill("#search", "");
    await finish(page, "gallery");
  };
  const farm = async () => {
    const page = await open(context, width, "farm.html?turn=20");
    await page.waitForFunction(() => /things|not load/.test(document.getElementById("status").textContent));
    ok(/^41 things/.test(await textOf(page)), `farm ${width}: ${await textOf(page)}`);
    const robot = () => page.locator("#view").getAttribute("data-robot");
    await page.waitForFunction(() => document.getElementById("view").dataset.robot);
    const from = await robot();
    const box = await page.locator("#view").boundingBox();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.72);
    const walked = (old) => page.waitForFunction((o) => {
      const [[x, y], [a, b]] = [document.getElementById("view").dataset.robot.split(","), o.split(",")];
      return Math.hypot(x - a, y - b) > 8;
    }, old, { timeout: 20000 }).then(() => true, () => false);
    ok(await walked(from), `farm ${width}: a tap on the grass makes the robot walk there`);
    await page.click("#closer");
    const mid = await robot();
    await page.keyboard.down("ArrowRight");
    ok(await walked(mid), `farm ${width}: the arrow keys walk`);
    await page.keyboard.up("ArrowRight");
    await finish(page, "farm");
  };
  const parts = async () => {
    const page = await open(context, width, "parts.html");
    await page.waitForFunction(() => /^Ready|error/.test(document.getElementById("status").textContent + document.getElementById("status").className), null, { timeout: 60000 });
    ok((await textOf(page)).startsWith("Ready"), `parts ${width}: ${await textOf(page)}`);
    const size = () => page.locator("#size").textContent();
    ok((await size()).startsWith("60 x 30 x 30 mm"), `parts ${width}: the example's size: ${await size()}`);
    await page.fill("#p-width", "70");
    await page.locator("#p-width").dispatchEvent("change");
    await page.waitForFunction(() => document.getElementById("size").textContent.startsWith("70 x"));
    ok(true, `parts ${width}: a named size makes it 10 mm longer`);
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#dl-step")]);
    ok(fs.readFileSync(await download.path(), "utf8").startsWith("ISO-10303-21;"), `parts ${width}: the STEP file downloads`);
    await page.fill("#answer", "Here: {\"kind\":\"part\",\"name\":\"ring\",\"parts\":[{\"name\":\"r\",\"shape\":\"tube\",\"d\":20,\"inner\":10,\"h\":5}]} enjoy");
    await page.click("#use");
    await page.waitForFunction(() => document.getElementById("size").textContent.startsWith("20 x 20 x 5"));
    ok(true, `parts ${width}: a pasted answer builds`);
    await page.fill("#words", "an L bracket 80 x 50 x 5 mm with 4 M4 holes, blue");
    await page.press("#words", "Enter");
    await page.waitForFunction(() => document.getElementById("size").textContent.startsWith("80 x 50 x 50"));
    ok(true, `parts ${width}: a sentence builds a part`);
    await page.fill("#words", "a dragon");
    await page.click("#make");
    await page.waitForFunction(() => /^Say which part/.test(document.getElementById("heard").textContent));
    ok((await size()).startsWith("80 x 50"), `parts ${width}: words that are no part are answered and the last part stays`);
    await finish(page, "parts");
  };
  const pixel = async () => {
    const page = await open(context, width, "pixel.html");
    await page.waitForFunction(() => /one cell is/.test(document.getElementById("turn-status").textContent), null, { timeout: 60000 });
    const drawn = () => page.locator("#draw-status").textContent();
    ok((await drawn()).startsWith("72 x 23 px"), `pixel ${width}: the example draws: ${await drawn()}`);
    ok((await page.locator("#thing option").count()) === 11, `pixel ${width}: the 11 things can be turned`);
    await page.selectOption("#directions", "8");
    await page.waitForFunction(() => /one cell is/.test(document.getElementById("turn-status").textContent) && document.getElementById("turn-png").download.includes("8way"));
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#turn-png")]);
    ok(fs.readFileSync(await download.path()).subarray(1, 4).toString() === "PNG", `pixel ${width}: the 8 direction sheet downloads`);
    await page.fill("#answer", "{\"kind\":\"pixel\",\"name\":\"dot\",\"size\":[8,8],\"parts\":[{\"name\":\"a\",\"shape\":\"rect\",\"at\":[2,2],\"size\":[4,4],\"colour\":\"#3f6fa8\"}]}");
    await page.click("#use");
    ok((await drawn()).startsWith("8 x 8 px"), `pixel ${width}: a pasted answer draws`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(wide <= 0, `pixel ${width}: no sideways scroll`);
    if (shots) await page.screenshot({ path: path.join(shots, `pixel_${width}.png`), fullPage: true });
    await page.close();
  };
  // The character library: the Studio's button leads there, a picked person shows, moves and saves. The sculpted steps are closed.
  const people = async () => {
    const page = await open(context, width, "studio.html#sculpt");
    ok(await page.locator("#wish").isVisible() && (await page.locator("#sculpt").count()) === 0, `people ${width}: the sculpted steps are not opened by any address`);
    await Promise.all([page.waitForURL(/library\.html/), page.click("#to-library")]);
    const says = (re) => page.waitForFunction((r) => new RegExp(r).test(document.getElementById("said")?.textContent || ""), re, { timeout: 60000 });
    await says("Viking: .* triangles");
    ok((await page.locator(".card-one").count()) >= 5, `people ${width}: the shelves are full`);
    await page.click('.card-one[data-id="elf"]');
    await says("Elf ranger: ");
    await page.click('[data-move="walk"]');
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
    ok(fs.readFileSync(await download.path()).subarray(0, 4).toString() === "glTF", `people ${width}: a character saves as a GLB`);
    ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `people ${width}: no sideways scroll`);
    if (shots) await page.screenshot({ path: path.join(shots, `people_${width}.png`), fullPage: true });
    await finish(page, "people", "said");
  };
  // Things: every look turns in 3D and saves as a GLB.
  const things = async () => {
    const page = await open(context, width, "things.html");
    const says = (re) => page.waitForFunction((r) => new RegExp(r).test(document.getElementById("said")?.textContent || ""), re, { timeout: 60000 });
    await says("Chair, toy: .* KB");
    ok((await page.locator("#things .card-one").count()) === 10 && await page.locator("#view").isVisible(), `things ${width}: ten things, and the toy chair in 3D`);
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
    ok(fs.readFileSync(await download.path()).subarray(0, 4).toString() === "glTF", `things ${width}: a thing saves as a GLB`);
    const names = { anime: "anime", paint: "paint brush", pixel: "pixel", smooth: "smooth", blocks: "blocks", clay: "clay", paper: "paper craft", candy: "candy", crayon: "crayon", felt: "felt" };
    for (const [look, name] of Object.entries(names)) {
      await page.click(`[data-look="${look}"]`);
      await says(`^Chair, ${name}: \\d+ KB`);
      ok(await page.locator("#save").isVisible() && await page.locator("#view").isVisible() && await page.getAttribute("#save", "href") === `./things/chair-${look}.glb`, `things ${width}: ${look} turns in 3D and saves`);
    }
    await page.click('[data-thing="shop"]');
    await page.click('[data-look="low"]');
    await says("Shop, low poly: .* KB");
    ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `things ${width}: no sideways scroll`);
    if (shots) await page.screenshot({ path: path.join(shots, `things_${width}.png`), fullPage: true });
    await finish(page, "things", "said");
  };
  const studio = async () => {
    const page = await open(context, width, "studio.html");
    const status = (start) => page.waitForFunction((s) => document.getElementById("status").textContent.startsWith(s), start, { timeout: 60000 });
    await status("3D thing ready");
    ok(true, `studio ${width}: a thing shows`);
    await page.click("#add");
    await page.click("#ask summary"); // the steps for your own AI are folded
    const paste = async (recipe, ready) => {
      await page.fill("#answer", JSON.stringify(recipe));
      await page.click("#use");
      await status(ready);
      await page.click("#add");
    };
    await paste({ kind: "pixel", name: "dot", size: [8, 8], parts: [{ name: "a", shape: "rect", at: [2, 2], size: [4, 4], colour: "#3f6fa8" }] }, "Pixel art ready");
    await paste({ kind: "part", name: "ring", parts: [{ name: "r", shape: "tube", d: 20, inner: 10, h: 5 }] }, "Machine part ready");
    await paste({ kind: "coin" }, "Sound ready");
    ok(await page.locator("#audio").isVisible(), `studio ${width}: a sound has a player`);
    await page.fill("#answer", "{\"kind\":\"part\",\"name\":\"x\",\"parts\":[]}");
    await page.click("#use");
    await status("the recipe needs");
    ok(true, `studio ${width}: a wrong answer is explained`);
    ok((await page.locator("#list li").count()) === 4, `studio ${width}: four things in the pack`);
    await page.reload();
    await status("3D thing ready");
    ok((await page.locator("#list li").count()) === 4, `studio ${width}: the pack is still there after a reload`);
    await page.click("#download");
    await status("Your pack is ready");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#zip")]);
    const zip = fs.readFileSync(await download.path());
    ok(zip.subarray(0, 2).toString() === "PK" && zip.includes("project.godot") && zip.includes("items/ring/ring.step"), `studio ${width}: the pack downloads (${zip.length} bytes)`);
    if (shots) await page.screenshot({ path: path.join(shots, `studio_${width}.png`), fullPage: true });
    await finish(page, "studio");
  };
  const workshop = async () => {
    const page = await open(context, width, "workshop.html");
    await page.waitForFunction(() => window.__workshopReady === true, null, { timeout: 60000 });
    ok((await textOf(page)).startsWith("Knight is ready"), `workshop ${width}: ${await textOf(page)}`);
    await finish(page, "workshop");
  };
  await Promise.all([view(), phaser(), build(), gallery(), farm(), parts(), pixel(), studio(), workshop(), things()]);
  const painted = async () => {
    const page = await open(context, width, "painted.html"), status = (text) => page.waitForFunction((t) => document.getElementById("status").textContent === t, text, { timeout: 60000 });
    await status("Baker, stand");
    await page.fill("#words", "a ninja with a green scarf");
    await page.click("#say button");
    await status("Ninja, stand");
    await page.click("#moves [data-value=walk]");
    await status("Ninja, walk");
    ok(true, `painted ${width}: words paint a person and they walk`);
    await finish(page, "painted");
  };
  await painted();
  await people(); // alone: it keeps three processors busy
}

(async () => {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch();
  try {
    await Promise.all([390, 1280].map((width) => checkWidth(browser, width)));
  } catch (err) {
    failures.push(String(err));
  }
  await browser.close();
  server.close();
  failures.forEach((f) => console.log(`FAIL ${f}`));
  console.log(failures.length ? "WEB PAGES: FAIL" : "WEB PAGES: PASS");
  process.exit(failures.length ? 1 : 0);
})();
