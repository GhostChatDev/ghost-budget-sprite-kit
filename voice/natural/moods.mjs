// Feelings for the natural voices. Two things make one: the model is asked to talk in another way, and then our own math (shape.mjs)
// bends the melody, the loudness and the breath. What changes with a feeling: Scherer 2003; Murray and Arnott 1993.
// Asked of the model: pace; like: a voice whose way of talking is borrowed, and how much of it (the throat stays the same); loud: a full stop is read as "!".
// Our math: up, in half tones; wide, how big the hills of the melody are; drift, half tones from begin to end; tail, half tones in the last third of a second;
// shake, the tremble of the voice; db, loudness; punch, how far loud and soft lie apart; bright, dB above 2 kHz; smile, a shorter or longer throat; air, breath in the voice; whisper.
const mood = (m) => ({ pace: 1, like: null, loud: false, up: 0, wide: 1, drift: 0, tail: 0, shake: 0, db: 0, punch: 1, bright: 0, smile: 1, air: 0, whisper: 0, rest: 1, ...m });
export const MOODS = {
  warm: mood({ pace: 0.95, up: -0.3, wide: 1.12, tail: -0.5, db: -0.5, bright: -1, smile: 1.01, air: 0.03, rest: 1.15 }),
  happy: mood({ pace: 1.05, loud: true, up: 1.6, wide: 1.35, tail: 0.8, db: 1, punch: 1.12, bright: 1.5, smile: 1.035, rest: 0.9 }),
  excited: mood({ pace: 1.14, loud: true, up: 2.8, wide: 1.55, drift: 0.6, tail: 1.2, db: 2, punch: 1.2, bright: 2.5, smile: 1.04, rest: 0.75 }),
  curious: mood({ pace: 0.96, up: 0.8, wide: 1.3, drift: 0.8, tail: 2.6, smile: 1.015, rest: 1.25 }),
  sad: mood({ pace: 0.85, like: ["af_nicole", 0.15], up: -1.2, wide: 0.62, drift: -1, tail: -1.2, shake: 0.12, db: -3, punch: 0.88, bright: -3, smile: 0.985, air: 0.07, rest: 1.6 }),
  scared: mood({ pace: 1.07, up: 1.8, wide: 0.85, tail: 0.6, shake: 0.42, db: -1.5, bright: 0.5, air: 0.1, rest: 1.3 }),
  angry: mood({ pace: 1.03, loud: true, up: 0.7, wide: 1.3, drift: -0.6, tail: -1.8, db: 2.5, punch: 1.35, bright: 4, smile: 0.985, rest: 0.9 }),
  sleepy: mood({ pace: 0.84, like: ["af_nicole", 0.25], up: -1.4, wide: 0.7, drift: -0.8, tail: -1, db: -3.5, punch: 0.92, bright: -3, air: 0.09, rest: 1.8 }),
  whisper: mood({ pace: 0.92, like: ["af_nicole", 0.2], db: -5, bright: -3, whisper: 1, rest: 1.3 }),
};
/** A feeling at another strength: 0 is none, 1 as written, 1.5 very much. */
export function atStrength(name, much = 1) {
  const m = MOODS[name]; if (!m) return null; const none = mood({}), out = { ...m };
  for (const k of ["pace", "up", "wide", "drift", "tail", "shake", "db", "punch", "bright", "smile", "air", "rest"]) out[k] = none[k] + (m[k] - none[k]) * much;
  if (m.like) out.like = [m.like[0], m.like[1] * much]; out.loud = m.loud && much >= 0.5; return out;
}
/** The feeling that fits a sentence, by its marks and words; for "auto". Plain words stay plain. */
const SAYS = [
  ["whisper", /\b(?:whisper(?:ed|s|ing)?|shh+|hush|psst|quietly|secret(?:ly)?)\b/i],
  ["scared", /\b(?:afraid|scared|terrified|frighten(?:ed|ing)|trembl(?:ed|ing)|help me|monster|ghost|run away|don't hurt|nightmare|creak(?:ed|ing)?)\b/i],
  ["angry", /\b(?:angry|furious|how dare|get out|shut up|hate|liar|enough|rage|shout(?:ed|ing)|stop (?:it|that)|betrayed)\b/i],
  ["sad", /\b(?:sad(?:ly)?|cried|crying|tears?|wept|alone|lonely|goodbye|died|lost (?:him|her|them|everything)|miss(?:ed)? (?:you|him|her|them)|sorry|heartbroken|grave)\b/i],
  ["sleepy", /\b(?:sleepy|yawn(?:ed|ing)?|good ?night|fell asleep|bedtime|tired|lullaby)\b/i],
  ["happy", /\b(?:happy|happily|glad|laugh(?:ed|ing)?|smil(?:ed|ing)|wonderful|lovely|love|thank you|welcome|congratulations|birthday|joy|friends?)\b/i],
];
export function feelingOf(text) {
  const hit = SAYS.find(([, r]) => r.test(text))?.[0], calls = /!/.test(text), loud = /!{2,}|\b[A-Z]{4,}\b.*!/.test(text);
  if (hit === "happy") return loud ? "excited" : "happy"; if (hit && !/\b(?:not|never|no longer|isn't|wasn't|don't be) (?:\w+ )?$/i.test(text.slice(0, text.search(SAYS.find(([n]) => n === hit)[1])))) return hit;
  return loud || (calls && /\b(?:wow|amazing|yes|hooray|yay|we did it|let's go|look|incredible)\b/i.test(text)) ? "excited" : calls ? "happy" : /\?["”’)]*\s*$/.test(text) ? "curious" : "warm";
}
