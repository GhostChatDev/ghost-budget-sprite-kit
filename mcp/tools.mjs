// Tool implementations for comet-kit MCP server. Runs inside a worker thread per call.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "../audio/render.mjs";
import { validateRecipe, KINDS } from "../audio/sfx.mjs";
// Sound/music templates are loaded through mcp/templates3d.mjs together with the 3D templates.
import { findProblems } from "./validate.mjs";
import { tooHeavy } from "./heavy.mjs";
import { buildModel } from "../cad/model.mjs";
import { loadManifold } from "../cad/shapes.mjs";
import { toStl } from "../cad/stl.mjs";
import { toGlb } from "../cad/glb.mjs";
import { encodePng, meshPreviewPng, spritePreviewPng, spriteStripPng } from "./png.mjs";
import { makeTurnSheet } from "../site/turn-sheet.js";
import { lookSpecs, runLookTool } from "./tools_look.mjs";
import { checkPartRecipe, isPart, partSpecs, runMakePart } from "./tools_part.mjs";
import { createSpecs, runCreateTool } from "./tools_create.mjs";
import { measureSpecs, readStepsFrom, runMeasureTool } from "./tools_measure.mjs";
import { isPixel, lookAtPixel, pixelSpecs, runMakeSheet } from "./tools_pixel.mjs";
import { packSpecs, runMakePack } from "./tools_pack.mjs";
import { intoProject } from "./project.mjs";
import { writeFrames } from "./godot_frames.mjs";
import { runTemplateTool, templateSpecs } from "./tools_templates.mjs";
import { heroSpecs, runHeroTool } from "./tools_hero.mjs";
import { own } from "./own_tools.mjs";
import { runSoundIn, soundInSpecs } from "./tools_sound_in.mjs";
import { runMakeVoice, voiceSpecs } from "./tools_voice.mjs";
import { isPerson, lookAtPerson, personRules, personSpecs, runMakePerson } from "./tools_person.mjs";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MAX_ARGS_BYTES = 65536, MAX_FILE_BYTES = 40 * 1024 * 1024, MAX_MUSIC_LEN = 45, MIN_MUSIC_LEN = 4;
export const FORBIDDEN_PATH_KEYS = new Set(["path", "file", "filename", "filepath", "folder", "out", "output", "outdir", "dir", "directory"]);

export const clampSentence = (s) => {
  const first = String(s || "The recipe could not be used; check its fields.").split(/\n/)[0].replace(/\s+/g, " ").trim();
  const one = first.split(/(?<=\.)\s+/)[0];
  return one.endsWith(".") ? one : `${one}.`;
};
const slugOf = (s) => String(s || "item").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";

export function recipeRulesText() {
  const recipesMd = fs.readFileSync(path.join(ROOT_DIR, "RECIPES.md"), "utf8");
  const soundRules = `

## Sound and music recipes (Comet Kit: Sounds)
- Sound effect: {"kind":"sword","seed":1,...}. Common fields: kind, seed (0..4294967295 integer), variations (1..64 integer), length (seconds).
- Sound kinds: ${KINDS.join(", ")}. Call list_templates to see ready examples and get_template to copy one recipe.
- How to work: write a recipe, check_recipe it, then look at it. Mend what is weak with change_part (or rewrite the recipe to add parts) and look again, at least once.
- Music recipe: {"kind":"music","style":"synthwave","tempo":104,"mood":"dark","length":32,"loop":false,"seed":7}. tempo 80-118 BPM (chiptune up to 170); mood dark, neon, melancholy or driving; style synthwave, outrun, dreamwave or chiptune (old game machines); length 4-45 seconds on the server; loop true for a seamless loop (echo folded into the start).
`;
  return recipesMd + soundRules;
}

// Every make_* tool, change_hero and an own tool that asks for it can also write into the game.
const writes = (name) => name.startsWith("make_") || name === "change_hero" || own.writes.includes(name);

const INTO = {
  into: { type: "string", description: "A folder in the game's Godot project, such as art or sound (needs --project and \"as\")" },
  as: { type: "string", description: "Plain file name in the game, such as frog; a remake replaces only Comet Kit's own file" },
};

export function buildToolSpecs() {
  const recipeProp = (desc) => ({ type: "object", description: desc });
  const specs = [
    ...createSpecs,
    ...templateSpecs,
    { name: "check_recipe", description: "Check a 3D/sprite recipe or sound/music recipe and return ok, or one sentence saying what to change. Example: {\"recipe\":{\"kind\":\"sword\",\"weight\":\"heavy\"}}", inputSchema: { type: "object", properties: { recipe: recipeProp("The recipe JSON to check") }, required: ["recipe"], additionalProperties: false } },
    { name: "make_3d", description: "Build a smooth 3D model from a recipe and save STL and GLB files plus a preview PNG in the output folder. Example: {\"recipe\":{\"name\":\"cube\",\"size\":[8,8,8],\"palette\":{\"red\":\"#b5402f\"},\"parts\":[{\"name\":\"body\",\"shape\":\"box\",\"at\":[1,1,1],\"size\":[6,6,6],\"colour\":\"red\"}]},\"heightCm\":8}", inputSchema: { type: "object", properties: { recipe: recipeProp("3D recipe with name, size, palette and parts"), heightCm: { type: "number", minimum: 1, maximum: 30, description: "Print height in cm (1-30, default 8)" } }, required: ["recipe"], additionalProperties: false } },
    { name: "make_sprite", description: "Turn a 3D/sprite recipe into a PNG sprite strip (h slices of w x l) and sidecar JSON, plus a preview PNG. Example: {\"recipe\":{\"name\":\"gem\",\"size\":[12,12,12],\"palette\":{\"blue\":\"#3f6fa8\"},\"parts\":[{\"name\":\"gem\",\"shape\":\"sphere\",\"at\":[1,1,1],\"size\":[10,10,10],\"colour\":\"blue\"}]}}", inputSchema: { type: "object", properties: { recipe: recipeProp("3D recipe with name, size, palette and parts") }, required: ["recipe"], additionalProperties: false } },
    { name: "make_sound", description: "Render a sound effect recipe to a 44.1 kHz stereo 16-bit WAV file in the output folder. Example: {\"recipe\":{\"kind\":\"sword\",\"weight\":\"heavy\",\"material\":\"rusty\",\"seed\":7}}", inputSchema: { type: "object", properties: { recipe: recipeProp("Sound recipe (kind must not be music)") }, required: ["recipe"], additionalProperties: false } },
    { name: "make_song", description: "Render a synthwave song or seamless loop to a 44.1 kHz stereo 16-bit WAV file (length 4-45 seconds). Example: {\"recipe\":{\"kind\":\"music\",\"tempo\":104,\"mood\":\"neon\",\"length\":16,\"seed\":7}}", inputSchema: { type: "object", properties: { recipe: recipeProp("Music recipe"), loop: { type: "boolean", description: "Override seamless loop flag" } }, required: ["recipe"], additionalProperties: false } },
    ...voiceSpecs(),
    ...soundInSpecs(),
    ...lookSpecs(recipeProp),
    ...partSpecs(recipeProp),
    ...measureSpecs(recipeProp),
    ...pixelSpecs(recipeProp),
    ...packSpecs,
    ...heroSpecs,
    ...personSpecs(recipeProp),
    ...own.specs,
  ];
  return specs.map((s) => (writes(s.name) ? { ...s, inputSchema: { ...s.inputSchema, properties: { ...s.inputSchema.properties, ...INTO } } } : s));
}

export const okText = (text, extra = []) => ({ content: [{ type: "text", text }, ...extra] });
export const fail = (sentence) => ({ content: [{ type: "text", text: clampSentence(sentence) }], isError: true });

const KINDS_OF = { object: (v) => typeof v === "object" && !Array.isArray(v), array: Array.isArray, string: (v) => typeof v === "string", boolean: (v) => typeof v === "boolean", number: Number.isFinite, integer: Number.isInteger };
/** The first argument that is missing, unknown or of the wrong kind, as a sentence; or "". */
export function argProblem({ name, inputSchema: { properties = {}, required = [], additionalProperties } }, args) {
  const takes = Object.keys(properties);
  for (const [key, v] of Object.entries(args)) {
    if (!Object.hasOwn(properties, key)) { if (additionalProperties === false) return `${name} knows no "${key}"; it takes ${takes.join(", ") || "nothing"}.`; continue; }
    const kind = properties[key].type, right = KINDS_OF[kind];
    if (right && (v === null || !right(v))) return `"${key}" must be ${kind === "array" ? "a list" : /^[aeiou]/.test(kind) ? `an ${kind}` : `a ${kind}`}${typeof v === "string" ? ", not text" : ""}.`;
  }
  const gone = required.find((key) => args[key] === undefined);
  return gone ? `${name} needs "${gone}"; it takes ${takes.join(", ")}.` : "";
}

export function findPathKey(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 1) return null; // deeper, it is a colour or a measure somebody called so
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_PATH_KEYS.has(k.toLowerCase())) return k;
    if (v && typeof v === "object") { const hit = findPathKey(v, depth + 1); if (hit) return hit; }
  }
  return null;
}

export function writeInOut(ctx, fileName, bytes) {
  if (bytes.length > MAX_FILE_BYTES) throw new Error(`file too large: one file may hold ${MAX_FILE_BYTES / 1024 / 1024} MB, take fewer or shorter things`);
  // With "into", the files are the game's; only a preview picture stays in the output folder.
  if (ctx.place && !fileName.endsWith("-preview.png")) return ctx.place.stage(fileName, bytes);
  const full = path.resolve(ctx.outDir, fileName);
  if (!full.startsWith(ctx.outDir + path.sep)) throw new Error("path escaped output folder");
  fs.mkdirSync(ctx.outDir, { recursive: true });
  // Write to a temp name in the same folder, then hard-link into place, so a
  // second call at the same moment never sees a half-written file. Link (not
  // rename) fails if the name is already taken, even by another server
  // process sharing this folder, so an existing file is never overwritten:
  // the next free name (-2, -3, ...) is used instead. On filesystems that do
  // not support hard links (FAT/exFAT/some network shares), fall back to
  // exclusive creation (flag "wx") on the target name.
  const tmp = `${full}.tmp-${process.pid}-${ctx.counter ?? 0}`;
  let target = full;
  for (let suffix = 1; ; suffix++) {
    let usedDirect = false;
    try {
      fs.writeFileSync(tmp, bytes);
      try {
        fs.linkSync(tmp, target);
      } catch (linkErr) {
        if (linkErr?.code === "EEXIST") throw linkErr;
        if (linkErr?.code === "EOPNOTSUPP" || linkErr?.code === "ENOTSUP" || linkErr?.code === "EXDEV" || linkErr?.code === "EPERM" || linkErr?.code === "EINVAL" || linkErr?.code === "ENOSYS") {
          try { fs.unlinkSync(tmp); } catch { /* no temp left */ }
          usedDirect = true;
          fs.writeFileSync(target, bytes, { flag: "wx" });
        } else {
          throw linkErr;
        }
      }
      if (!usedDirect) { try { fs.unlinkSync(tmp); } catch { /* already gone */ } }
      return { path: target, size: bytes.length };
    } catch (err) {
      if (!usedDirect) { try { fs.unlinkSync(tmp); } catch { /* no temp left */ } }
      if (err?.code !== "EEXIST") throw err;
      target = full.replace(/(\.[^.]+)$/, `-${suffix + 1}$1`);
    }
  }
}

export async function runToolDirect(name, args, ctx) {
  if (args === undefined || args === null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) return fail("Arguments must be a JSON object.");
  if (Buffer.byteLength(JSON.stringify(args)) > MAX_ARGS_BYTES) return fail("Arguments are too large (over 64 KB); send a smaller recipe.");
  const badKey = findPathKey(args);
  if (badKey) return fail(`Do not pass "${badKey}" or any file path; files are saved automatically in the server's output folder.`);

  const spec = buildToolSpecs().find((s) => s.name === name);
  if (!spec) return fail(`Unknown tool "${name}"; call tools/list to see the tools.`);
  args = Object.fromEntries(Object.entries(args).filter(([key, v]) => v !== null || spec.inputSchema.required?.includes(key))); // an empty one is the same as none
  const wrong = argProblem(spec, args);
  if (wrong) return fail(wrong);

  const n = (ctx.counter = (ctx.counter || 0) + 1);
  readStepsFrom(ctx.outDir);
  const baseOf = (made) => ctx.place?.name ?? made; // "as" is the exact name; else a new one each call
  try {
    if (writes(name) && (args.into !== undefined || args.as !== undefined)) return await intoProject(args, ctx, (rest, inner) => runToolDirect(name, rest, inner));
    const answer = (seen) => (seen.problem ? fail(seen.problem)
      : okText(seen.text, seen.image ? [{ type: "image", data: Buffer.from(seen.image).toString("base64"), mimeType: "image/png" }] : []));
    const hero = await runHeroTool(name, args, ctx.place, baseOf, (file, bytes) => writeInOut(ctx, file, bytes), n);
    if (hero) return hero.problem ? { content: [{ type: "text", text: hero.problem }], isError: true } : answer(hero);
    if (name === "list_templates" || name === "get_template") {
      const seen = await runTemplateTool(name, args);
      return seen.problem ? fail(seen.problem) : okText(seen.text);
    }
    if ((name === "check_recipe" || name === "look") && isPerson(args.recipe)) return answer(lookAtPerson(args.recipe, name === "look"));
    if (name === "make_person") return answer(await runMakePerson(args.recipe, baseOf(`${slugOf(args.recipe?.name)}-person-${n}`), (file, bytes) => writeInOut(ctx, file, bytes)));
    const seen = await runLookTool(name, args, recipeRulesText, (kind) => kind === "person" ? personRules() : fs.readFileSync(path.join(ROOT_DIR, { part: "mech", pixel: "pixel" }[kind], "GUIDE.md"), "utf8"));
    if (seen) return answer(seen);
    if (name === "check_recipe" && isPixel(args.recipe)) return answer(lookAtPixel(args.recipe, false));
    if (name === "make_pixel" || name === "make_sheet") {
      const base = baseOf(`${slugOf(args.recipe?.name)}-${name === "make_pixel" ? "pixel" : "sheet"}-${n}`);
      return answer(runMakeSheet(name, args, base, (file, bytes) => writeInOut(ctx, file, bytes), ctx.place?.res));
    }
    if (name === "check_recipe" && isPart(args.recipe)) return answer(await checkPartRecipe(args.recipe));
    if (name === "make_pack") {
      return answer(await runMakePack(args, baseOf(`${slugOf(args.name ?? "comet")}-pack-${n}`), (file, bytes) => writeInOut(ctx, file, bytes)));
    }
    const outside = await own.run(name, args, { outDir: ctx.outDir, write: (file, bytes) => writeInOut(ctx, file, bytes), n, inGame: Boolean(ctx.place), name: ctx.place?.name });
    if (outside) return answer(outside);
    const steps = await runCreateTool(name, args, ctx.outDir, (file, bytes) => writeInOut(ctx, `${baseOf(`${slugOf(file.replace(/-godot\.zip$/, ""))}-game-${n}`)}.zip`, bytes));
    if (steps) return answer(steps);
    const numbers = await runMeasureTool(name, args, ctx.outDir);
    if (numbers) return answer(numbers);
    if (name === "make_part") {
      return answer(await runMakePart(args.recipe, baseOf(`${slugOf(args.recipe?.name)}-part-${n}`), (file, bytes) => writeInOut(ctx, file, bytes)));
    }
    if (name === "check_recipe") {
      const r = args.recipe;
      if (r && typeof r === "object" && typeof r.kind === "string") {
        const v = validateRecipe(r);
        if (!v.ok) return fail(v.error);
        return okText(JSON.stringify({ ok: true, kind: v.kind, durationSeconds: v.duration, resolved: v.params }));
      }
      const problems = findProblems(r);
      if (problems.length) return fail(problems[0]);
      return okText(`Recipe is valid. 3D/sprite recipe "${r.name}" has ${r.parts.length} parts in a ${r.size.join("x")} grid.`);
    }
    if (name === "make_3d") {
      const problems = findProblems(args.recipe);
      if (problems.length) return fail(problems[0]);
      const heightCm = args.heightCm ?? 8;
      if (typeof heightCm !== "number" || !Number.isFinite(heightCm) || heightCm < 1 || heightCm > 30) return fail(`"heightCm" must be from 1 to 30, got ${JSON.stringify(heightCm)}.`);
      const heavy = tooHeavy(args.recipe);
      if (heavy) return fail(heavy);
      let parts = [];
      try {
        parts = await buildModel(args.recipe);
        if (!parts.length) return fail("The recipe made an empty model; add at least one non-cut part.");
        const M = await loadManifold();
        const stl = toStl(M, parts, { heightCm });
        const glb = toGlb(parts, { palette: args.recipe.palette, heightCm });
        const base = baseOf(`${slugOf(args.recipe.name)}-${n}`);
        const stlFile = writeInOut(ctx, `${base}.stl`, stl.bytes);
        const glbFile = writeInOut(ctx, `${base}.glb`, glb);
        const png = meshPreviewPng(parts, args.recipe.palette || {}, 320);
        const pngFile = writeInOut(ctx, `${base}-preview.png`, png);
        return okText(JSON.stringify({ stlPath: stlFile.path, glbPath: glbFile.path, previewPngPath: pngFile.path, stlBytes: stlFile.size, glbBytes: glbFile.size, sizeMm: stl.sizeMm.map((v) => +v.toFixed(2)) }), [{ type: "image", data: Buffer.from(png).toString("base64"), mimeType: "image/png" }]);
      } catch (err) {
        return fail(`Could not build this 3D model (${err.message}); check part positions and sizes.`);
      } finally {
        for (const p of parts) { try { p.solid.delete(); } catch { /* freed */ } }
      }
    }
    if (name === "make_sprite") {
      const problems = findProblems(args.recipe);
      if (problems.length) return fail(problems[0]);
      try {
        const { png, light, meta } = await spriteStripPng(args.recipe);
        const preview = await spritePreviewPng(args.recipe, 256);
        const base = baseOf(`${slugOf(args.recipe.name)}-strip-${n}`);
        const stripFile = writeInOut(ctx, `${base}.png`, png);
        meta.light = `${base}_light.png`;
        const lightFile = writeInOut(ctx, meta.light, light);
        const metaFile = writeInOut(ctx, `${base}.json`, new TextEncoder().encode(JSON.stringify(meta, null, 2)));
        // The strip is slices for sprite_stack.gd; in a game, its frames are drawn seen from four sides.
        const views = ctx.place && makeTurnSheet(args.recipe, { directions: 4 });
        let frames = {};
        if (views && !views.problems.length) {
          writeInOut(ctx, `${base}_views.png`, encodePng(views.width, views.height, views.rgba));
          frames = writeFrames(views.meta, base, ctx.place.res(`${base}_views.png`), (file, bytes) => writeInOut(ctx, file, bytes));
        } else if (views) frames = { noFrames: `No ${base}.tres: ${views.problems[0]}.` };
        return okText(JSON.stringify({ ...frames, pngPath: stripFile.path, lightPath: lightFile.path, metaPath: metaFile.path, sizeBytes: stripFile.size, frames: meta.frames ?? 1, states: meta.states, clips: meta.clips }), [{ type: "image", data: Buffer.from(preview).toString("base64"), mimeType: "image/png" }]);
      } catch (err) {
        return fail(`Could not render sprite (${err.message}); check part positions and sizes.`);
      }
    }
    if (name === "make_transcript" || name === "make_clean_sound") { const base = baseOf(`${slugOf(String(args.sound ?? "sound").replace(/\.wav$/i, ""))}-${name === "make_transcript" ? "words" : "clean"}-${n}`); return answer(await runSoundIn(name, args, ctx.outDir, (end, bytes) => writeInOut(ctx, `${base}${end}`, bytes))); }
    if (name === "make_voice") { const base = baseOf(`${slugOf(args.voice ?? "nora")}-voice-${n}`); return answer(await runMakeVoice(args, (end, bytes) => writeInOut(ctx, `${base}${end}`, bytes))); }
    if (name === "make_sound") {
      const recipe = args.recipe;
      if (recipe && recipe.kind === "music") return fail("make_sound is for sound effects; use make_song for music recipes.");
      const v = validateRecipe(recipe);
      if (!v.ok) return fail(v.error);
      const single = render({ ...recipe, variations: 1 });
      if (!single.ok) return fail(single.error);
      const file = writeInOut(ctx, `${baseOf(`${slugOf(recipe.kind)}-${recipe.seed ?? 0}-${n}`)}.wav`, single.wav);
      return okText(JSON.stringify({ wavPath: file.path, sizeBytes: file.size, durationSeconds: +(single.duration || single.frames / 44100).toFixed(3), sampleRate: 44100, channels: 2 }));
    }
    if (name === "make_song") {
      if (args.loop !== undefined && typeof args.loop !== "boolean") return fail(`"loop" must be true or false, got ${JSON.stringify(args.loop)}.`);
      const recipe = { kind: "music", length: 32, ...(args.recipe || {}) };
      if (args.loop !== undefined) recipe.loop = args.loop;
      if (typeof recipe.length !== "number" || !Number.isFinite(recipe.length) || recipe.length < MIN_MUSIC_LEN || recipe.length > MAX_MUSIC_LEN) {
        return fail(`"length" for make_song must be from ${MIN_MUSIC_LEN} to ${MAX_MUSIC_LEN} seconds so the call stays fast, got ${JSON.stringify(recipe.length)}.`);
      }
      const v = validateRecipe(recipe);
      if (!v.ok) return fail(v.error);
      const r = render({ ...recipe, variations: 1 });
      if (!r.ok) return fail(r.error);
      const file = writeInOut(ctx, `${baseOf(`music-${recipe.tempo ?? 104}bpm-${recipe.seed ?? 0}-${n}`)}.wav`, r.wav);
      return okText(JSON.stringify({ wavPath: file.path, sizeBytes: file.size, durationSeconds: +(r.duration || r.frames / 44100).toFixed(3), sampleRate: 44100, channels: 2, loop: Boolean(recipe.loop) }));
    }
    return fail(`Unknown tool "${name}"; call tools/list to see the tools.`);
  } catch (err) {
    return fail(`Could not finish this call (${err.message}); try a simpler recipe.`);
  }
}
