// The listener in Node, for the AI tool and the terminal: its files are fetched once (64 MB, 49 MB when the voices are there), checked and kept.
import { engineInNode, inFolder } from "../voice/keep.mjs";
import { folder } from "../voice/node.mjs";
import { FILES, got } from "./files.mjs";
import { listener } from "./open.mjs";

const file = inFolder(FILES, folder, got.fetched);
let there;
export const openListener = () => (there ??= engineInNode(file, folder).then((ort) => listener(ort, file)).catch((e) => { there = undefined; throw e; }));
