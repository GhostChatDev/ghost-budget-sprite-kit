// Speech to text: a sound in, its words with their times out, to read, correct and save. The listening runs in listen/worker.mjs.
import { linesOf, srt, textOf, vtt } from "./listen/captions.mjs";
import { nameOf, WELL } from "./listen/languages.mjs";
import { fileName } from "./plain-name.js";
import { clock, readSound, soundIn } from "./sound-in.js";

const $ = (id) => document.getElementById(id), make = (tag, set = {}) => Object.assign(document.createElement(tag), set);
let given = null, lines = [], worker = null, id = 0, url = null;
const say = (text, wrong = false) => { $("say").textContent = text; $("say").classList.toggle("wrong", wrong); };
$("language").replaceChildren(make("option", { value: "auto", textContent: "Find it by itself" }), ...WELL.map((c) => make("option", { value: c, textContent: nameOf(c) })).sort((a, b) => a.textContent.localeCompare(b.textContent)));
soundIn($("in"), (g) => { given = g; }, (t) => say(t, Boolean(t)));

const busy = (on) => { $("go").disabled = on; $("stop").hidden = $("bar").hidden = !on; $("bar").value = 0; };
function show() {
  $("lines").replaceChildren(...lines.map((l) => {
    const go = make("button", { className: "btn", type: "button", textContent: clock(l.at) }), text = make("textarea", { value: l.text, rows: Math.ceil(l.text.length / 40) }); go.setAttribute("aria-label", `Play from ${clock(l.at)}`); text.setAttribute("aria-label", `Words at ${clock(l.at)}`);
    go.onclick = () => { $("play").currentTime = l.at; $("play").play(); }; text.oninput = () => { l.text = text.value.replace(/\s+/g, " "); }; const li = make("li"); li.append(go, text); return li;
  })); $("done").hidden = false;
}
$("play").ontimeupdate = () => { const t = $("play").currentTime; for (const [i, li] of [...$("lines").children].entries()) li.classList.toggle("now", t >= lines[i].at && t < lines[i].to); };
const finish = (text, wrong) => { busy(false); say(text, wrong); };
function start() {
  const w = new Worker(new URL("./listen/worker.mjs", import.meta.url), { type: "module" });
  w.onerror = () => { worker = null; finish("That did not work. Please load the page again.", true); };
  w.onmessage = ({ data }) => {
    if (data.id !== id) return;
    if (data.wrong) finish(data.wrong, true);
    else if (data.words) { lines = linesOf(data.words); if (!lines.length) return finish("No clear speech was heard in this sound.", true); show(); finish(`Done${data.language ? `, in ${nameOf(data.language)}` : ""}. Please read it once: a small listener can mishear.`); $("done").scrollIntoView({ block: "nearest" }); }
    else if (data.part !== undefined) { $("bar").value = data.part; say(`Listening, ${Math.round(data.part * 100)} %`); }
    else if (data.loading < 1) { $("bar").value = data.loading; say(`Loading the listener, ${Math.round(data.loading * 100)} %. Only the first time.`); }
  };
  return w;
}
$("go").onclick = async () => {
  if (!given) return say("Choose a sound or record one first.", true); const mine = ++id, from = given; busy(true); say("Opening the sound"); $("done").hidden = true;
  let sound; try { sound = await readSound(from.blob, 16000, 60); } catch (e) { if (mine === id) finish(e.message, true); return; } if (mine !== id) return;
  if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(from.blob); $("play").src = url;
  worker ??= start(); worker.postMessage({ id: mine, sound, language: $("language").value }, [sound.buffer]);
};
$("stop").onclick = () => { id += 1; worker?.terminate(); worker = null; finish("Stopped."); };
const kept = () => lines.filter((l) => l.text.trim());
const FILES = { txt: [(l) => `${textOf(l)}\n`, "text/plain"], srt: [srt, "application/x-subrip"], vtt: [vtt, "text/vtt"] };
for (const b of document.querySelectorAll("[data-save]")) b.onclick = () => { const [write, type] = FILES[b.dataset.save], a = make("a", { href: URL.createObjectURL(new Blob([write(kept())], { type })), download: `${fileName(given.name.replace(/\.[^.]+$/, ""), "transcript")}.${b.dataset.save}` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };
$("copy").onclick = async () => { try { await navigator.clipboard.writeText(textOf(kept())); say("The text is copied."); } catch { say("Copying is not allowed here. Save the text instead.", true); } };
