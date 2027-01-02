// In Node: the model files, kept in a folder of this computer after the first time, and the engine that runs them.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const cacheOf = (store) => path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), store);
/** files: { name: [bytes, sha256] }; folder(): where they are kept; fetched(name): fetches one. */
export const inFolder = (files, folder, fetched) => async (name) => {
  const to = path.join(folder(), name), [size, sum] = files[name];
  if (fs.existsSync(to)) { const kept = new Uint8Array(fs.readFileSync(to)); if (kept.length === size && createHash("sha256").update(kept).digest("hex") === sum) return kept; }
  const bytes = await fetched(name), part = `${to}.${process.pid}.part`;
  fs.mkdirSync(folder(), { recursive: true, mode: 0o700 });
  try { fs.writeFileSync(part, bytes); fs.renameSync(part, to); } finally { fs.rmSync(part, { force: true }); }
  return bytes;
};
export async function engineInNode(file, folder) {
  const [, , wasm] = await Promise.all(["ort-api.mjs", "ort.mjs", "ort.wasm"].map(file)), ort = await import(pathToFileURL(path.join(folder(), "ort-api.mjs")).href);
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { mjs: pathToFileURL(path.join(folder(), "ort.mjs")).href }, wasmBinary: wasm }); return ort;
}
