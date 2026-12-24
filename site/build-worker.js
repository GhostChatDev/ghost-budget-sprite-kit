/* Web Worker running the sprite kit in the browser via pinned Pyodide.
 *
 * No server receives the user's pictures. The worker loads the exact kit
 * Python files copied into ./py/ by tools/make_site.py, takes the RGB pixels
 * composited onto magenta #ff00ff in the page, runs kit_api.sheet_to_strip,
 * and returns the strip PNG bytes, metadata JSON, notes, and error sentences.
 */

const PYODIDE_INDEX = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const PYODIDE_SCRIPT = `${PYODIDE_INDEX}pyodide.js`;
const KIT_FILES = [
  "voxel_rover.py",
  "palette.py",
  "carve.py",
  "faces.py",
  "check_views.py",
  "blink.py",
  "view_sheet.py",
  "kit_api.py",
];

let pyodideReady = null;

function post(msg) {
  self.postMessage(msg);
}

async function initPyodide() {
  if (pyodideReady) return pyodideReady;
  pyodideReady = (async () => {
    post({ type: "progress", text: "Downloading Python runtime (cached by your browser)..." });
    importScripts(PYODIDE_SCRIPT);
    const pyodide = await loadPyodide({ indexURL: PYODIDE_INDEX });
    post({ type: "progress", text: "Loading NumPy and Pillow..." });
    await pyodide.loadPackage(["numpy", "pillow"]);
    post({ type: "progress", text: "Loading sprite kit modules..." });
    pyodide.FS.mkdirTree("/kit");
    for (const name of KIT_FILES) {
      const resp = await fetch(`./py/${name}`);
      if (!resp.ok) {
        throw new Error(`Could not load ./py/${name} (HTTP ${resp.status})`);
      }
      const text = await resp.text();
      pyodide.FS.writeFile(`/kit/${name}`, text);
    }
    await pyodide.runPythonAsync(`
import sys
if "/kit" not in sys.path:
    sys.path.insert(0, "/kit")
import kit_api
`);
    return pyodide;
  })();
  try {
    return await pyodideReady;
  } catch (err) {
    pyodideReady = null;
    throw err;
  }
}

self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === "warmup") {
    try {
      await initPyodide();
      post({ type: "ready" });
    } catch (err) {
      post({ type: "error", message: String(err && err.message ? err.message : err) });
    }
    return;
  }
  if (data.type !== "build") return;

  try {
    const pyodide = await initPyodide();
    post({ type: "progress", text: "Cutting views, checking alignment, and carving..." });
    const rgb = new Uint8Array(data.rgb);
    pyodide.globals.set("_rgb_bytes", rgb);
    pyodide.globals.set("_rgb_w", Number(data.width));
    pyodide.globals.set("_rgb_h", Number(data.height));
    pyodide.globals.set("_sheet_name", data.name || "sprite");
    pyodide.globals.set("_side_faces", data.sideFaces === "left" ? "left" : "right");
    pyodide.globals.set("_target_height", Number(data.heightLimit) || 64);

    const resultJson = await pyodide.runPythonAsync(`
import json
import numpy as np
from kit_api import sheet_to_strip, strip_to_zip_bytes

_arr = np.frombuffer(bytes(_rgb_bytes), dtype=np.uint8).reshape((int(_rgb_h), int(_rgb_w), 4))[..., :3].copy()
_png, _meta, _problems = sheet_to_strip(
    _arr,
    _sheet_name,
    side_faces=_side_faces,
    height=int(_target_height),
    source={"sheet": f"{_sheet_name}.png"},
    compute_blink=False,
)
_notes = (_meta.get("source", {}).get("notes") or []) if _meta else []
_zip = strip_to_zip_bytes(_png, _meta, _sheet_name) if (_png is not None and _meta is not None and not _problems) else None
json.dumps({
    "ok": bool(_zip is not None),
    "problems": _problems,
    "notes": _notes,
    "meta": _meta,
})
`);
    const parsed = JSON.parse(resultJson);
    if (!parsed.ok) {
      post({
        type: "result",
        ok: false,
        problems: parsed.problems || ["Could not build the strip."],
        notes: parsed.notes || [],
      });
      return;
    }
    const pngProxy = pyodide.globals.get("_png");
    const zipProxy = pyodide.globals.get("_zip");
    const pngBytes = pngProxy.toJs({ create_pyproxies: false });
    const zipBytes = zipProxy.toJs({ create_pyproxies: false });
    pngProxy.destroy();
    zipProxy.destroy();
    post(
      {
        type: "result",
        ok: true,
        name: data.name || "sprite",
        meta: parsed.meta,
        notes: parsed.notes || [],
        png: pngBytes,
        zip: zipBytes,
      },
      [pngBytes.buffer, zipBytes.buffer],
    );
  } catch (err) {
    post({
      type: "result",
      ok: false,
      problems: [String(err && err.message ? err.message : err)],
      notes: [],
    });
  }
};
