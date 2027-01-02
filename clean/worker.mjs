// Cleans beside the page. In: { id, wave, rate, order, format }. Out: how far, the file with what was done, or what went wrong.
import { resampled } from "../listen/wav.mjs";
import { MP3_RATE } from "../voice/mp3.mjs";
import { fileOf } from "../voice/formats.mjs";
import { clean } from "./clean.mjs";

onmessage = async ({ data: { id, wave, rate, order, format } }) => {
  try {
    const { wave: made, ...facts } = clean(wave, rate, order, (p) => postMessage({ id, part: p })), to = format === "wav" ? rate : MP3_RATE, file = await fileOf(resampled(made, rate, to), to, format, true);
    postMessage({ id, file, ...facts }, [file.buffer]);
  } catch (e) { postMessage({ id, wrong: e?.message || "That did not work. Please try again." }); }
};
