// The sound cleaner: a recording in, a clean one out, both to hear. The sums run in clean/worker.mjs.
import { CHANGES } from "./clean/change.mjs";
import { LONGEST } from "./clean/clean.mjs";
import { fileName } from "./plain-name.js";
import { readSound, soundIn } from "./sound-in.js";
import { FORMATS } from "./voice/formats.mjs";

const $ = (id) => document.getElementById(id), make = (tag, set = {}) => Object.assign(document.createElement(tag), set), RATE = 48000;
let given = null, worker = null, id = 0, format = "mp3", urls = [];
const say = (text, wrong = false) => { $("say").textContent = text; $("say").classList.toggle("wrong", wrong); };
$("voice").replaceChildren(...Object.entries(CHANGES).map(([value, c]) => make("option", { value, textContent: c.name })));
$("formats").replaceChildren(...["mp3", "wav"].map((f) => { const b = make("button", { type: "button", textContent: FORMATS[f][0] }); b.setAttribute("aria-pressed", f === format); b.onclick = () => { format = f; for (const o of $("formats").children) o.setAttribute("aria-pressed", o === b); }; return b; }));
soundIn($("in"), (g) => { given = g; }, (t) => say(t, Boolean(t)));

const busy = (on) => { $("go").disabled = on; $("stop").hidden = $("bar").hidden = !on; $("bar").value = 0; }, finish = (text, wrong) => { busy(false); say(text, wrong); };
function facts(d, order) {
  const out = []; if (order.noise !== "off") out.push(d.noise === null ? "No steady noise was found, so nothing was taken out." : "The steady noise was turned down.");
  if (order.pause) out.push(d.removed > 0.05 ? `${d.removed.toFixed(1)} seconds of pauses were cut out, in ${d.cuts.length} ${d.cuts.length === 1 ? "place" : "places"}.` : "There were no long pauses.");
  if (order.loudness) out.push(`The loudness went from ${d.loudness[0].toFixed(0)} to ${d.loudness[1].toFixed(0)} LUFS, as podcasts have it.`); out.push(`It is ${d.seconds.toFixed(1)} seconds long; before, ${d.was.toFixed(1)}.`); return out.map((textContent) => make("li", { textContent }));
}
$("go").onclick = async () => {
  if (!given) return say("Choose a sound or record one first.", true); const mine = ++id, from = given, kind = format, order = { noise: $("noise").value, pause: Number($("pause").value), voice: $("voice").value, loudness: $("loud").checked ? -16 : 0 }; busy(true); say("Opening the sound"); $("done").hidden = true;
  let wave; try { wave = await readSound(from.blob, RATE, LONGEST / 60); } catch (e) { if (mine === id) finish(e.message, true); return; } if (mine !== id) return;
  worker ??= new Worker(new URL("./clean/worker.mjs", import.meta.url), { type: "module" }); worker.onerror = () => { worker = null; finish("That did not work. Please load the page again.", true); };
  worker.onmessage = ({ data }) => {
    if (data.id !== id) return; if (data.wrong) return finish(data.wrong, true); if (data.part !== undefined) { $("bar").value = data.part; return say(`Cleaning, ${Math.round(data.part * 100)} %`); }
    for (const u of urls) URL.revokeObjectURL(u); urls = [from.blob, new Blob([data.file], { type: FORMATS[kind][1] })].map((b) => URL.createObjectURL(b)); [$("before").src, $("after").src] = urls;
    Object.assign($("save"), { href: urls[1], download: `${fileName(from.name.replace(/\.[^.]+$/, ""), "sound")}-clean.${kind}` }); $("facts").replaceChildren(...facts(data, order)); $("done").hidden = false; finish("Done. Listen to both."); $("done").scrollIntoView({ block: "nearest" });
  };
  worker.postMessage({ id: mine, wave, rate: RATE, order, format: kind }, [wave.buffer]);
};
$("stop").onclick = () => { id += 1; worker?.terminate(); worker = null; finish("Stopped."); };
