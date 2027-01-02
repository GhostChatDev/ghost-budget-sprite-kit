#!/usr/bin/env node
// comet-kit: local MCP server over stdio (plain Node 22, no dependencies, no shell; only make_voice and make_transcript fetch their model files, once).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { own } from "./own_tools.mjs";
import { buildToolSpecs, recipeRulesText, fail, okText } from "./tools.mjs";

export const SERVER_NAME = "comet-kit";
export const PROTOCOL_FALLBACK = "2025-03-26";
const WORKER_PATH = fileURLToPath(new URL("./tool_worker.mjs", import.meta.url));

export function parseOutDir(argv = process.argv.slice(2), env = process.env) {
  const i = argv.indexOf("--out");
  const eq = argv.find((a) => a.startsWith("--out="));
  const raw = eq ? eq.slice(6) : i >= 0 && argv[i + 1] ? argv[i + 1] : env.COMET_KIT_OUT || env.SOUND_FORGE_OUT || "comet-kit-output";
  return path.resolve(raw);
}

/** --project FOLDER: the game's Godot project that "into" writes to, or null. */
export function parseProject(argv = process.argv.slice(2), env = process.env) {
  const i = argv.indexOf("--project");
  const eq = argv.find((a) => a.startsWith("--project="));
  const raw = eq ? eq.slice(10) : i >= 0 && argv[i + 1] ? argv[i + 1] : env.COMET_KIT_PROJECT;
  return raw ? path.resolve(raw) : null;
}

// Each call runs in a fresh worker thread so even a CPU-heavy loop can be stopped at the time limit.
// counter is unique per call in this server process: two calls at the same moment
// must never get the same file name (Date.now() alone collided within one
// millisecond). It starts from the clock and this process number, so a
// restarted server does not hand out the old names again either.
function runToolIsolated(name, args, { outDir, project }, timeoutMs, counter) {
  return new Promise((resolve) => {
    const worker = new Worker(WORKER_PATH, { workerData: { name, args, outDir, project, counter, until: Date.now() + timeoutMs }, stdout: true });
    worker.stdout.pipe(process.stderr, { end: false }); // stdout belongs to the answers; what a tool prints is a note
    let done = false;
    const finish = async (res) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { await worker.terminate(); } catch { /* already exited */ }
      resolve(res);
    };
    const timer = setTimeout(() => finish(fail("This call took longer than the time limit; try a smaller model or a shorter song.")), timeoutMs);
    timer.unref();
    worker.on("message", (msg) => {
      if (msg?.ok) finish(msg.result);
      else finish(fail(msg?.message || "Tool failed; check the recipe."));
    });
    worker.on("error", (err) => finish(fail(`Tool worker stopped (${err.message}); check the recipe.`)));
    worker.on("exit", (code) => { if (!done) finish(fail(code === 0 ? "Tool worker ended without a reply." : `Tool worker exited early (code ${code}); check the recipe.`)); });
  });
}

// Exact parts, heroes and games take long; everything else has to be done in half a minute.
const SLOW = { make_voice: 900000, make_transcript: 900000, make_clean_sound: 300000, make_part: 120000, make_pack: 180000, inspect: 120000, measure: 120000, change_feature: 180000, compare: 120000, fit: 120000, can_it_be_made: 120000, open_step: 120000, check_plan: 180000, make_game: 180000, check_recipe: 60000, look: 60000, make_hero: 90000, change_hero: 90000 };

const ownLimit = (limit, args) => (typeof limit === "function" ? limit(args ?? {}) : limit);
const limitOf = (name, args) => (Object.hasOwn(SLOW, name) ? SLOW[name] : null) ?? (Object.hasOwn(own.limits, name) ? ownLimit(own.limits[name], args) : null) ?? 30000;

/** One call of one tool, the same way for the MCP server and the terminal door (studio.mjs). */
export function callTool(name, args, ctx) {
  const timeoutMs = Number(process.env.COMET_KIT_TIMEOUT_MS) > 0 ? Number(process.env.COMET_KIT_TIMEOUT_MS) : limitOf(name, args);
  ctx.counter = (ctx.counter || 0) + 1;
  return runToolIsolated(name, args, ctx, timeoutMs, ctx.counter).catch((err) => fail(err?.message || "Tool failed; check the recipe."));
}

/** A counter that a second process started at the same moment does not share. */
export const firstCounter = () => Date.now() * 1000 + (process.pid % 1000);

// Several messages in one list are answered in one list, when the last of them is done.
function handleMessage(msg, ctx, send) {
  const none = { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: a message is an object with a method" } };
  const good = (m) => m && typeof m === "object" && !Array.isArray(m) && typeof m.method === "string";
  if (!Array.isArray(msg)) return good(msg) ? handleRequest(msg, ctx, send) : send(none);
  if (!msg.length) return send(none);
  const answers = [], wait = msg.filter((m) => !good(m) || (m.id !== undefined && m.id !== null)).length;
  const answer = (one) => { if (one.method) return send(one); answers.push(one); if (answers.length === wait) send(answers); };
  for (const m of msg) { if (good(m)) handleRequest(m, ctx, answer); else answer(none); }
}

function handleRequest(msg, ctx, send) {
  const { id, method, params } = msg;
  const reply = (result) => { if (id !== undefined && id !== null) send({ jsonrpc: "2.0", id, result }); };
  const rpcError = (code, message) => { if (id !== undefined && id !== null) send({ jsonrpc: "2.0", id, error: { code, message } }); };
  if (id === undefined || id === null) return; // notifications need no reply
  try {
    if (method === "initialize") {
      reply({ protocolVersion: /^\d{4}-\d\d-\d\d$/.test(params?.protocolVersion) ? params.protocolVersion : PROTOCOL_FALLBACK, capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false }, prompts: { listChanged: false } }, serverInfo: { name: SERVER_NAME, version: "1.0.0" } });
    } else if (method === "ping") {
      reply({});
    } else if (method === "tools/list") {
      reply({ tools: buildToolSpecs() });
    } else if (method === "tools/call") {
      // A program that asked for it hears every 10 seconds that the work goes on; many give up after a minute of silence.
      const token = params?._meta?.progressToken;
      let progress = 0;
      const beat = token === undefined ? undefined : setInterval(() => send({ jsonrpc: "2.0", method: "notifications/progress", params: { progressToken: token, progress: ++progress } }), Number(process.env.COMET_KIT_BEAT_MS) || 10000);
      callTool(params?.name, params?.arguments, ctx).then((result) => { clearInterval(beat); reply(result); });
    } else if (method === "resources/list") {
      reply({ resources: [{ uri: "comet-kit://recipe-rules", name: "Comet Kit recipe rules", description: "Rules for 3D/sprite and sound/music recipes", mimeType: "text/markdown" }] });
    } else if (method === "resources/templates/list") {
      reply({ resourceTemplates: [] });
    } else if (method === "resources/read") {
      if (params?.uri !== "comet-kit://recipe-rules") rpcError(-32602, `Unknown resource uri: ${params?.uri}`);
      else reply({ contents: [{ uri: params.uri, mimeType: "text/markdown", text: recipeRulesText() }] });
    } else if (method === "prompts/list") {
      reply({ prompts: [
        { name: "Make a 3D thing", description: "Make a smooth 3D model (STL + GLB) or sprite strip from one sentence.", arguments: [{ name: "wish", description: "What you want made (for example: a small wooden barn)", required: true }] },
        { name: "Make a sound", description: "Make a game sound effect or synthwave song (WAV) from one sentence.", arguments: [{ name: "wish", description: "What sound you want (for example: rusty heavy sword)", required: true }] },
      ] });
    } else if (method === "prompts/get") {
      const name = params?.name, wish = params?.arguments?.wish || "";
      if (name === "Make a 3D thing") {
        reply({ description: "Make a 3D thing from one sentence", messages: [{ role: "user", content: { type: "text", text: `Make a Comet Kit 3D recipe for: ${wish}\n\nRules: size is [width,length,height] (1-64 whole numbers), parts is 1-200 objects with name, shape (box, cylinder, cone, sphere, gable, lattice), at [x,y,z], size [w,l,h], colour (a palette key or "#rrggbb"), optional cut:true.\nExample recipe: {"name":"hut","size":[20,20,22],"palette":{"wood":"#7a5230","roof":"#b5402f"},"parts":[{"name":"walls","shape":"box","at":[2,2,0],"size":[16,16,12],"colour":"wood"},{"name":"roof","shape":"gable","along":"y","at":[1,1,12],"size":[18,18,9],"colour":"roof"}]}\nFirst call get_guide and follow it. Then call check_recipe with the recipe and fix the one sentence it gives. Then call look, mend the weakest thing with change_part, and look again. Then call make_3d (for STL and GLB files) or make_sprite (for a PNG sprite strip). Files are saved automatically on the person's computer; give them the file paths returned.` } }] });
      } else if (name === "Make a sound") {
        reply({ description: "Make a sound from one sentence", messages: [{ role: "user", content: { type: "text", text: `Make a Comet Kit sound or music recipe for: ${wish}\n\nFirst call list_templates (or get_template) to see if one of the 24 sound or 8 synthwave templates matches. Otherwise write a recipe like {"kind":"sword","weight":"heavy","material":"rusty","seed":7} or music {"kind":"music","style":"synthwave","tempo":104,"mood":"neon","length":24,"seed":7}. Call check_recipe first and fix any one-sentence error it returns. Then call make_sound for a sound effect or make_song for music (length 4-45 seconds; loop:true for a seamless loop). Give the person the saved WAV path returned by the tool.` } }] });
      } else rpcError(-32602, `Unknown prompt: ${name}`);
    } else {
      rpcError(-32601, `Method not found: ${method}`);
    }
  } catch (err) {
    rpcError(-32603, String(err?.message || err));
  }
}

export function startServer(argv = process.argv.slice(2), env = process.env) {
  const outDir = parseOutDir(argv, env);
  fs.mkdirSync(outDir, { recursive: true });
  const ctx = { outDir, project: parseProject(argv, env), counter: firstCounter() };
  let buf = "";
  const send = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { handleMessage(JSON.parse(line), ctx, send); }
      catch { send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
    }
  });
  if (own.problem) process.stderr.write(`${own.problem}\n`);
  process.stderr.write(`comet-kit MCP server ready; output folder: ${outDir}\n`);
  return ctx;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer();
