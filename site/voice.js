// Text to speech: the words, the voices and the made sounds. The speaking itself is done beside the page by voice/worker.mjs.
import { FEELINGS } from "./voice/math/feel.mjs";
import { canOgg, FORMATS } from "./voice/formats.mjs";
import { problemOf } from "./voice/talk.mjs";
import { GROUPS, stylesOf, VOICES, voiceOf } from "./voice/voices.mjs";
import { fileName } from "./plain-name.js";

const $ = (id) => document.getElementById(id), KEEP = "comet-voice", FAVOURITES = "Favourites";
const SAID = { auto: "Auto: the words decide", normal: "Normal", calm: "Calm", story: "Story, a little slower", lively: "Lively", quick: "Quick" };
const EXAMPLE = "[Walter] Once upon a time, a little dragon lived by the sea.\n[Tilly] [curious] Are you a real dragon?\n[pause 1s]\n[Grumm] [angry] Who woke me up?\n[Tilly] [scared] It was me. I am so sorry!\n[Walter] [whisper] And then, very slowly, the dragon smiled.";
const make = (tag, more = {}, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e; };
const icon = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s; };
const PLAY = "M8 5l11 7-11 7z", HALT = "M7 6h10v12H7z", STAR = "M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z";

let kept = {}; try { kept = JSON.parse(localStorage.getItem(KEEP)) ?? {}; } catch { /* nothing kept */ }
const stars = new Set(Array.isArray(kept.stars) ? kept.stars.filter((id) => voiceOf(id)) : []);
let format = Object.hasOwn(FORMATS, kept.format) ? kept.format : "mp3", high = kept.high === true;
let voice = voiceOf(typeof kept.voice === "string" ? kept.voice : "nora") ?? voiceOf("nora"), group = "All", worker, turn = 0, busy = false;
const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify({ voice: voice.id, stars: [...stars], text: $("text").value, style: $("style").value, accent: $("accent").value, format, high })); } catch { /* a private window */ } };

const sample = new Audio(); let playing = null;
function hush() { sample.pause(); playing?.replaceChildren(icon(PLAY)); playing = null; }
sample.onended = hush;
function hear(v, button) {
  if (playing === button) return hush();
  hush(); for (const a of document.querySelectorAll("#made audio")) a.pause();
  sample.src = `./assets/voices/${v.id}.mp3`; playing = button; button.replaceChildren(icon(HALT));
  sample.play().catch((e) => { if (e.name !== "AbortError") { hush(); tell(`The sample of ${v.name} could not be played.`, true); } });
}
const tell = (words, wrong = false) => { $("say").textContent = words; $("say").classList.toggle("wrong", wrong); };

function shelf() {
  const words = $("find").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = VOICES.filter((v) => (group === "All" || (group === FAVOURITES ? stars.has(v.id) : v.group === group)) && words.every((w) => `${v.name} ${v.about} ${v.group}`.toLowerCase().includes(w)));
  hush();
  $("voices").replaceChildren(...shown.map((v) => {
    const pick = make("button", { className: "pick", type: "button" }, make("img", { src: `./assets/heroes/${v.face}.png`, alt: "", width: 48, height: 48, loading: "lazy" }), make("span", {}, make("strong", { textContent: v.name }), make("span", { textContent: v.about })));
    pick.setAttribute("aria-pressed", v === voice); pick.onclick = () => choose(v);
    const play = make("button", { className: "round", type: "button", ariaLabel: `Hear ${v.name}` }, icon(PLAY)); play.onclick = () => hear(v, play);
    const star = make("button", { className: "round", type: "button", ariaLabel: `Keep ${v.name} as a favourite` }, icon(STAR)); star.setAttribute("aria-pressed", stars.has(v.id));
    star.onclick = () => { stars.has(v.id) ? stars.delete(v.id) : stars.add(v.id); star.setAttribute("aria-pressed", stars.has(v.id)); keep(); };
    const li = make("li", {}, pick, play, star); li.dataset.id = v.id; li.classList.toggle("on", v === voice); return li;
  }));
  $("none").hidden = shown.length > 0;
  $("none").textContent = group === FAVOURITES && !stars.size ? "Tap the star beside a voice to keep it here." : "No voice fits. Try another word.";
}
function choose(v) {
  voice = v; for (const li of $("voices").children) { const on = li.dataset.id === v.id; li.classList.toggle("on", on); li.firstChild.setAttribute("aria-pressed", on); }
  $("face").src = `./assets/heroes/${v.face}.png`; $("name").textContent = v.name; $("about").textContent = v.about;
  const all = stylesOf(v, FEELINGS), was = $("style").value || kept.style, option = (s) => make("option", { value: s, textContent: SAID[s] ?? s[0].toUpperCase() + s.slice(1) }), pace = all.filter((s) => s !== "auto" && !FEELINGS.includes(s));
  $("style").replaceChildren(option("auto"), ...(pace.length ? [make("optgroup", { label: "Pace" }, ...pace.map(option))] : []), make("optgroup", { label: "Feelings" }, ...FEELINGS.map(option))); $("style").value = all.includes(was) ? was : "auto";
  $("load").hidden = !v.mix; $("accent-row").hidden = !v.mix; styled(); keep();
}
function styled() { const s = $("style").value; $("strong-row").hidden = !voice.mix || Object.hasOwn(SAID, s) && s !== "auto"; $("style-says").textContent = s === "auto" ? "Each sentence gets the feeling that fits its words: happy, sad, scared, angry and more." : ""; }
/** A row of choices where one is on. */
function choices(row, all, now, pick) { $(row).replaceChildren(...all.map(([id, name]) => { const b = make("button", { type: "button", textContent: name }); b.setAttribute("aria-pressed", id === now); b.onclick = () => { for (const o of $(row).children) o.setAttribute("aria-pressed", o === b); pick(id); keep(); }; return b; })); }
async function files() {
  const all = Object.entries(FORMATS).filter(([id]) => id !== "ogg").map(([id, [name]]) => [id, name]); if (await canOgg()) all.push(["ogg", "OGG"]); if (!all.some(([id]) => id === format)) format = "mp3";
  const sized = () => { $("quality-row").hidden = format === "wav"; }; choices("formats", all, format, (id) => { format = id; sized(); }); choices("quality", [[false, "Standard, a small file"], [true, "High"]], high, (on) => { high = on; }); sized();
}
function chips() {
  $("groups").replaceChildren(...["All", FAVOURITES, ...GROUPS].map((g) => { const b = make("button", { type: "button", textContent: g }); b.setAttribute("aria-pressed", g === group); b.onclick = () => { group = g; for (const o of $("groups").children) o.setAttribute("aria-pressed", o === b); shelf(); }; return b; }));
}
const counted = () => { $("count").textContent = `${$("text").value.length.toLocaleString("en")} of 5,000 letters`; };
const shownValue = { strength: (v) => `${Math.round(v * 100)} %`, speed: (v) => `${Number(v).toFixed(2)}x`, pitch: (v) => `${Number(v).toFixed(2)}x`, volume: (v) => `${v} %` };
const slid = () => { for (const [id, as] of Object.entries(shownValue)) $(`${id}-out`).textContent = as($(id).value); };
function put(words) { const t = $("text"); t.setRangeText(words, t.selectionStart, t.selectionEnd, "end"); t.focus(); counted(); keep(); }

function working(on) { busy = on; $("go").disabled = on; $("stop").hidden = !on; $("bar").hidden = !on; if (on) $("bar").removeAttribute("value"); }
function result(order, got) {
  const url = URL.createObjectURL(new Blob([got.file], { type: FORMATS[order.format][1] })), first = order.text.replace(/\[[^\]\n]*\]/g, " ").trim(), file = fileName(`${voice.name} ${first.split(/\s+/).slice(0, 4).join(" ")}`, "speech", "-");
  const sound = make("audio", { controls: true, src: url }), who = [...new Set(got.lines.map((l) => voiceOf(l.voice).name))].join(", "); sound.onplay = hush;
  const text = URL.createObjectURL(new Blob([got.srt], { type: "text/plain" }));
  $("made").prepend(make("li", {}, make("p", {}, make("strong", { textContent: who }), ` ${Math.round(got.seconds * 10) / 10} s: ${first}`), sound, make("div", { className: "row" }, make("a", { className: "btn", href: url, download: `${file}.${order.format}`, textContent: "Save the sound" }), make("a", { className: "btn", href: text, download: `${file}.srt`, textContent: "Save subtitles" }))));
  sound.play().catch(() => { /* the person presses play */ });
  tell(["Done.", ...got.notes.map((n) => `Note: ${n}.`)].join(" "));
}
function go() {
  if (busy) return;
  const order = { text: $("text").value, voice: voice.id, feeling: $("style").value, speed: Number($("speed").value), pitch: Number($("pitch").value), volume: Number($("volume").value), strength: Number($("strength").value), accent: $("accent").value, format, high }, wrong = problemOf(order);
  if (wrong) { tell(wrong, true); return $("text").focus(); }
  const id = ++turn; hush(); working(true); tell("Getting ready...");
  worker ??= new Worker(new URL("./voice/worker.mjs", import.meta.url), { type: "module" });
  worker.onerror = () => { quit(); tell("This browser could not start the voices. Please update it, or try another one.", true); };
  worker.onmessage = ({ data }) => {
    if (data.id !== turn) return;
    if (data.loading !== undefined) { $("bar").value = data.loading; tell(data.loading < 1 ? `Loading the natural voices: ${Math.round(data.loading * 100)} %. Only this first time.` : "Speaking..."); }
    else if (data.done !== undefined) { $("bar").value = data.done / data.of; tell(`Speaking: part ${data.done} of ${data.of}`); }
    else { working(false); data.wrong ? tell(data.wrong, true) : result(order, data); }
  };
  worker.postMessage({ id, order });
}
function quit() { turn += 1; worker?.terminate(); worker = undefined; working(false); }

$("text").value = typeof kept.text === "string" ? kept.text.slice(0, 5000) : "";
$("text").oninput = () => { counted(); keep(); };
$("pause").onclick = () => put(" [pause 1s] ");
$("example").onclick = () => { if ($("text").value.trim() && $("text").value !== EXAMPLE && !confirm("Put the example in place of your words?")) return; $("text").value = EXAMPLE; counted(); keep(); };
$("find").oninput = shelf; $("go").onclick = go; $("stop").onclick = () => { quit(); tell("Stopped."); };
for (const id of Object.keys(shownValue)) $(id).oninput = slid;
$("reset").onclick = () => { $("speed").value = 1; $("pitch").value = 1; $("volume").value = 100; $("strength").value = 1; slid(); };
$("style").onchange = () => { styled(); keep(); }; $("accent").onchange = keep; $("accent").value = ["american", "british"].includes(kept.accent) ? kept.accent : "auto";
chips(); shelf(); choose(voice); counted(); slid(); files();
