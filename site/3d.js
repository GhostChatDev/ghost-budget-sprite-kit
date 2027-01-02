// site/3d.html controller: recipes -> 3D, colours, sprite, STL/GLB/PNG downloads and AI prompt.
// cad/ sits beside 3d.html in dist/site, and one level above 3d.html when opened as site/3d.html in the repo.
const CAD_BASE = location.pathname.replace(/\/[^/]*$/, "/").endsWith("/site/") ? "../cad/" : "./cad/";
const { loadManifold } = await import(`${CAD_BASE}shapes.mjs`);
const { buildParts } = await import(`${CAD_BASE}build.mjs`);
const { toStl } = await import(`${CAD_BASE}stl.mjs`);
const { toGlb } = await import(`${CAD_BASE}glb.mjs`);
const { checkPrint } = await import(`${CAD_BASE}check.mjs`);
// Asset root: ./ inside dist/site, or ../ when opened from /site/3d.html in the repo.
const ASSET_ROOT = location.pathname.replace(/\/[^/]*$/, "/").endsWith("/site/") ? "../" : "./";
import { findProblems } from "./recipe-rules.js";
import { createViewer } from "./three-scene.mjs";
import { voxelizeRecipe, makeStripCanvas, colourHex } from "./recipe-voxels.js";
import { makeLightCanvas } from "./recipe-light.js";
import { drawLit } from "./lit.js";

const byId = (id) => document.getElementById(id);
const statusEl = byId("status");
const SWATCHES = ["#b5402f", "#d9822b", "#e8c547", "#5c8f3e", "#3f6fa8", "#7d5ba6", "#ede0c4", "#8b8f94", "#7a5230"];
const VIEW = -0.55; // the side the 3D model is first seen from; both small pictures and the PNG show it too
const SAMPLE_NAMES = ["shed", "tractor", "lighthouse", "barn", "house", "well", "cart", "windmill"];

const SHED = {
  name: "shed", size: [24, 20, 22],
  palette: { red: "#b5402f", slate: "#4d5866", cream: "#ede0c4" },
  parts: [
    { name: "wall", shape: "box", at: [3, 3, 0], size: [18, 14, 10], colour: "red" },
    { name: "roof", shape: "gable", along: "y", at: [1, 1, 10], size: [22, 18, 10], colour: "slate" },
    { name: "doorway", shape: "box", at: [9, 15, 0], size: [6, 2, 8], cut: true },
    { name: "door", shape: "box", at: [9, 15, 0], size: [6, 1, 8], colour: "cream" },
  ],
};

let M = null;
let recipe = structuredClone(SHED);
let parts = [];
let viewer = null;
let selected = null;
const templateRecipes = new Map();

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = isError ? "status error" : "status";
}

function heightCm() {
  const v = Number(byId("height-cm").value);
  return Number.isFinite(v) && v > 0 ? Math.min(40, v) : 8;
}

function freeParts() {
  for (const p of parts) p.solid.delete();
  parts = [];
}

let spriteCache = null;

function spriteArt() {
  if (spriteCache && spriteCache.recipe === recipe) return spriteCache;
  const vox = voxelizeRecipe(recipe);
  const { canvas, meta } = makeStripCanvas(vox);
  const { canvas: light } = makeLightCanvas(vox, recipe);
  spriteCache = { recipe, canvas, light, meta };
  return spriteCache;
}

function renderLitInto(target, turn = VIEW) {
  const { canvas, light, meta } = spriteArt();
  const ctx = target.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.fillStyle = "#eef0e8"; // as behind the 3D model
  ctx.fillRect(0, 0, target.width, target.height);
  // Measure the drawn picture once at a reference scale to find its exact centre offset and fit scale.
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1400;
  drawLit(probe.getContext("2d"), canvas, light, meta, 700, 900, turn, 4, { shadow: false, steps: 128 });
  const im = probe.getContext("2d").getImageData(0, 0, probe.width, probe.height).data;
  let x0 = probe.width, y0 = probe.height, x1 = 0, y1 = 0;
  for (let y = 0; y < probe.height; y += 1) {
    for (let x = 0; x < probe.width; x += 1) {
      if (im[(y * probe.width + x) * 4 + 3]) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < x0) return; // nothing to see
  const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
  const k = Math.min((target.width * 0.8) / bw, (target.height * 0.8) / bh);
  const scale = Math.max(1, Math.round(4 * k * 2) / 2);
  const cx = target.width / 2 - (x0 + x1) / 2 * (scale / 4) + 700 * (scale / 4);
  const cy = target.height / 2 - (y0 + y1) / 2 * (scale / 4) + 900 * (scale / 4);
  drawLit(ctx, canvas, light, meta, cx, cy, turn, scale, { shadow: true, steps: 128 });
}

function drawSpritePane() {
  renderLitInto(byId("mini-sprite"));
}

function renderPartsList() {
  const wrap = byId("parts");
  wrap.textContent = "";
  const seen = new Map();
  for (const p of parts) {
    if (!seen.has(p.name)) seen.set(p.name, []);
    seen.get(p.name).push(p);
  }
  if (!selected || !seen.has(selected)) selected = seen.keys().next().value;
  for (const [name, list] of seen) {
    const row = document.createElement("div");
    row.className = "part-row";
    row.dataset.part = name;
    const head = document.createElement("button");
    head.type = "button";
    head.className = "part-head";
    head.setAttribute("aria-expanded", String(selected === name));
    const left = document.createElement("span");
    left.className = "part-left";
    const sw = document.createElement("span");
    sw.className = "swatch";
    const hex = colourHex(list[0].colour, recipe.palette);
    sw.style.background = hex;
    const label = document.createElement("span");
    label.textContent = name;
    left.append(sw, label);
    const hint = document.createElement("span");
    hint.className = "muted";
    hint.textContent = selected === name ? "Pick colour" : "Tap to change";
    head.append(left, hint);
    head.addEventListener("click", () => { selected = selected === name ? null : name; renderPartsList(); });
    row.append(head);

    if (selected === name) {
      const swatches = document.createElement("div");
      swatches.className = "swatches";
      const all = [...SWATCHES, ...(Object.values(recipe.palette || {}).filter((c) => !SWATCHES.includes(c)))];
      for (const c of [...new Set(all)]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch-btn";
        b.style.background = c;
        b.setAttribute("aria-label", `Set ${name} colour to ${c}`);
        b.dataset.colour = c;
        b.setAttribute("aria-pressed", String(hex.toLowerCase() === c.toLowerCase()));
        b.addEventListener("click", () => applyColour(name, c));
        swatches.append(b);
      }
      const custom = document.createElement("label");
      custom.className = "custom-colour";
      const input = document.createElement("input");
      input.type = "color";
      input.value = hex;
      input.setAttribute("aria-label", `Custom colour for ${name}`);
      input.addEventListener("input", () => applyColour(name, input.value));
      custom.append(input, "Custom");
      swatches.append(custom);
      row.append(swatches);
    }
    wrap.append(row);
  }
}

function applyColour(name, hex) {
  const want = hex.toLowerCase();
  const hexOrName = Object.entries(recipe.palette || {}).find(([, v]) => String(v).toLowerCase() === want)?.[0] || want;
  const next = structuredClone(recipe);
  for (const p of next.parts) if (p.name === name && !p.cut) p.colour = hexOrName;
  recipe = next;
  for (const item of parts) if (item.name === name) item.colour = hexOrName;
  viewer.recolourPart(name, want);
  viewer.frame();
  viewer.snapshot(byId("mini-3d"), VIEW, 0.45);
  renderPartsList();
  drawSpritePane();
  updatePrintInfo();
  byId("recipe-input").value = JSON.stringify(recipe, null, 1);
  setStatus(`${recipe.name}: ${name} colour changed. Tap another part or download.`);
}

function updatePrintInfo() {
  const r = checkPrint(M, parts, { heightCm: heightCm() });
  byId("print-info").textContent = `${r.sizeText} ${r.problems.length ? r.problems.join(" ") : "Ready to print."}`;
}

function loadRecipe(next, label = "", template = null) {
  const problem = findProblems(next)[0];
  if (problem) throw new Error(problem);
  const built = buildParts(M, next);
  if (!built.length) throw new Error("nothing of it can be seen; it needs at least one part that is no cut");
  freeParts();
  recipe = structuredClone(next);
  parts = built;
  for (const chip of byId("templates").children) chip.setAttribute("aria-pressed", String(chip.dataset.template === template));
  viewer.setModel(parts, recipe);
  renderPartsList();
  drawSpritePane();
  viewer.frame();
  viewer.snapshot(byId("mini-3d"), VIEW, 0.45);
  updatePrintInfo();
  byId("recipe-input").value = JSON.stringify(recipe, null, 1);
  setStatus(`${recipe.name} ready${label ? ` (${label})` : ""}: ${parts.length} parts. Drag the model to turn it.`);
}

function saveBytes(bytes, filename, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

byId("dl-stl").addEventListener("click", () => {
  try {
    const { bytes } = toStl(M, parts, { heightCm: heightCm() });
    saveBytes(bytes, `${recipe.name}-${heightCm()}cm.stl`, "model/stl");
    setStatus(`Downloaded ${recipe.name} STL at ${heightCm()} cm tall.`);
  } catch (err) { setStatus(`STL failed: ${err.message}`, true); }
});

byId("dl-glb").addEventListener("click", () => {
  try {
    const bytes = toGlb(parts, { palette: recipe.palette, heightCm: heightCm() });
    saveBytes(bytes, `${recipe.name}.glb`, "model/gltf-binary");
    setStatus(`Downloaded ${recipe.name} GLB with named coloured parts.`);
  } catch (err) { setStatus(`GLB failed: ${err.message}`, true); }
});

byId("dl-png").addEventListener("click", () => {
  const out = document.createElement("canvas");
  out.width = 720; out.height = 720;
  renderLitInto(out);
  out.toBlob((blob) => {
    if (!blob) return setStatus("PNG export failed.", true);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${recipe.name}-sprite.png`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setStatus(`Downloaded ${recipe.name} pixel sprite PNG.`);
  }, "image/png");
});

byId("height-cm").addEventListener("change", () => updatePrintInfo());

let wanted = 0; // the last tap counts, not the slowest file
byId("build-recipe").addEventListener("click", () => {
  wanted += 1;
  try {
    const parsed = JSON.parse(byId("recipe-input").value);
    if (!parsed || !Array.isArray(parsed.size) || parsed.size.length !== 3 || !Array.isArray(parsed.parts)) {
      throw new Error('a recipe needs "size": [w, l, h] and a "parts" list');
    }
    loadRecipe(parsed, "pasted recipe");
  } catch (err) {
    setStatus(`Could not build that recipe: ${err.message}`, true);
  }
});

byId("copy-prompt").addEventListener("click", async () => {
  try {
    const guide = await fetch(`${ASSET_ROOT}RECIPES.md`).then((r) => {
      if (!r.ok) throw new Error(`RECIPES.md HTTP ${r.status}`);
      return r.text();
    });
    const wish = byId("wish-input").value.trim() || "a charming farm building with clear parts";
    const text = `${guide}\n\n---\nWrite ONE recipe in JSON only (no markdown fences) for this wish: ${wish}\n`;
    byId("prompt-preview").hidden = false;
    byId("prompt-preview").textContent = text;
    await navigator.clipboard.writeText(text);
    byId("copy-prompt").textContent = "Copied prompt!";
    setStatus("Prompt copied. Paste it into any AI, then paste the JSON it gives back into the box below.");
    setTimeout(() => { byId("copy-prompt").textContent = "Copy prompt for your AI"; }, 2000);
  } catch (err) {
    byId("prompt-preview").hidden = false;
    setStatus(`Could not copy automatically: ${err.message}. The prompt is selected below.`, true);
    getSelection()?.selectAllChildren(byId("prompt-preview"));
  }
});

async function start() {
  const names = SAMPLE_NAMES;
  const chips = byId("templates");
  templateRecipes.set("starter-shed", structuredClone(SHED));
  names.forEach((name, i) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.dataset.template = name;
    chip.textContent = name[0].toUpperCase() + name.slice(1);
    chip.addEventListener("click", async () => {
      const mine = ++wanted;
      try {
        let r = templateRecipes.get(name);
        if (!r) {
          const res = await fetch(`${ASSET_ROOT}templates/${name}/recipe.json`);
          if (!res.ok) throw new Error(`could not load ${name} recipe`);
          r = await res.json();
          templateRecipes.set(name, r);
        }
        if (mine !== wanted) return;
        loadRecipe(structuredClone(r), i === 0 ? "starter" : "farm template", name);
      } catch (err) { if (mine === wanted) setStatus(err.message, true); }
    });
    chips.append(chip);
  });
  M = await loadManifold();
  viewer = createViewer(byId("stage"));
  let starter = SHED;
  try {
    const res = await fetch(`${ASSET_ROOT}templates/shed/recipe.json`);
    if (res.ok) starter = await res.json();
  } catch {}
  loadRecipe(structuredClone(starter), "starter", "shed");
  window.__recipe3dReady = true;
}

start().catch((err) => {
  setStatus(`The 3D page did not load: ${err.message}`, true);
  console.error(err);
});
