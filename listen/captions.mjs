// Words with their times to lines people can read: subtitles (SRT, VTT) and a text with paragraphs. Sums only.
const ENDS = /[.!?…。！？]["”’)]*$/, SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u;
const join = (a, b) => (!a ? b : SPACELESS.test(a.at(-1)) && SPACELESS.test(b[0]) ? a + b : `${a} ${b}`);
/** Lines of at most `most` letters and 6 seconds; a new one after a sentence, a pause, or a comma when it is nearly full. */
export function linesOf(words, most = 74) {
  const out = []; let now = null;
  for (const w of words) {
    const text = w.text.trim(); if (!text) continue;
    if (now && (w.at - now.to > 0.7 || join(now.text, text).length > most || w.to - now.at > 6 || ENDS.test(now.text) || (/[,;:，、]$/.test(now.text) && now.text.length > most * 0.6))) { out.push(now); now = null; }
    if (now) { now.text = join(now.text, text); now.to = Math.max(now.to, w.to); } else now = { at: w.at, to: w.to, text };
  }
  if (now) out.push(now);
  return out.map((l, i) => ({ ...l, to: Math.max(l.at + 0.3, Math.min(Math.max(l.to, l.at + 1), out[i + 1]?.at ?? Infinity)) })); // long enough to read, never over the next
}
const clock = (s, dot) => { const ms = Math.round(Math.max(0, s) * 1000), two = (n) => String(n).padStart(2, "0"); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${dot}${String(ms % 1000).padStart(3, "0")}`; };
/** A long line stands on two rows. */
const rows = (t) => { if (t.length <= 42) return t; const middle = t.length / 2, gaps = [...t.matchAll(/ /g)].map((m) => m.index); if (!gaps.length) return t; const cut = gaps.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a)); return `${t.slice(0, cut)}\n${t.slice(cut + 1)}`; };
export const srt = (lines) => lines.map((l, i) => `${i + 1}\n${clock(l.at, ",")} --> ${clock(l.to, ",")}\n${rows(l.text)}\n`).join("\n");
export const vtt = (lines) => `WEBVTT\n\n${lines.map((l) => `${clock(l.at, ".")} --> ${clock(l.to, ".")}\n${rows(l.text).replaceAll("&", "&amp;").replaceAll("<", "&lt;")}\n`).join("\n")}`;
/** The plain text: a new paragraph after a pause of 1.6 seconds, or a full stop when the paragraph is long. */
export function textOf(lines) { let out = "", last = null, long = 0; for (const l of lines) { if (last && (l.at - last.to > 1.6 || (long > 500 && ENDS.test(last.text)))) { out += "\n\n"; long = 0; out += l.text; } else out = join(out, l.text); long += l.text.length; last = l; } return out; }
