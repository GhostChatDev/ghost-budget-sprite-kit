// Speech for an AI: words, a voice and how it speaks, to a WAV file and its subtitles. The natural voices are fetched once (110 MB) and kept
// on this computer; the Instant voices are our own math and need nothing. The words themselves are never sent anywhere.
import { natural } from "../voice/node.mjs";
import { FEELINGS } from "../voice/math/feel.mjs";
import { mp3Of } from "../voice/mp3.mjs";
import { MOST, problemOf, srtOf, talk, wavOf } from "../voice/talk.mjs";
import { ACCENTS, STYLES, VOICES, voiceOf } from "../voice/voices.mjs";

const named = (list) => list.map((v) => `${v.name} (${v.about})`).join("; ");
const number = (minimum, maximum, description) => ({ type: "number", minimum, maximum, description });
export const voiceSpecs = () => [{
  name: "make_voice",
  description: `Speak English words as a 24 kHz mono WAV file, with subtitles (.srt): a storyteller, dialogue, a guide. In the text, [Walter] changes who speaks, [pause 1s] waits, [happy] changes the feeling, [auto] lets the words of each sentence decide. Natural voices: ${named(VOICES.filter((v) => v.mix))}. They load 110 MB once, and then need about as long as the speech lasts. Instant voices, ready at once, less natural: ${named(VOICES.filter((v) => !v.mix))}. Example: {"text":"Once upon a time, a little dragon lived by the sea.","voice":"Ada","feeling":"happy"}`,
  inputSchema: { type: "object", properties: {
    text: { type: "string", description: `The words, at most ${MOST} letters` },
    voice: { type: "string", enum: VOICES.map((v) => v.name), description: "Who speaks (default Nora)" },
    feeling: { type: "string", enum: ["auto", ...FEELINGS, ...Object.keys(STYLES)], description: `How it is spoken. Every voice: auto (each sentence by its words; good for stories) or ${FEELINGS.join(", ")}. Natural voices also: ${Object.keys(STYLES).join(", ")}` },
    strength: number(0, 1.5, "how strong the feeling of a natural voice is, 1 is normal"), accent: { type: "string", enum: ACCENTS, description: "of a natural voice; auto is its own" },
    format: { type: "string", enum: ["wav", "mp3"], description: "wav (default), or mp3: about six times smaller" },
    speed: number(0.5, 2, "1 is normal"), pitch: number(0.7, 1.4, "1 is normal, higher is a smaller speaker"), volume: number(10, 150, "percent, 100 is normal"),
  }, required: ["text"], additionalProperties: false },
}];
/** save(ending, bytes) -> { path, size } */
export async function runMakeVoice(args, save) {
  const wrong = problemOf(args) ?? (args.format === undefined || ["wav", "mp3"].includes(args.format) ? null : "The format is wav or mp3."); if (wrong) return { problem: wrong };
  let made; try { made = await talk(args, { natural }); } catch (e) { return { problem: e.message }; }
  const mp3 = args.format === "mp3", file = mp3 ? save(".mp3", mp3Of(made.wave, 96)) : save(".wav", wavOf(made.wave, made.rate)), srt = save(".srt", new TextEncoder().encode(srtOf(made.lines)));
  return { text: JSON.stringify({ [mp3 ? "mp3Path" : "wavPath"]: file.path, srtPath: srt.path, sizeBytes: file.size, durationSeconds: Number(made.seconds.toFixed(2)), sampleRate: made.rate, channels: 1, voice: voiceOf(args.voice).name,
    lines: made.lines.slice(0, 60).map((l) => ({ at: Number(l.at.toFixed(2)), to: Number(l.to.toFixed(2)), voice: voiceOf(l.voice).name, text: l.text })), ...(made.notes.length ? { notes: made.notes } : {}) }) };
}
