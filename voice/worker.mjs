// Speaks beside the page, so the page stays quick. In: { id, order }. Out: loading, done pieces, the sound, or what went wrong.
import { engineInBrowser, inBrowser } from "./fetch.mjs";
import { got as files, FILES, FIRST, STORE } from "./natural/files.mjs";
import { naturalVoice } from "./natural/model.mjs";
import { fileOf } from "./formats.mjs";
import { srtOf, talk } from "./talk.mjs";

let job = 0, came = 0, all = 0;
const count = (n) => { came += n; postMessage({ id: job, loading: Math.min(1, came / all) }); };
const file = inBrowser(files, STORE, FIRST, count);
let there;
const natural = () => (there ??= (async () => {
  came = 0; all = FIRST.reduce((n, f) => n + FILES[f][0], 0);
  const got = new Map(FIRST.map((name) => [name, file(name)])); for (const one of got.values()) one.catch(() => {}); // the first fault is told below, once
  await Promise.all(got.values()); const ort = await engineInBrowser((n) => got.get(n));
  return naturalVoice(ort, (name) => { const first = got.get(name); got.delete(name); return first ?? file(name); });
})().catch((e) => { there = undefined; throw e; }));

onmessage = async ({ data: { id, order } }) => {
  job = id;
  try {
    const made = await talk(order, { natural, told: (done, of) => postMessage({ id, done, of }) }), file = await fileOf(made.wave, made.rate, order.format, order.high);
    postMessage({ id, file, seconds: made.seconds, lines: made.lines, notes: made.notes, srt: srtOf(made.lines) }, [file.buffer]);
  } catch (e) { postMessage({ id, wrong: e?.message || "That did not work. Please try again." }); }
};
