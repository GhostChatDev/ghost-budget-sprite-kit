// Opens the models of the listener; the same in the page's worker and in Node. ort: the engine. file(name): the bytes of a file.
import { LANGUAGE_CODES } from "./languages.mjs";
import { Words } from "./tokens.mjs";
import { hear } from "./whisper.mjs";

export function listener(ort, file) {
  const once = (make) => { let p; return () => (p ??= make().catch((e) => { p = undefined; throw e; })); }, model = (name) => once(async () => ort.InferenceSession.create(await file(name), { executionProviders: ["wasm"], logSeverityLevel: 3 }));
  const m = { Tensor: ort.Tensor, listener: model("listener.onnx"), encoder: model("whisper-encoder.onnx"), decoder: model("whisper-decoder.onnx"), words: once(async () => new Words(JSON.parse(new TextDecoder().decode(await file("whisper-words.json"))))) };
  /** sound: one channel, 16000 numbers a second. language: a code such as "es", or "auto". -> { words: [{ at, to, text }], language } */
  return async (sound, { language = "auto", onPart, stop } = {}) => { const heard = { language: null }, words = await hear(m, sound, onPart, stop, LANGUAGE_CODES.indexOf(language), heard); return { words, language: heard.language === null ? null : LANGUAGE_CODES[heard.language] }; };
}
