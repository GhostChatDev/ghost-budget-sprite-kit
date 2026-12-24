/* Browser controller for site/build.html.
 *
 * Uses a Web Worker running pinned Pyodide to build sprite strips entirely
 * on the user's device, then previews the result with site/stack.js.
 *
 * No external runtime loads until the user clicks "Load builder".
 * Images are composited onto magenta #ff00ff in a canvas before sending
 * raw RGBA pixel bytes to the worker (size-checked before decoding).
 */

import { draw } from "./stack.js";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 4_000_000;

const dropzone = document.getElementById("dropzone");
const sheetInput = document.getElementById("sheet-input");
const sideFaces = document.getElementById("side-faces");
const heightInput = document.getElementById("height-input");
const loadBtn = document.getElementById("load-btn");
const buildBtn = document.getElementById("build-btn");
const statusEl = document.getElementById("status");
const resultCard = document.getElementById("result-card");
const stage = document.getElementById("stage");
const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");
const hudAngle = document.getElementById("hud-angle");
const hudInfo = document.getElementById("hud-info");
const spinBtn = document.getElementById("spin-btn");
const outlineBtn = document.getElementById("outline-btn");
const dlZip = document.getElementById("dl-zip");
const dlPng = document.getElementById("dl-png");
const dlJson = document.getElementById("dl-json");
const summaryEl = document.getElementById("summary");

let worker = null;
let workerReady = false;
let selectedFile = null;
let selectedBitmap = null;
let currentImg = null;
let currentMeta = null;
let autoSpin = true;
let outline = false;
let turn = 0.55;
let lastTs = 0;
let dragX = null;
let urls = [];

function setStatus(text, kind = "") {
  statusEl.textContent = text;
  statusEl.className = kind ? `status ${kind}` : "status";
}

function revokeUrls() {
  for (const u of urls) URL.revokeObjectURL(u);
  urls = [];
}

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker("./build-worker.js");
  worker.onmessage = (event) => {
    const msg = event.data || {};
    if (msg.type === "progress") {
      setStatus(msg.text || "Working...");
      return;
    }
    if (msg.type === "ready") {
      workerReady = true;
      loadBtn.disabled = true;
      loadBtn.textContent = "Builder ready";
      if (selectedFile) buildBtn.disabled = false;
      setStatus("Builder ready. Choose a four-view sheet and click Build sprite strip.", "ok");
      return;
    }
    if (msg.type === "error") {
      loadBtn.disabled = false;
      setStatus(msg.message || "Could not load the builder.", "error");
      return;
    }
    if (msg.type === "result") {
      buildBtn.disabled = !workerReady || !selectedFile;
      handleResult(msg);
    }
  };
  worker.onerror = (err) => {
    loadBtn.disabled = false;
    buildBtn.disabled = !workerReady || !selectedFile;
    setStatus(`Builder error: ${err.message || "worker failed"}`, "error");
  };
  return worker;
}

function sanitizeName(filename) {
  const stem = String(filename || "sprite").replace(/\.[^.]+$/, "").replace(/_views$/, "");
  return stem.replace(/[^A-Za-z0-9_-]/g, "_") || "sprite";
}

async function readSheet(file) {
  if (!file) return null;
  if (file.size === 0) {
    setStatus("The file is empty. Choose a four-view sheet picture first.", "error");
    return null;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    setStatus(`The sheet is ${mb} MB: the limit is 2 MB. Export a smaller picture.`, "error");
    return null;
  }
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch (err) {
    setStatus(`Could not read that image: ${err.message || err}`, "error");
    return null;
  }
  const pixels = bmp.width * bmp.height;
  if (pixels > MAX_PIXELS) {
    bmp.close();
    setStatus(
      `The picture is ${bmp.width} x ${bmp.height} px (${(pixels / 1e6).toFixed(1)} million pixels): the limit is 4 million.`,
      "error",
    );
    return null;
  }
  return bmp;
}

function rasterizeToMagentaRgba(bmp) {
  const off = document.createElement("canvas");
  off.width = bmp.width;
  off.height = bmp.height;
  const octx = off.getContext("2d", { willReadFrequently: true });
  octx.fillStyle = "#ff00ff";
  octx.fillRect(0, 0, off.width, off.height);
  octx.drawImage(bmp, 0, 0);
  const imgData = octx.getImageData(0, 0, off.width, off.height);
  return { width: off.width, height: off.height, rgba: imgData.data };
}

function handleResult(msg) {
  if (!msg.ok) {
    const lines = Array.isArray(msg.problems) ? msg.problems : ["Could not build the strip."];
    const notes = Array.isArray(msg.notes) && msg.notes.length ? `\n\nNotes:\n- ${msg.notes.join("\n- ")}` : "";
    setStatus(lines.join("\n") + notes, "error");
    return;
  }
  revokeUrls();
  const name = msg.name || "sprite";
  const pngBlob = new Blob([msg.png], { type: "image/png" });
  const zipBlob = new Blob([msg.zip], { type: "application/zip" });
  const jsonText = JSON.stringify(msg.meta, null, 2) + "\n";
  const jsonBlob = new Blob([jsonText], { type: "application/json" });
  const pngUrl = URL.createObjectURL(pngBlob);
  const zipUrl = URL.createObjectURL(zipBlob);
  const jsonUrl = URL.createObjectURL(jsonBlob);
  urls.push(pngUrl, zipUrl, jsonUrl);

  dlZip.href = zipUrl;
  dlZip.download = `${name}.zip`;
  dlPng.href = pngUrl;
  dlPng.download = `${name}_strip.png`;
  dlJson.href = jsonUrl;
  dlJson.download = `${name}_strip.json`;

  const img = new Image();
  img.onload = () => {
    currentImg = img;
    currentMeta = msg.meta;
    resultCard.classList.remove("hidden");
    hudInfo.textContent = `${msg.meta.count} slices · ${msg.meta.slice_w}×${msg.meta.slice_h}`;
    const noteText = Array.isArray(msg.notes) && msg.notes.length ? ` Notes: ${msg.notes.join(" ")}` : "";
    const wideWarn = Number(msg.meta.strip_w) > 4096
      ? ` Warning: strip is ${msg.meta.strip_w} px wide; some phones cannot show textures wider than 4096 px.`
      : "";
    summaryEl.textContent = `Built ${name}: ${msg.meta.count} slices of ${msg.meta.slice_w}×${msg.meta.slice_h} px (${msg.meta.strip_w}×${msg.meta.strip_h} strip).${noteText}${wideWarn}`;
    setStatus(
      wideWarn
        ? "Done, with a warning: this strip is wider than 4096 px and some phones may not show it."
        : "Done. Drag the preview to spin, or download your files.",
      "ok",
    );
    resize();
  };
  img.onerror = () => {
    setStatus("Strip built, but preview image failed to decode.", "error");
  };
  img.src = pngUrl;
}

async function pickFile(file) {
  selectedFile = null;
  if (selectedBitmap) {
    selectedBitmap.close();
    selectedBitmap = null;
  }
  buildBtn.disabled = true;
  if (!file) return;
  const bmp = await readSheet(file);
  if (!bmp) return;
  selectedFile = file;
  selectedBitmap = bmp;
  if (workerReady) {
    buildBtn.disabled = false;
    setStatus(`Ready to build "${file.name}" (${bmp.width}×${bmp.height} px).`, "ok");
  } else {
    setStatus(`Selected "${file.name}" (${bmp.width}×${bmp.height} px). Click "Load builder" first.`);
  }
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(stage.clientWidth * dpr));
  const h = Math.max(1, Math.floor(stage.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function frameLoop(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;
  if (currentImg && currentMeta) {
    if (autoSpin && dragX === null) {
      turn = (turn + dt * 0.9) % (Math.PI * 2);
    }
    const w = canvas.width;
    const h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const maxDim = Math.max(currentMeta.slice_w, currentMeta.slice_h, currentMeta.count * (currentMeta.spacing ?? 1));
    const scale = Math.max(1, Math.floor((Math.min(w, h) * 0.6) / Math.max(1, maxDim)));
    const x = Math.round(w / 2);
    const y = Math.round(h / 2 + (currentMeta.count * (currentMeta.spacing ?? 1) * scale) * 0.35);
    draw(ctx, currentImg, currentMeta, x, y, turn, scale, { frame: 0, outline });
    const deg = Math.round((((turn * 180) / Math.PI) % 360 + 360) % 360);
    hudAngle.textContent = `${deg} deg`;
  }
  requestAnimationFrame(frameLoop);
}

loadBtn.addEventListener("click", () => {
  loadBtn.disabled = true;
  setStatus("Starting Python builder in your browser...");
  ensureWorker().postMessage({ type: "warmup" });
});

sheetInput.addEventListener("change", () => {
  pickFile(sheetInput.files && sheetInput.files[0]);
});

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("over");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("over"));
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("over");
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) pickFile(file);
});

buildBtn.addEventListener("click", () => {
  if (!workerReady || !selectedFile || !selectedBitmap) return;
  buildBtn.disabled = true;
  setStatus("Preparing sheet pixels...");
  const { width, height, rgba } = rasterizeToMagentaRgba(selectedBitmap);
  const copy = new Uint8Array(rgba.buffer.slice(0));
  const heightLimit = Math.min(96, Math.max(16, Number(heightInput.value) || 64));
  ensureWorker().postMessage(
    {
      type: "build",
      rgb: copy.buffer,
      width,
      height,
      name: sanitizeName(selectedFile.name),
      sideFaces: sideFaces.value === "left" ? "left" : "right",
      heightLimit,
    },
    [copy.buffer],
  );
});

spinBtn.addEventListener("click", () => {
  autoSpin = !autoSpin;
  spinBtn.setAttribute("aria-pressed", String(autoSpin));
});

outlineBtn.addEventListener("click", () => {
  outline = !outline;
  outlineBtn.setAttribute("aria-pressed", String(outline));
});

stage.addEventListener("pointerdown", (e) => {
  dragX = e.clientX;
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (dragX === null) return;
  const dx = e.clientX - dragX;
  dragX = e.clientX;
  turn = (turn + dx * 0.015) % (Math.PI * 2);
});
stage.addEventListener("pointerup", () => { dragX = null; });
stage.addEventListener("pointercancel", () => { dragX = null; });

window.addEventListener("resize", resize);
window.addEventListener("beforeunload", revokeUrls);
requestAnimationFrame(frameLoop);
