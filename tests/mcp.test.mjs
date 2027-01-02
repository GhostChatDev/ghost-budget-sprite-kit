import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import readline from "node:readline";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER = path.join(ROOT, "mcp", "server.mjs");

function makeClient(outDir, env = {}) {
  const child = spawn(process.execPath, [SERVER, "--out", outDir], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ...env } });
  let nextId = 1;
  const pending = new Map();
  const stderr = [];
  child.stderr.on("data", (d) => stderr.push(String(d)));
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    const p = pending.get(msg.id);
    if (p) { pending.delete(msg.id); clearTimeout(p.timer); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); }
  });
  const request = (method, params = {}, timeoutMs = 25000) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`timeout on ${method}; stderr=${stderr.join("")}`)); }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
  const notify = (method, params = {}) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  return { child, request, notify };
}

const textOf = (res) => res.content.find((c) => c.type === "text")?.text || "";
const pngOk = (bytes) => Buffer.from(bytes).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

const shedRecipe = {
  name: "mini_hut", size: [16, 16, 16], palette: { wood: "#7a5230", red: "#b5402f" },
  parts: [
    { name: "walls", shape: "box", at: [2, 2, 0], size: [12, 12, 9], colour: "wood" },
    { name: "roof", shape: "gable", along: "y", at: [1, 1, 9], size: [14, 14, 6], colour: "red" },
  ],
};

test("comet-kit MCP over real stdio: handshake, tools, resources, prompts, makers and safety", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "comet-kit-test-"));
  const outDir = path.join(tmp, "out");
  const c = makeClient(outDir);
  t.after(() => {
    try { c.child.kill("SIGKILL"); } catch { /* gone */ }
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const init = await c.request("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test-client", version: "1.0" } });
  assert.equal(init.serverInfo.name, "comet-kit");
  c.notify("notifications/initialized");
  assert.deepEqual(await c.request("ping"), {});

  const { tools } = await c.request("tools/list");
  const expected = ["list_tools", "check_plan", "list_templates", "get_template", "check_recipe", "make_3d", "make_sprite", "make_sound", "make_song", "make_voice", "make_transcript", "make_clean_sound", "get_guide", "look", "change_part", "make_part", "inspect", "measure", "change_feature", "compare", "fit", "library", "can_it_be_made", "open_step", "make_pixel", "make_sheet", "make_pack", "make_game", "make_hero", "list_heroes", "change_hero", "make_person"];
  assert.deepEqual(tools.map((x) => x.name).sort(), [...expected].sort());
  for (const tool of tools) {
    assert.ok(tool.description.length > 30 && tool.description.includes("{"), `${tool.name} has example`);
    assert.equal(tool.inputSchema.type, "object");
  }

  const resources = await c.request("resources/list");
  assert.equal(resources.resources[0].uri, "comet-kit://recipe-rules");
  const read = await c.request("resources/read", { uri: "comet-kit://recipe-rules" });
  assert.ok(read.contents[0].text.includes("Sound and music recipes"));

  const { prompts } = await c.request("prompts/list");
  assert.deepEqual(prompts.map((p) => p.name), ["Make a 3D thing", "Make a sound"]);
  for (const p of prompts) {
    const got = await c.request("prompts/get", { name: p.name, arguments: { wish: "a small red shed" } });
    assert.ok(got.messages[0].content.text.includes("a small red shed"));
  }

  // One short line each (id | name | group); recipes come from get_template.
  const list = async (args) => textOf(await c.request("tools/call", { name: "list_templates", arguments: args })).split("\n").slice(1).map((line) => line.split(" | "));
  const listed = await list({});
  assert.equal(listed.length, 96);
  assert.equal(new Set(listed.map(([id]) => id)).size, 96, "no id twice");
  const words = listed.filter(([, , group]) => group === "words");
  assert.equal(words.length, 50);
  const fromWords = JSON.parse(textOf(await c.request("tools/call", { name: "get_template", arguments: { id: words[0][0] } })));
  assert.ok(Array.isArray(fromWords.recipe.parts) && fromWords.recipe.parts.length > 3);
  assert.ok(fromWords.prompt);
  const only3d = await list({ group: "3d" });
  assert.equal(only3d.length, 14);
  for (const [id, , group] of only3d) {
    assert.equal(group, "3d");
    const one = JSON.parse(textOf(await c.request("tools/call", { name: "get_template", arguments: { id } })));
    assert.ok(Array.isArray(one.recipe.parts), id);
  }
  assert.equal((await list({ group: "music" })).length, 8);
  const tpl3d = JSON.parse(textOf(await c.request("tools/call", { name: "get_template", arguments: { id: "barn" } })));
  assert.equal(tpl3d.group, "3d");
  assert.ok(Array.isArray(tpl3d.recipe.parts) && tpl3d.recipe.parts.length > 5);
  const tpl = JSON.parse(textOf(await c.request("tools/call", { name: "get_template", arguments: { id: "laser-gun" } })));
  assert.equal(tpl.recipe.kind, "laser");

  // Valid 3D check and all four makers producing real files inside outDir only.
  const chk = await c.request("tools/call", { name: "check_recipe", arguments: { recipe: shedRecipe } });
  assert.notEqual(chk.isError, true);
  assert.ok(textOf(chk).includes("Recipe is valid"));

  const m3d = await c.request("tools/call", { name: "make_3d", arguments: { recipe: shedRecipe, heightCm: 8 } }, 60000);
  assert.notEqual(m3d.isError, true, textOf(m3d));
  const info3d = JSON.parse(textOf(m3d));
  for (const key of ["stlPath", "glbPath"]) {
    assert.ok(path.resolve(info3d[key]).startsWith(outDir + path.sep), `${key} inside output folder`);
    assert.ok(fs.statSync(info3d[key]).size > 100);
  }
  const glbBytes = fs.readFileSync(info3d.glbPath);
  assert.equal(glbBytes.subarray(0, 4).toString("ascii"), "glTF");
  assert.equal(m3d.content.find((x) => x.type === "image").mimeType, "image/png");
  assert.ok(pngOk(Buffer.from(m3d.content.find((x) => x.type === "image").data, "base64")));

  const msprite = await c.request("tools/call", { name: "make_sprite", arguments: { recipe: shedRecipe } }, 60000);
  assert.notEqual(msprite.isError, true, textOf(msprite));
  const infoS = JSON.parse(textOf(msprite));
  assert.ok(pngOk(fs.readFileSync(infoS.pngPath)));
  assert.equal(JSON.parse(fs.readFileSync(infoS.metaPath, "utf8")).count, 16);

  const msound = await c.request("tools/call", { name: "make_sound", arguments: { recipe: { kind: "sword", material: "rusty", weight: "heavy", seed: 7 } } });
  assert.notEqual(msound.isError, true, textOf(msound));
  const infoW = JSON.parse(textOf(msound));
  const wav = fs.readFileSync(infoW.wavPath);
  assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.readUInt16LE(22), 2);

  const msong = await c.request("tools/call", { name: "make_song", arguments: { recipe: { kind: "music", tempo: 100, mood: "neon", length: 6, seed: 5 } } });
  assert.notEqual(msong.isError, true, textOf(msong));
  const infoSong = JSON.parse(textOf(msong));
  assert.ok(infoSong.sizeBytes > 6 * 44100 * 4 * 0.9);

  // Wrong recipes: one clear sentence, never a crash or stack trace.
  const badSfx = await c.request("tools/call", { name: "make_sound", arguments: { recipe: { kind: "sword", weight: "titanium" } } });
  assert.equal(badSfx.isError, true);
  const badMsg = textOf(badSfx);
  assert.ok(badMsg.endsWith(".") && !badMsg.includes(" at ") && !badMsg.includes("\n"), badMsg);
  const bad3d = await c.request("tools/call", { name: "check_recipe", arguments: { recipe: { name: "x", size: [10, 10, 10] } } });
  assert.equal(bad3d.isError, true);
  assert.ok(textOf(bad3d).endsWith("."));

  // Path tricks rejected and no file escapes outDir.
  const parentBefore = new Set(fs.readdirSync(tmp));
  for (const trick of [
    { recipe: { kind: "sword" }, filename: "../../evil.wav" },
    { recipe: { kind: "sword", path: "../../evil.wav" } },
    { recipe: { kind: "sword" }, outDir: path.join(tmp, "escape") },
  ]) {
    const r = await c.request("tools/call", { name: "make_sound", arguments: trick });
    assert.equal(r.isError, true);
    assert.match(textOf(r), /file path/i);
  }
  assert.deepEqual(new Set(fs.readdirSync(tmp)), parentBefore);
  assert.ok(!fs.existsSync(path.join(path.dirname(tmp), "evil.wav")));
  for (const f of fs.readdirSync(outDir)) assert.ok(!f.includes(".."));

  // Too-long song fails fast with one clear sentence; oversize input also refused.
  const t0 = Date.now();
  const longSong = await c.request("tools/call", { name: "make_song", arguments: { recipe: { kind: "music", length: 120, seed: 1 } } });
  assert.equal(longSong.isError, true);
  assert.match(textOf(longSong), /4 to 45/);
  assert.ok(Date.now() - t0 < 3000);
  const big = await c.request("tools/call", { name: "check_recipe", arguments: { recipe: { kind: "sword", extra: "x".repeat(70000) } } });
  assert.equal(big.isError, true);
  assert.match(textOf(big), /too large/i);

  c.child.stdin.end();
  c.child.kill("SIGKILL");
});

test("a call that takes long gives a sign of life to whoever asked for it, and only then", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "comet-kit-beat-"));
  const c = makeClient(path.join(tmp, "out"), { COMET_KIT_BEAT_MS: "20" });
  t.after(() => { try { c.child.kill("SIGKILL"); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); });
  const beats = [];
  c.child.stdout.on("data", (d) => { for (const line of String(d).split("\n")) if (line.includes("notifications/progress")) beats.push(JSON.parse(line).params); });
  await c.request("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  await c.request("tools/call", { name: "list_templates", arguments: {} });
  assert.equal(beats.length, 0);
  await c.request("tools/call", { name: "list_templates", arguments: {}, _meta: { progressToken: "a" } });
  assert.ok(beats.length > 0 && beats.every((b, i) => b.progressToken === "a" && b.progress === i + 1));
  const now = beats.length;
  await new Promise((ok) => setTimeout(ok, 120));
  assert.equal(beats.length, now, "it stops with the answer");
});

test("server refuses calls over its per-call timeout limit", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "comet-kit-timeout-"));
  const c = makeClient(path.join(tmp, "out"), { COMET_KIT_TIMEOUT_MS: "25" });
  t.after(() => { try { c.child.kill("SIGKILL"); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); });
  await c.request("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  // A 44s synthwave song takes far longer than 25 ms, so the timeout branch must fire.
  const res = await c.request("tools/call", { name: "make_song", arguments: { recipe: { kind: "music", length: 44, seed: 99 } } }, 40000);
  assert.equal(res.isError, true);
  assert.match(textOf(res), /time limit/i);
  c.child.kill("SIGKILL");
});
