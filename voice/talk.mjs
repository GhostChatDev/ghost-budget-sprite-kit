// A whole text to one sound: cut into sentences, each spoken by its voice, joined with pauses. The voices are handed in, so the page,
// the AI tool and the tests use the same code. Marks in the text: [pause], [pause 2s], [Nora] changes the voice, [happy] the feeling, [auto] lets the words decide.
import { FEELINGS } from "./math/feel.mjs";
import { level } from "./math/level.mjs";
import { speak } from "./math/speak.mjs";
import { feelingOf, MOODS } from "./natural/moods.mjs";
import { ACCENTS, STYLES, stylesOf, voiceOf } from "./voices.mjs";

export const RATE = 24000, MOST = 5000, PIECE = 260;
const FEELS = FEELINGS, GAP = 0.26, LINE = 0.55;
const clamp = (v, lo, hi, or) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.min(hi, Math.max(lo, Number(v))) : or);

/** Each sentence alone, with the stillness around it. */
const sentences = (text) => text.match(/[^.!?…]+(?:[.!?…]+["”’)]*(?=\s|$)|[.!?…]+(?=\S)|$)|[.!?…]+/g)?.reduce((l, p) => (l.length && !/\s$/.test(l.at(-1)) && !/^\s/.test(p) ? [...l.slice(0, -1), l.at(-1) + p] : [...l, p]), []) ?? [];
/** Sentences, joined up to PIECE letters; a longer one is cut at a comma or a space. */
export function pieces(text, most = PIECE) {
  const out = []; let now = "";
  for (let part of sentences(text)) {
    while (part.length > most) { const cut = Math.max(part.lastIndexOf(", ", most - 2) + 1, 0) || part.lastIndexOf(" ", most) || most, at = cut > 0 ? cut : most; if (now.trim()) out.push(now.trim()); now = ""; out.push(part.slice(0, at).trim()); part = part.slice(at); }
    if (now && now.length + part.length > most) { out.push(now.trim()); now = ""; }
    now += part;
  }
  if (now.trim()) out.push(now.trim());
  return out.filter((p) => /[\p{Script=Latin}\p{N}]/u.test(p));
}

/** Neighbours with the same feeling stay together, so they are spoken in one breath. */
function felt(line) { const out = []; for (const s of sentences(line)) { const feeling = feelingOf(s), last = out.at(-1); if (last?.feeling === feeling) last.text += s; else out.push({ text: s, feeling }); } return out; }

/** The text as a list of { text, voice, feeling } and { pause }, and what was not understood. */
export function plan(text, { voice = "nora", feeling } = {}) {
  const steps = [], odd = []; let who = voiceOf(voice), how = feeling;
  const say = (t) => t.split(/\n\s*\n|\n/).forEach((line, i) => { if (i) steps.push({ pause: LINE }); const flat = line.replace(/\s+/g, " "); for (const part of how === "auto" ? felt(flat) : [{ text: flat, feeling: how }]) for (const p of pieces(part.text)) steps.push({ text: p, voice: who, feeling: part.feeling }); });
  let at = 0;
  for (const m of text.matchAll(/\[([^\]\n]{1,40})\]/g)) {
    say(text.slice(at, m.index)); at = m.index + m[0].length;
    const word = m[1].trim().toLowerCase(), wait = /^pause(?:\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)?)?$/.exec(word);
    if (wait) steps.push({ pause: clamp(wait[1], 0, 10, 0.8) });
    else if (voiceOf(word)) { who = voiceOf(word); how = feeling === "auto" || who.id === voiceOf(voice)?.id ? feeling : undefined; }
    else if (word === "auto" || FEELS.includes(word) || Object.hasOwn(STYLES, word)) { how = word; if (!stylesOf(who, FEELS).includes(word)) odd.push(`${who.name} has no "${word}"`); }
    else odd.push(`[${m[1]}] is no voice, feeling or pause and was left out`);
  }
  say(text.slice(at));
  const strange = [...new Set(text.replace(/\[[^\]\n]*\]/g, "").match(/[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{M}\s]/gu) ?? [])];
  if (strange.length) odd.push(`only English can be read; left out: ${strange.slice(0, 8).join(" ")}`);
  return { steps, odd: [...new Set(odd)] };
}

/** What is wrong with an order, in plain words, or null. */
const RANGES = { speed: [0.5, 2], pitch: [0.7, 1.4], volume: [10, 150], strength: [0, 1.5] };
export function problemOf({ text, voice, feeling, accent, ...numbers } = {}) {
  if (typeof text !== "string" || !text.trim()) return "Write the words to speak.";
  if (text.length > MOST) return `That is ${text.length} letters; ${MOST} at a time is the most.`;
  const who = voiceOf(voice); if (!who) return `There is no voice "${String(voice).slice(0, 40)}".`;
  if (feeling && !stylesOf(who, FEELS).includes(feeling)) return `${who.name} can speak: ${stylesOf(who, FEELS).join(", ")}.`;
  if (accent && !ACCENTS.includes(accent)) return `An accent is one of: ${ACCENTS.join(", ")}.`;
  for (const [key, [lo, hi]] of Object.entries(RANGES)) if (numbers[key] !== undefined && !(numbers[key] >= lo && numbers[key] <= hi)) return `"${key}" goes from ${lo} to ${hi}.`;
  return plan(text, { voice, feeling }).steps.some((s) => s.text) ? null : "There is nothing in it that can be read aloud in English.";
}

/** order: { text, voice, feeling, speed 0.5-2, pitch 0.7-1.4, volume 10-150, strength of the feeling 0-1.5, accent }. natural(): gives the speaker of natural/model.mjs.
 * told(done, all) after each piece; stop() true ends it. -> { wave, rate, seconds, lines: [{ at, to, text, voice }], notes } */
export async function talk(order, { natural, told = () => {}, stop = () => false }) {
  const wrong = problemOf(order); if (wrong) throw new Error(wrong);
  const { speed = 1, pitch = 1, volume = 100, strength = 1, accent = "auto" } = order;
  const { steps, odd } = plan(order.text, order), all = steps.filter((s) => s.text).length, parts = [], lines = [], strange = new Set(); let at = 0, done = 0, spoke = false;
  const still = (s) => { const n = Math.round(s * RATE); parts.push(new Float32Array(n)); at += n; };
  for (const s of steps) {
    if (stop()) throw new Error("Stopped.");
    if (s.pause !== undefined) { still(s.pause); spoke = false; continue; }
    const v = s.voice, style = stylesOf(v, FEELS).includes(s.feeling) ? s.feeling : undefined, mood = v.mix ? MOODS[style] : undefined; let wave;
    if (spoke) still((GAP / speed) * (mood ? 1 + (mood.rest - 1) * strength : 1));
    if (v.mix) {
      const [pace, high] = STYLES[mood ? "normal" : style ?? "normal"], got = await (await natural()).speak(s.text, { mix: v.mix, british: accent === "auto" ? v.british : accent === "british", feeling: mood && style, strength, speed: speed * pace * (v.pace ?? 1), pitch: pitch * high * (v.pitch ?? 1) });
      wave = got.wave; got.strange.forEach((w) => strange.add(w));
    } else wave = speak(s.text, { way: { ...v.way, high: v.way.high * pitch }, pace: speed, rate: RATE, feeling: style ?? v.feeling }).wave;
    if (wave.length) { lines.push({ at: at / RATE, to: (at + wave.length) / RATE, text: s.text, voice: v.id }); parts.push(wave); at += wave.length; spoke = true; }
    told(++done, all);
  }
  const whole = new Float64Array(at); let to = 0; for (const p of parts) { whole.set(p, to); to += p.length; }
  const wave = level(whole, RATE); if (volume !== 100) for (let i = 0; i < wave.length; i++) wave[i] = Math.max(-0.98, Math.min(0.98, wave[i] * volume / 100));
  return { wave, rate: RATE, seconds: at / RATE, lines, notes: [...odd, ...(strange.size ? [`read by our spelling rules, so listen to: ${[...strange].slice(0, 12).join(", ")}`] : [])] };
}

/** A WAV file, 16 bit, one channel. */
export function wavOf(wave, rate = RATE) {
  const b = new DataView(new ArrayBuffer(44 + wave.length * 2)), word = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF"); b.setUint32(4, 36 + wave.length * 2, true); word(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); word(36, "data"); b.setUint32(40, wave.length * 2, true);
  for (let i = 0; i < wave.length; i++) b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, wave[i])) * 32767), true);
  return new Uint8Array(b.buffer);
}
/** Subtitles of what was spoken, a line for each piece. */
export function srtOf(lines) {
  const t = (s) => { const ms = Math.round(s * 1000), two = (n) => String(n).padStart(2, "0"); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`; };
  return lines.map((l, i) => `${i + 1}\n${t(l.at)} --> ${t(l.to)}\n${l.text}\n`).join("\n");
}
