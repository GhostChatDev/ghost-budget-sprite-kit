/**
 * Interactive canvas viewer controller for site/index.html.
 */
import { draw } from "./stack.js";

const SAMPLES = ["courier_bot", "pine_tree", "stone_well", "rowboat", "lamp_post", "rover"];
const params = new URLSearchParams(window.location.search);
const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const stage = document.getElementById("stage");
const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");
const sampleSelect = document.getElementById("sample-select");
const scaleRange = document.getElementById("scale-range");
const scaleLabel = document.getElementById("scale-label");
const spinBtn = document.getElementById("spin-btn");
const outlineBtn = document.getElementById("outline-btn");
const walkBtn = document.getElementById("walk-btn");
const dlStrip = document.getElementById("dl-strip");
const dlJson = document.getElementById("dl-json");
const phaserLink = document.getElementById("phaser-link");
const hudAngle = document.getElementById("hud-angle");
const hudInfo = document.getElementById("hud-info");
const statusEl = document.getElementById("status");

const initialSample = SAMPLES.includes(params.get("sample")) ? params.get("sample") : "courier_bot";
const hasTurnParam = params.has("turn") && Number.isFinite(Number(params.get("turn")));
const initialScale = Number.isFinite(Number(params.get("scale")))
  ? Math.min(8, Math.max(1, Math.round(Number(params.get("scale")))))
  : 6;

const state = {
  sample: initialSample,
  turn: hasTurnParam ? (Number(params.get("turn")) * Math.PI) / 180 : -0.6,
  scale: initialScale,
  spin: !hasTurnParam && !reducedMotion,
  outline: false,
  playFrames: !reducedMotion,
  meta: null,
  img: null,
  animTime: 0,
  frame: 0,
  dragging: false,
  lastX: 0,
  lastTs: performance.now(),
};

sampleSelect.value = state.sample;
scaleRange.value = String(state.scale);
scaleLabel.textContent = `${state.scale}x`;
spinBtn.setAttribute("aria-pressed", String(state.spin));
outlineBtn.setAttribute("aria-pressed", String(state.outline));
walkBtn.setAttribute("aria-pressed", String(state.playFrames));

function artBase(name) {
  return `./art/${name}_strip`;
}

function updateLinks() {
  const base = artBase(state.sample);
  dlStrip.href = `${base}.png`;
  dlStrip.download = `${state.sample}_strip.png`;
  dlJson.href = `${base}.json`;
  dlJson.download = `${state.sample}_strip.json`;
  const deg = Math.round((state.turn * 180) / Math.PI);
  phaserLink.href = `./phaser.html?sample=${encodeURIComponent(state.sample)}&scale=${state.scale}&turn=${deg}`;
}

function resizeCanvas() {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

async function loadSample(name) {
  state.sample = name;
  state.meta = null;
  state.img = null;
  state.animTime = 0;
  state.frame = 0;
  statusEl.className = "status";
  statusEl.textContent = `Loading ${name}...`;
  updateLinks();
  try {
    const base = artBase(name);
    const metaResp = await fetch(`${base}.json`);
    if (!metaResp.ok) throw new Error(`HTTP ${metaResp.status} loading metadata`);
    const meta = await metaResp.json();
    const img = new Image();
    img.src = `${base}.png`;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Could not load strip image"));
    });
    state.meta = meta;
    state.img = img;
    const frames = Math.max(1, Number(meta.frames || 1));
    walkBtn.disabled = frames <= 1;
    hudInfo.textContent = `${meta.slice_w}x${meta.slice_h} · ${meta.count} slices · ${frames} frame${frames > 1 ? "s" : ""}`;
    statusEl.textContent = `Loaded ${name} (${meta.strip_w}x${meta.strip_h} px strip).`;
  } catch (err) {
    statusEl.className = "status error";
    statusEl.textContent = `Failed to load ${name}: ${err.message}`;
    hudInfo.textContent = "Error";
  }
}

function render(now) {
  const dt = Math.min(0.05, Math.max(0, (now - state.lastTs) / 1000));
  state.lastTs = now;
  resizeCanvas();

  if (state.spin) {
    state.turn += dt * 1.1;
  }
  if (state.meta && state.playFrames && Number(state.meta.frames || 1) > 1) {
    const fps = Math.max(0.1, Number(state.meta.fps || 6));
    const count = Number(state.meta.frames);
    state.animTime += dt;
    state.frame = Math.floor(state.animTime * fps) % count;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (state.meta && state.img) {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const drawScale = state.scale * dpr;
    const stackH = (state.meta.count - 1) * Number(state.meta.spacing ?? 1) * drawScale;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2 + stackH * 0.48;
    draw(ctx, state.img, state.meta, cx, cy, state.turn, drawScale, {
      frame: state.frame,
      outline: state.outline,
    });
  }

  const deg = Math.round(((state.turn * 180) / Math.PI) % 360);
  hudAngle.textContent = `${deg < 0 ? deg + 360 : deg} deg`;
  requestAnimationFrame(render);
}

sampleSelect.addEventListener("change", () => loadSample(sampleSelect.value));
scaleRange.addEventListener("input", () => {
  state.scale = Math.min(8, Math.max(1, Math.round(Number(scaleRange.value))));
  scaleLabel.textContent = `${state.scale}x`;
  updateLinks();
});
spinBtn.addEventListener("click", () => {
  state.spin = !state.spin;
  spinBtn.setAttribute("aria-pressed", String(state.spin));
});
outlineBtn.addEventListener("click", () => {
  state.outline = !state.outline;
  outlineBtn.setAttribute("aria-pressed", String(state.outline));
});
walkBtn.addEventListener("click", () => {
  state.playFrames = !state.playFrames;
  walkBtn.setAttribute("aria-pressed", String(state.playFrames));
});

stage.addEventListener("pointerdown", (e) => {
  state.dragging = true;
  state.lastX = e.clientX;
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (!state.dragging) return;
  const dx = e.clientX - state.lastX;
  state.lastX = e.clientX;
  state.turn += dx * 0.015;
  if (state.spin) {
    state.spin = false;
    spinBtn.setAttribute("aria-pressed", "false");
  }
  updateLinks();
});
stage.addEventListener("pointerup", () => { state.dragging = false; });
stage.addEventListener("pointercancel", () => { state.dragging = false; });

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") {
    state.turn -= 0.18;
    state.spin = false;
    spinBtn.setAttribute("aria-pressed", "false");
    updateLinks();
  } else if (e.key === "ArrowRight") {
    state.turn += 0.18;
    state.spin = false;
    spinBtn.setAttribute("aria-pressed", "false");
    updateLinks();
  } else if (e.key === " ") {
    if (document.activeElement && ["BUTTON", "SELECT", "INPUT", "A"].includes(document.activeElement.tagName)) return;
    e.preventDefault();
    state.spin = !state.spin;
    spinBtn.setAttribute("aria-pressed", String(state.spin));
  }
});

loadSample(state.sample);
requestAnimationFrame(render);
