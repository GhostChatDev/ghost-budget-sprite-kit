// The natural voices in Node, for the AI tool and the terminal: the files are fetched once, checked, and kept in the cache folder of this computer.
import { cacheOf, engineInNode, inFolder } from "./keep.mjs";
import { fetched, FILES, STORE } from "./natural/files.mjs";
import { naturalVoice } from "./natural/model.mjs";

export const folder = () => process.env.COMET_KIT_VOICES || cacheOf(STORE);
export const file = inFolder(FILES, folder, fetched);
let there;
export const natural = () => (there ??= engineInNode(file, folder).then((ort) => naturalVoice(ort, file)).catch((e) => { there = undefined; throw e; }));
