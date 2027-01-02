// Browser check of dist/site/3d.html at 390 and 1280 px wide:
// zero console/page errors, zero external network requests, no sideways scroll,
// per-part colour change, finger-turn, STL/GLB/PNG downloads and AI prompt copy.
const { chromium } = require("playwright");
const fs = require("fs");
const http = require("http");
const path = require("path");

const root = path.join(__dirname, "..");
const site = path.join(root, "dist", "site");
const outDir = process.argv[2] || path.join(root, "build", "shots");
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".md": "text/markdown; charset=utf-8",
  ".wasm": "application/wasm",
};
fs.mkdirSync(outDir, { recursive: true });

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "3d.html";
  const file = path.join(site, p);
  if (!file.startsWith(site) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
});

const failures = [];
const ok = (cond, label) => { if (!cond) failures.push(label); console.log(`${cond ? "ok  " : "FAIL"} ${label}`); };

async function runWidth(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 1000 },
    deviceScaleFactor: width === 390 ? 2 : 1,
    hasTouch: width === 390,
    isMobile: width === 390,
    acceptDownloads: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  const errors = [], external = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1:") && !r.url().startsWith("blob:") && !r.url().startsWith("data:")) external.push(r.url()); });

  await page.goto(`http://127.0.0.1:${server.address().port}/3d.html`);
  await page.waitForFunction(() => window.__recipe3dReady === true, null, { timeout: 30000 });

  const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
  ok(over <= 0, `3d ${width}: no sideways scrolling (over by ${over}px)`);

  const pressed = () => page.locator("#templates .chip[aria-pressed=true]").allTextContents();
  ok((await pressed()).join() === "Shed", `3d ${width}: the open template is marked (${await pressed()})`);
  const gap = await page.evaluate(() => { const [a, b] = [...document.querySelectorAll(".top-grid > .card")].map((c) => c.getBoundingClientRect()); return Math.max(b.top - a.bottom, b.left - a.right); });
  ok(gap >= 8, `3d ${width}: room between the two cards (${gap}px)`);

  // Turn with pointer drag changes the canvas pixels.
  const before = await page.locator("#stage").screenshot();
  const box = await page.locator("#stage").boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const after = await page.locator("#stage").screenshot();
  ok(!before.equals(after), `3d ${width}: dragging turns the 3D model`);

  // Pick roof -> red: roof's swatch changes and only roof changes.
  const wallHexBefore = await page.locator('.part-row[data-part="wall"] .swatch').evaluate((el) => getComputedStyle(el).backgroundColor);
  const roofHexBefore = await page.locator('.part-row[data-part="roof"] .swatch').evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.locator('.part-row[data-part="roof"] .part-head').click();
  await page.locator('.part-row[data-part="roof"] .swatch-btn[data-colour="#b5402f"]').click();
  await page.locator('.part-row[data-part="wall"] .part-head').click(); // collapse/open wall so roof swatch text is fresh
  const roofHexAfter = await page.locator('.part-row[data-part="roof"] .swatch').evaluate((el) => getComputedStyle(el).backgroundColor);
  const wallHexAfter = await page.locator('.part-row[data-part="wall"] .swatch').evaluate((el) => getComputedStyle(el).backgroundColor);
  ok(roofHexBefore !== roofHexAfter, `3d ${width}: roof colour changed (${roofHexBefore} -> ${roofHexAfter})`);
  ok(wallHexBefore === wallHexAfter, `3d ${width}: wall colour unchanged when roof changes`);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, `3d_${width}.png`), fullPage: true });

  for (const [id, ext] of [["#dl-stl", ".stl"], ["#dl-glb", ".glb"], ["#dl-png", ".png"]]) {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.click(id)]);
    const target = path.join(outDir, dl.suggestedFilename());
    await dl.saveAs(target);
    const stat = fs.statSync(target);
    ok(path.extname(dl.suggestedFilename()) === ext && stat.size > 100, `3d ${width}: download ${dl.suggestedFilename()} works (${stat.size} bytes)`);
  }

  await page.fill("#wish-input", "a tiny windmill with a blue roof");
  await page.click("#copy-prompt");
  await page.waitForFunction(() => document.getElementById("copy-prompt").textContent.includes("Copied"), null, { timeout: 5000 });
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(clip.includes("A recipe is JSON") && clip.includes("a tiny windmill with a blue roof"), `3d ${width}: Copy prompt copies RECIPES.md guide plus wish (${clip.length} chars)`);

  // Paste a custom recipe and build it.
  const custom = { name: "tiny-tower", size: [16, 16, 20], palette: { blue: "#3f6fa8" }, parts: [{ name: "tower", shape: "cylinder", at: [4, 4, 0], size: [8, 8, 18], colour: "blue" }] };
  await page.fill("#recipe-input", JSON.stringify(custom));
  await page.click("#build-recipe");
  await page.waitForFunction(() => document.getElementById("status").textContent.includes("tiny-tower ready"), null, { timeout: 10000 });
  ok((await page.locator(".part-row").count()) === 1, `3d ${width}: pasted recipe builds`);

  ok((await pressed()).length === 0, `3d ${width}: no template is marked for a pasted recipe`);

  // The two small pictures: one even background, and both from the same side (front red, back blue).
  const two = { name: "two-ends", size: [10, 30, 10], palette: { red: "#d02020", blue: "#2040d0" }, parts: [{ name: "front", shape: "box", at: [1, 15, 0], size: [8, 14, 8], colour: "red" }, { name: "back", shape: "box", at: [1, 1, 0], size: [8, 14, 8], colour: "blue" }] };
  await page.fill("#recipe-input", JSON.stringify(two));
  await page.click("#build-recipe");
  await page.waitForFunction(() => document.getElementById("status").textContent.includes("two-ends ready"), null, { timeout: 10000 });
  const panes = await page.evaluate(() => ["mini-3d", "mini-sprite"].map((id) => {
    const c = document.getElementById(id), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, mean = { red: [0, 0], blue: [0, 0] };
    for (let i = 0; i < d.length; i += 4) { const name = d[i] > d[i + 2] + 60 ? "red" : d[i + 2] > d[i] + 60 ? "blue" : null; if (name) { mean[name][0] += (i / 4) % c.width; mean[name][1] += 1; } }
    const dot = (x, y) => [...d.slice((y * c.width + x) * 4, (y * c.width + x) * 4 + 3)].join(), edge = c.width - 3;
    return { backs: [...new Set([dot(2, 2), dot(edge, 2), dot(16, 16), dot(210, 4), dot(210, 24), dot(12, 100)])], frontIsRight: mean.red[0] / mean.red[1] > mean.blue[0] / mean.blue[1] };
  }));
  ok(panes.every((p) => p.backs.length === 1) && panes[0].backs[0] === panes[1].backs[0], `3d ${width}: one even background in both small pictures (${panes.map((p) => p.backs.join(" / ")).join(" | ")})`);
  ok(panes[0].frontIsRight === panes[1].frontIsRight, `3d ${width}: both small pictures show the same side`);

  const overAfter = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
  ok(overAfter <= 0, `3d ${width}: still no sideways scroll after interactions`);
  ok(external.length === 0, `3d ${width}: nothing loaded from other websites (${external.join(", ") || "none"})`);
  ok(errors.length === 0, `3d ${width}: zero console/page errors (${errors.join(" | ") || "none"})`);
  await context.close();
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch();
  try {
    await runWidth(browser, 390);
    await runWidth(browser, 1280);
  } catch (e) {
    failures.push(String(e));
  }
  await browser.close();
  server.close();
  if (failures.length) { console.log("3D PAGE: FAIL\n" + failures.join("\n")); process.exit(1); }
  console.log("3D PAGE: PASS");
})();
