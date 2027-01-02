// Listens beside the page. In: { id, sound (16000 a second), language }. Out: loading, how far, the words, or what went wrong.
import { engineInBrowser, inBrowser } from "../voice/fetch.mjs";
import { ALL, FILES, got, STORE } from "./files.mjs";
import { listener } from "./open.mjs";

let job = 0, came = 0; const all = ALL.reduce((n, f) => n + FILES[f][0], 0);
const file = inBrowser(got, STORE, ALL, (n) => { came += n; postMessage({ id: job, loading: Math.min(1, came / all) }); });
let there;
const open = () => (there ??= (async () => { came = 0; const files = new Map(ALL.map((n) => [n, file(n)])); await Promise.all(files.values()); return listener(await engineInBrowser((n) => files.get(n)), (n) => files.get(n)); })().catch((e) => { there = undefined; throw e; }));
onmessage = async ({ data: { id, sound, language } }) => {
  job = id;
  try { const hear = await open(); postMessage({ id, loading: 1 }); postMessage({ id, ...(await hear(sound, { language, onPart: (part) => postMessage({ id, part }) })) }); }
  catch (e) { postMessage({ id, wrong: e?.message || "That did not work. Please try again." }); }
};
