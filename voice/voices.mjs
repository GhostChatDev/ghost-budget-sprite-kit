// Every voice a person can choose. mix: a natural voice, made from one or more of the model's voices by share (Kokoro, free, made by others).
// way: an instant voice, made by our own math, nothing to load. pitch: higher is a smaller throat. Tests: tests/voice.test.mjs
import { WAYS } from "./math/speak.mjs";

const nat = (id, name, group, face, about, mix, more = {}) => ({ id, name, group, face, about, mix, ...more });
const own = (id, name, face, about, way, more = {}) => ({ id, name, group: "Instant", face, about, way: { ...WAYS[way], ...more.way }, feeling: more.feeling ?? "warm" });
export const GROUPS = ["Storytellers", "Heroes", "Helpers", "Kids and creatures", "Instant"];
export const VOICES = [
  nat("nora", "Nora", "Storytellers", "grandma", "Warm and clear, good for any text", { af_heart: 1 }),
  nat("edith", "Edith", "Storytellers", "small", "Calm British storyteller", { bf_emma: 1 }, { british: true }),
  nat("walter", "Walter", "Storytellers", "grandpa", "Old and slow, by the fire", { bm_george: 2, am_michael: 1 }, { british: true, pitch: 0.93, pace: 0.92 }),
  nat("hazel", "Hazel", "Storytellers", "farmer", "Soft and close, for the night", { af_nicole: 1 }),
  nat("rowan", "Rowan", "Storytellers", "adventurer", "Lively British tales", { bm_fable: 1 }, { british: true }),
  nat("mira", "Mira", "Heroes", "princess", "Bright and full of life", { af_bella: 1 }),
  nat("gareth", "Gareth", "Heroes", "knight", "A steady knight", { am_fenrir: 1 }, { pitch: 0.96 }),
  nat("kira", "Kira", "Heroes", "ninja", "Cool and quick", { af_kore: 2, af_nova: 1 }, { pace: 1.05 }),
  nat("torvald", "Torvald", "Heroes", "viking", "Deep and strong", { am_fenrir: 1, am_michael: 1 }, { pitch: 0.86, pace: 0.97 }),
  nat("finn", "Finn", "Heroes", "pirate", "Cheeky and young", { am_puck: 1 }, { pitch: 1.03 }),
  nat("isolde", "Isolde", "Heroes", "archer", "Noble British voice", { bf_isabella: 1 }, { british: true }),
  nat("sam", "Sam", "Helpers", "astronaut", "Friendly guide for games and videos", { am_michael: 1 }),
  nat("alma", "Alma", "Helpers", "doctor", "Kind and careful", { af_sarah: 1 }),
  nat("june", "June", "Helpers", "chef", "Cheerful, for recipes and how-tos", { af_aoede: 1 }),
  nat("vera", "Vera", "Helpers", "police", "Plain and exact", { af_alloy: 1, af_nova: 1 }),
  nat("pip", "Pip", "Kids and creatures", "skater", "A small voice, curious", { af_heart: 1, af_aoede: 1 }, { pitch: 1.24 }),
  nat("tilly", "Tilly", "Kids and creatures", "surprise", "A little girl, quick", { af_bella: 1, bf_emma: 1 }, { pitch: 1.3, pace: 1.03 }),
  nat("nim", "Nim", "Kids and creatures", "wizard", "An elf from the wood", { am_puck: 1, af_nicole: 1 }, { pitch: 1.16 }),
  nat("grumm", "Grumm", "Kids and creatures", "samurai", "A giant, very deep", { am_fenrir: 1, bm_george: 1 }, { pitch: 0.74, pace: 0.9 }),
  own("ada", "Ada", "clay", "Math voice with nine feelings", "her"),
  own("otto", "Otto", "knight-classic", "Math voice, a man", "him"),
  own("bolt", "Bolt", "robot", "A robot", "robot"),
  own("minnow", "Minnow", "knight-round", "A child", "child", { feeling: "happy" }),
  own("boulder", "Boulder", "knight-bricks", "A giant", "giant"),
  own("squeak", "Squeak", "knight-pixel", "A mouse", "mouse", { feeling: "excited" }),
];
export const voiceOf = (name) => { const n = String(name ?? "nora").trim().toLowerCase(); return VOICES.find((v) => v.id === n || v.name.toLowerCase() === n); };

// A style only sets how fast and how high a natural voice speaks; the nine feelings (natural/moods.mjs, math/feel.mjs) are for every voice.
export const STYLES = { normal: [1, 1], calm: [0.9, 0.985], story: [0.93, 1], lively: [1.08, 1.03], quick: [1.2, 1] };
/** What can be chosen for this voice. auto: each sentence gets the feeling that fits its words. */
export const stylesOf = (voice, feelings) => ["auto", ...(voice.mix ? Object.keys(STYLES) : []), ...feelings];
export const ACCENTS = ["auto", "american", "british"];
