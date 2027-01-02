// A recording for an AI: written down with its times (make_transcript), or cleaned (make_clean_sound). The sound is a WAV file that lies in the
// output folder; it is never sent anywhere. The listener is fetched once (64 MB, less when the voices are there) and kept; the cleaner is our own math.
import fs from "node:fs";
import path from "node:path";
import { CHANGES } from "../clean/change.mjs";
import { clean, LONGEST, NOISE, problemOf } from "../clean/clean.mjs";
import { linesOf, srt, textOf, vtt } from "../listen/captions.mjs";
import { LANGUAGE_CODES } from "../listen/languages.mjs";
import { openListener } from "../listen/node.mjs";
import { RATE } from "../listen/mel.mjs";
import { readWav, resampled } from "../listen/wav.mjs";
import { mp3Of, MP3_RATE } from "../voice/mp3.mjs";
import { wavOf } from "../voice/talk.mjs";

const MOST = 700 * 1024 * 1024, MINUTES = 60, HOW = "For an MP3 or a video first run: ffmpeg -i talk.mp4 -ac 1 talk.wav";
const sound = { type: "string", description: `Plain name of a WAV file in the output folder, such as talk.wav. ${HOW}` };
export const soundInSpecs = () => [{
  name: "make_transcript", description: `Write down what is said in a recording (WAV, up to ${MINUTES} minutes, 99 languages, finds the language itself): a text and subtitles with times. A small listener: read the words once, names can be wrong. Without "sound" it names the WAV files that are there; then say {"sound":"talk.wav"}. Example: {}`,
  inputSchema: { type: "object", properties: { sound, language: { type: "string", enum: ["auto", ...LANGUAGE_CODES], description: "the language spoken, default auto" } }, additionalProperties: false },
}, {
  name: "make_clean_sound", description: `Clean a recording (WAV, up to ${LONGEST / 60} minutes): a steady noise away, long pauses shorter, evenly loud; or change the voice. Says what was done. Without "sound" it names the WAV files that are there; then say {"sound":"talk.wav","noise":"strong","pause":0.5}. Example: {}`,
  inputSchema: { type: "object", properties: { sound, noise: { type: "string", enum: Object.keys(NOISE), description: "how much of a steady noise goes, default normal" }, pause: { type: "number", minimum: 0, maximum: 3, description: "longest pause in seconds, default 0.6; 0 leaves all" }, loudness: { type: "number", minimum: -30, maximum: 0, description: "LUFS, default -16; 0 leaves it" },
    voice: { type: "string", enum: Object.keys(CHANGES), description: "another voice, default none" }, format: { type: "string", enum: ["wav", "mp3"], description: "default wav" } }, additionalProperties: false },
}];
/** Only a plain WAV file straight in the output folder: no folders in the name, no links. */
function opened(name, outDir) {
  if (typeof name !== "string" || !/^[^/\\\0]{1,200}\.wav$/i.test(name) || name.startsWith(".")) throw new Error(`"sound" is the plain name of a WAV file in the output folder, such as talk.wav. ${HOW}`);
  const full = path.join(outDir, name); let info; try { info = fs.lstatSync(full); } catch { throw new Error(`There is no ${name} in the output folder; put it into ${outDir} first.`); }
  if (!info.isFile()) throw new Error(`${name} is not a plain file.`); if (info.size > MOST) throw new Error(`${name} is over 700 MB.`); return readWav(new Uint8Array(fs.readFileSync(full)));
}
const bytes = (t) => new TextEncoder().encode(t), two = (n) => Number(n.toFixed(2));
/** save(ending, bytes) -> { path, size } */
export async function runSoundIn(name, args, outDir, save) {
  try {
    if (args.sound === undefined) { let there = []; try { there = fs.readdirSync(outDir).filter((f) => /^[^.].*\.wav$/i.test(f)); } catch { /* no folder yet */ } return { text: `The output folder is ${outDir}. ${there.length ? `WAV files there: ${there.slice(0, 50).join(", ")}.` : `There is no WAV file yet; put one into it. ${HOW}`}` }; }
    const wrong = name === "make_clean_sound" ? problemOf(args) : null; if (wrong) return { problem: wrong };
    const { wave, rate } = opened(args.sound, outDir);
    if (name === "make_transcript") {
      if (wave.length > MINUTES * 60 * rate) return { problem: `This sound is longer than ${MINUTES} minutes. Cut it into parts.` };
      const heard = await (await openListener())(resampled(wave, rate, RATE), { language: args.language ?? "auto" }), lines = linesOf(heard.words); if (!lines.length) return { problem: "No clear speech was heard in this sound." };
      const text = textOf(lines), files = { txtPath: save(".txt", bytes(`${text}\n`)).path, srtPath: save(".srt", bytes(srt(lines))).path, vttPath: save(".vtt", bytes(vtt(lines))).path };
      return { text: JSON.stringify({ ...files, language: heard.language, durationSeconds: two(wave.length / rate), text: text.slice(0, 6000), lines: lines.slice(0, 80).map((l) => ({ at: two(l.at), to: two(l.to), text: l.text })), ...(lines.length > 80 ? { more: `${lines.length - 80} more lines are in the files` } : {}) }) };
    }
    const r = clean(wave, rate, args), mp3 = args.format === "mp3", file = mp3 ? save(".mp3", mp3Of(resampled(r.wave, rate, MP3_RATE), 128)) : save(".wav", wavOf(r.wave, rate));
    return { text: JSON.stringify({ [mp3 ? "mp3Path" : "wavPath"]: file.path, sizeBytes: file.size, durationSeconds: two(r.seconds), beforeSeconds: two(r.was), pausesRemovedSeconds: two(r.removed), loudnessLufs: { before: two(r.loudness[0]), after: two(r.loudness[1]) }, steadyNoise: r.noise === null ? "none found" : `found at ${r.noise.toFixed(0)} dB and turned down` }) };
  } catch (e) { return { problem: e.message }; }
}
