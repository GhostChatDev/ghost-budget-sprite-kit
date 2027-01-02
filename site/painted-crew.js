// A few painters beside the page (workers). Jobs wait in a line; what is no longer wanted leaves it.
// Every finished picture of the last few people is kept, so a move that was seen once plays at once.
import { kitUrl } from "./kit-paths.js";

const url = await kitUrl("./painted/people/painter.js"), { work } = await import(url);
const many = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 1)), line = [], crew = [], kept = new Map();
let size = 0, broken = typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined", busy = false;
const ROOM = 120e6;                                               // bytes of pictures that stay

function keep(key, done) {
  kept.set(key, done); size += done.rgba?.length || 0;
  for (const [old, it] of kept) { if (size <= ROOM || old === key) break; kept.delete(old); size -= it.rgba?.length || 0; }
}
function finish(job, done) { job.painter = null; if (done.error) job.no(new Error(done.error)); else { keep(job.key, done); job.yes(done); } }

function hire() {
  const painter = { job: null, worker: new Worker(new URL(url, import.meta.url), { type: "module" }) };
  painter.worker.onmessage = ({ data: { id, ...done } }) => { const job = painter.job; painter.job = null; if (job?.id === id) finish(job, done); next(); };
  painter.worker.onerror = () => { const job = painter.job; broken = true; painter.job = null; painter.worker.terminate(); crew.splice(crew.indexOf(painter), 1); if (job) line.unshift(job); next(); };
  crew.push(painter); return painter;
}
function next() {
  while (!broken && line.length) {
    const painter = crew.find((p) => !p.job) || (crew.length < many ? hire() : null); if (!painter) return;
    const job = line.shift(); painter.job = job; painter.worker.postMessage({ id: job.id, ...job.ask });
  }
  if (broken && line.length && !busy && !crew.some((p) => p.job)) {     // no workers here: one picture at a time, the page breathes between
    busy = true; const job = line.shift();
    setTimeout(() => { let done; try { done = work(job.ask); } catch (e) { done = { error: String(e?.message || e) }; } busy = false; finish(job, done); next(); }, 15);
  }
}
let count = 0;
/** ask = what painter.js reads; `group` names who wants it; first = before all others. */
export function paint(ask, { group = "", first = false } = {}) {
  const key = JSON.stringify([ask.want, ask.recipe, ask.clip, ask.i, ask.high, Boolean(ask.look), ask.at, ask.wide]), old = kept.get(key);
  if (old) { kept.delete(key); kept.set(key, old); return Promise.resolve(old); }
  const same = line.find((j) => j.key === key) || crew.find((p) => p.job?.key === key)?.job;
  if (same) { same.group = group; return same.promise; }
  const job = { id: ++count, key, ask, group }; job.promise = new Promise((yes, no) => Object.assign(job, { yes, no })); job.promise.catch(() => {});
  line[first ? "unshift" : "push"](job); next(); return job.promise;
}
/** Jobs of a group that have not begun are given up; their promises fail with "given up". */
export function giveUp(group) { for (let i = line.length - 1; i >= 0; i--) if (line[i].group === group) line.splice(i, 1)[0].no(new Error("given up")); }
