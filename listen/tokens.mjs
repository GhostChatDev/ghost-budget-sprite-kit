// The speech model writes in numbers ("tokens"). These are its special ones (Whisper, all languages), and how numbers
// become words again. Sums only, no browser.
export const END = 50257, START = 50258, FIRST_LANGUAGE = 50259, LANGUAGES = 99, WRITE = 50359, NO_SPEECH = 50362, NO_TIMES = 50363;
// Languages written without spaces: Chinese, Japanese, Thai, Khmer, Lao, Burmese, Tibetan.
const NO_SPACES = new Set([50260, 50266, 50289, 50323, 50336, 50346, 50347]);
// Never written: signs that stand for noises and music, not words (from the model's own generation_config.json).
export const NEVER = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254];
export const SPACE = 220;

// Each letter of the word list stands for one byte.
const byte = new Map();
for (let b = 0, n = 0; b < 256; b++) byte.set(String.fromCodePoint((b > 32 && b < 127) || (b > 160 && b !== 173) ? b : 256 + n++), b);

export class Words {
          list = [];
  constructor(vocab) { for (const [w, i] of Object.entries(vocab)) this.list[i] = w; }
  text(tokens) {
    return new TextDecoder().decode(Uint8Array.from(tokens.filter((t) => t < END).flatMap((t) => [...(this.list[t] ?? "")].map((c) => byte.get(c) ?? 63))));
  }
  // The tokens of each word, with the signs that belong to it. Without spaces: short phrases.
  split(tokens, language) {
    const out = [], phrases = NO_SPACES.has(language);
    for (let from = 0, to = 1; to <= tokens.length; to++) {
      const text = this.text(tokens.slice(from, to));
      if (text.includes("\ufffd") && to < tokens.length) continue; // half a letter
      const last = out.at(-1), signs = !/[\p{L}\p{N}]/u.test(text);
      const joins = last && (phrases ? signs || ([...last.text].length < 8 && !/[\p{P}\s]$/u.test(last.text)) : !text.startsWith(" ") || (signs && !/^ ["'“¿¡([{-]/.test(text)) || !/[\p{L}\p{N}]/u.test(last.text));
      if (joins) { last.text += text; last.to = to; } else out.push({ text, from, to });
      from = to;
    }
    return out.map((w) => ({ ...w, text: w.text.trim() })).filter((w) => /[\p{L}\p{N}]/u.test(w.text));
  }
}

// Said again and again: where the same words come back a third time in a row, the model is stuck. Everything from the
// second time on is thrown away. Counted in tokens; returns how many to keep.
export function keep(tokens) {
  for (let at = 0; at < tokens.length; at++) for (let n = 1; n <= 24 && at + n * 3 <= tokens.length; n++) {
    const times = n < 3 ? 4 : 3; // "no, no, no" is something people say
    if (at + n * times > tokens.length) continue;
    let same = true;
    for (let i = n; same && i < n * times; i++) same = tokens[at + i] === tokens[at + i - n];
    if (same) return at + n;
  }
  return tokens.length;
}
