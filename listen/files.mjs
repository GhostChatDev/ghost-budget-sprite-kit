// The files of the listener. The engine is the one of the natural voices; the small Whisper and the detector of speech lie on the public
// branch listener-1 of our Ghost Auto Edit. Each is asked for by its exact commit and checked. Made by others: see LICENCES.md.
import { getter } from "../voice/fetch.mjs";
import { FILES as VOICE, FROM as VOICE_FROM, STORE as VOICE_STORE } from "../voice/natural/files.mjs";

const FROM = "https://raw.githubusercontent.com/GhostChatDev/ghost-auto-edit/34d4f156968980727c5be528263858fab65ba2c0", ENGINE = ["ort-api.mjs", "ort.mjs", "ort.wasm"];
export const STORE = VOICE_STORE; // the same box: who has the voices has the engine already
export const FILES = {
  ...Object.fromEntries(ENGINE.map((n) => [n, VOICE[n]])),
  "listener.onnx": [639335, "982c96dc518784fb9d19bc7f56cc8252473b020e4f2099f32049e4ad0b3b43e7"],
  "whisper-encoder.onnx": [16477869, "d0e0e8a97d1c35092d457e446dc7312bfd31b1b7c511cebd083c92a25da03759"],
  "whisper-decoder.onnx": [30730264, "ced2053c1aa8ff7048927197416a5c169f50010e7b280e5d564b46a991fca011"],
  "whisper-words.json": [1036584, "50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a"],
};
export const ALL = Object.keys(FILES), got = getter(FILES, (name) => (ENGINE.includes(name) ? VOICE_FROM : FROM), "The listener could not be loaded");
