// Speaks beside the page, so the page stays quick. In: { id, order }. Out: loading, done pieces, the sound, or what went wrong.
import { fetched, checked, FILES, FIRST, FROM, STORE } from "./natural/files.mjs";
import { naturalVoice } from "./natural/model.mjs";
import { fileOf } from "./formats.mjs";
import { srtOf, talk } from "./talk.mjs";

let job = 0, came = 0, all = 0;
const kept = async () => { try { return await caches.open(STORE); } catch { return null; } }; // a private window may have no store
const count = (n) => { came += n; postMessage({ id: job, loading: Math.min(1, came / all) }); };
async function file(name) {
  const store = await kept(), url = `${FROM}/${name}`, old = await store?.match(url);
  if (old) { try { const bytes = await checked(name, new Uint8Array(await old.arrayBuffer())); if (FIRST.includes(name)) count(bytes.length); return bytes; } catch { await store.delete(url); } }
  const bytes = await fetched(name, FIRST.includes(name) ? count : undefined);
  try { await store?.put(url, new Response(bytes)); } catch { /* no room: it is fetched again next time */ }
  return bytes;
}
const asCode = (bytes) => URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
let there;
const natural = () => (there ??= (async () => {
  came = 0; all = FIRST.reduce((n, f) => n + FILES[f][0], 0);
  const got = new Map(FIRST.map((name) => [name, file(name)])); for (const one of got.values()) one.catch(() => {}); // the first fault is told below, once
  const [api, glue, wasm] = await Promise.all(["ort-api.mjs", "ort.mjs", "ort.wasm"].map((n) => got.get(n))); await Promise.all(got.values());
  const ort = await import(asCode(api));
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { mjs: asCode(glue) }, wasmBinary: wasm });
  return naturalVoice(ort, (name) => { const first = got.get(name); got.delete(name); return first ?? file(name); });
})().catch((e) => { there = undefined; throw e; }));

onmessage = async ({ data: { id, order } }) => {
  job = id;
  try {
    const made = await talk(order, { natural, told: (done, of) => postMessage({ id, done, of }) }), file = await fileOf(made.wave, made.rate, order.format, order.high);
    postMessage({ id, file, seconds: made.seconds, lines: made.lines, notes: made.notes, srt: srtOf(made.lines) }, [file.buffer]);
  } catch (e) { postMessage({ id, wrong: e?.message || "That did not work. Please try again." }); }
};
