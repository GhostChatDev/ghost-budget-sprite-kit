// The files of the natural voices. They lie on the branch voice-1 of this repository and are asked for by the exact commit;
// each one must have the size and the SHA-256 written here, or it is not used. Made by others: see LICENCES.md.
import { getter } from "../fetch.mjs";

export const FROM = "https://raw.githubusercontent.com/GhostChatDev/Comet-Kit/f3c3238a580fd5db6e98a219eba3a8aa9ec0ae02920059e050d0cbefc33f1fd3";
export const STORE = "comet-kit-voice-1";
// name: [bytes, sha256]
export const FILES = {
  "af_alloy.bin": [522240, "c4a6b876047fd7fb472edf4ebd63cfac7c3b958a7cae7c106e8f038ca6308c45"],
  "af_aoede.bin": [522240, "4a004c33430762e2461eedb2013fad808ef4ab3121f5300f554476caf58d8361"],
  "af_bella.bin": [522240, "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b"],
  "af_heart.bin": [522240, "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b"],
  "af_kore.bin": [522240, "9be5221b6a941c04b561959b8ff0b06e809444dcc4ab7e75a7b23606f691819e"],
  "af_nicole.bin": [522240, "cd2191ab31b914ed7b318416b0e4440fdf392ddad9106a060819aa600a64f59a"],
  "af_nova.bin": [522240, "18778272caa0d0eebaea251c35fd635f038434f9eee5e691d02a174bd328414f"],
  "af_sarah.bin": [522240, "4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a"],
  "am_fenrir.bin": [522240, "c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43"],
  "am_michael.bin": [522240, "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1"],
  "am_puck.bin": [522240, "fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0"],
  "bf_emma.bin": [522240, "669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73"],
  "bf_isabella.bin": [522240, "3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f"],
  "bm_fable.bin": [522240, "f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1"],
  "bm_george.bin": [522240, "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc"],
  "kokoro.onnx": [92361116, "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"],
  "ort-api.mjs": [53725, "c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234"],
  "ort.mjs": [24738, "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3"],
  "ort.wasm": [14848852, "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d"],
  "words-gb.txt": [2008016, "45125bd05a9b5b23a745241b04dab175a046bed1485bd0924c3d1aab6e6adf36"],
  "words-us.txt": [2142876, "644de3bfa91094a4b6d2efec7594717f14e313ccd2dcd232778b25f92122989c"],
};
/** What everybody needs once: the engine, the model and one word list. */
export const FIRST = ["ort-api.mjs", "ort.mjs", "ort.wasm", "kokoro.onnx", "words-us.txt"];
export const sizeOf = (names) => names.reduce((n, name) => n + FILES[name][0], 0);

export const got = getter(FILES, () => FROM, "The natural voices could not be loaded", ", or take an instant voice");
export const checked = got.checked, fetched = got.fetched;
