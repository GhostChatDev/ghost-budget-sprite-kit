// The terminal door (studio.mjs): the same tools as the MCP server, one command at a time.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildToolSpecs } from "../mcp/tools.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUDIO = path.join(ROOT, "studio.mjs");
const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comet-cli-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const studio = (cwd, ...words) => spawnSync(process.execPath, [STUDIO, ...words], { cwd, encoding: "utf8", timeout: 60000 });
const oneSentence = (run, pattern) => {
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.equal(run.stdout.trim().split("\n").length, 1, run.stdout);
  assert.match(run.stdout, pattern);
  assert.equal(run.stderr, "");
};

const BAD = {
  list_templates: { group: "cars" },
  get_template: { id: "no-such" },
  check_recipe: { recipe: { name: "x" } },
  make_3d: { recipe: { name: "x" } },
  make_sprite: { recipe: { name: "x" } },
  make_sound: { recipe: { kind: "nope" } },
  make_voice: { text: "Hello", voice: "nobody" },
  make_transcript: { sound: "../secret.wav" },
  make_clean_sound: { sound: "not-there.wav" },
  make_song: { recipe: { length: 500 } },
  get_guide: { kind: "cars" },
  make_person: { recipe: { kind: "part" } },
  look: { recipe: { name: "x" } },
  change_part: { recipe: { name: "x" }, part: "a", changes: {} },
  make_part: { recipe: { kind: "part" } },
  inspect: { recipe: { kind: "part" } },
  measure: { recipe: { kind: "part" }, from: "a" },
  change_feature: { recipe: { kind: "part" }, say: "hole 1 6 mm" },
  compare: { before: { kind: "part" }, after: {} },
  list_tools: { tool: "cars" },
  check_plan: { tool: "part", recipe: { kind: "part" } },
  library: { item: "a spring" },
  can_it_be_made: { recipe: { kind: "part" } },
  open_step: { step: "nothing-here.step" },
  fit: { first: { kind: "part" }, second: {} },
  make_pixel: { recipe: { kind: "pixel" } },
  make_sheet: { recipe: { name: "x" } },
  make_pack: { recipes: [] },
  make_game: { recipe: { kind: "game", things: [] } },
  make_hero: { words: "blorp" },
  list_heroes: { place: "tail" },
  change_hero: { words: "knight" },
};

test("the list of tools is the MCP server's own table, one line each", (t) => {
  const run = studio(temp(t));
  assert.equal(run.status, 0, run.stderr);
  const listed = run.stdout.split("\n").filter((line) => line.startsWith("- ")).map((line) => line.slice(2).split(":")[0]);
  const served = spawnSync(process.execPath, [path.join(ROOT, "mcp", "server.mjs"), "--out", temp(t)], {
    input: `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })}\n`, encoding: "utf8", timeout: 30000,
  });
  assert.deepEqual(listed, JSON.parse(served.stdout.split("\n")[0]).result.tools.map((tool) => tool.name));
  assert.deepEqual(Object.keys(BAD).sort(), [...listed].sort(), "a bad input for every tool");
});

for (const tool of buildToolSpecs()) {
  test(`${tool.name}: the example in help runs when pasted, and a bad input is one sentence`, (t) => {
    const cwd = temp(t);
    const help = studio(cwd, "help", tool.name);
    assert.equal(help.status, 0, help.stderr);
    for (const key of Object.keys(tool.inputSchema.properties)) assert.ok(help.stdout.includes(key), `help names ${key}`);
    const line = help.stdout.split("\n").find((l) => l.startsWith("node "));
    assert.ok(line, help.stdout);
    const run = spawnSync("sh", ["-c", line.replace(/^node/, JSON.stringify(process.execPath))], { cwd, encoding: "utf8", timeout: 60000 });
    assert.equal(run.status, 0, `${line}\n${run.stdout}${run.stderr}`);
    for (const saved of run.stdout.matchAll(/(?:"\w*[Pp]ath": ?"|Picture: )([^"\n]+)/g)) assert.ok(fs.statSync(saved[1]).size > 0, saved[1]);
    if (tool.name.startsWith("make_")) assert.match(run.stdout, /comet-kit-output/);
    oneSentence(studio(cwd, tool.name, JSON.stringify(BAD[tool.name])), /\.$/m);
  });
}

test("the pasted line runs when the kit's folder has $, a backtick, a quote and a space in its name", (t) => {
  const cwd = temp(t);
  const odd = path.join(temp(t), "odd $HOME `x` it's");
  fs.symlinkSync(ROOT, odd);
  const node = (words) => spawnSync(process.execPath, ["--preserve-symlinks-main", path.join(odd, "studio.mjs"), ...words], { cwd, encoding: "utf8", timeout: 60000 });
  const line = node(["help", "list_templates"]).stdout.split("\n").find((l) => l.startsWith("node "));
  const run = spawnSync("sh", ["-c", line.replace(/^node/, () => JSON.stringify(process.execPath))], { cwd, encoding: "utf8", timeout: 60000 });
  assert.equal(run.status, 0, `${line}\n${run.stdout}${run.stderr}`);
  assert.match(run.stdout, /^barn \| Barn \| 3d$/m);
});

test("--out says where files go, and a picture is saved with its path printed", (t) => {
  const cwd = temp(t);
  const run = studio(cwd, "look", JSON.stringify({ recipe: { kind: "pixel", name: "gem", size: [8, 8], parts: [{ name: "a", shape: "ellipse", at: [1, 1], size: [6, 6], colour: "#3f6fa8" }] } }), "--out", "art");
  assert.equal(run.status, 0, run.stdout);
  const file = run.stdout.match(/^Picture: (.+)$/m)[1];
  assert.ok(file.startsWith(path.join(fs.realpathSync(cwd), "art") + path.sep), file);
  assert.equal(fs.readFileSync(file).subarray(1, 4).toString(), "PNG");
});

test("a long answer is cut at a line end and the whole of it is in a file", (t) => {
  const cwd = temp(t);
  fs.writeFileSync(path.join(cwd, "args.json"), JSON.stringify({ id: "wheat" })); // 10,000 letters in one line
  const run = studio(cwd, "get_template", "@args.json", "--out=kept");
  assert.equal(run.status, 0, run.stdout);
  assert.ok(run.stdout.length < 6000, `${run.stdout.length}`);
  const file = run.stdout.match(/the rest is in (.+)$/m)[1];
  assert.equal(path.dirname(file), path.join(fs.realpathSync(cwd), "kept"));
  const whole = fs.readFileSync(file, "utf8");
  assert.ok(whole.startsWith(`${run.stdout.split("\n... ")[0]}\n`), "cut at a line end");
  assert.equal(JSON.parse(whole).id, "wheat", "opened up, and still the same JSON");
});

test("what cannot be understood is one sentence", (t) => {
  const cwd = temp(t);
  oneSentence(studio(cwd, "fly"), /There is no tool "fly".*list_templates/);
  oneSentence(studio(cwd, "help", "fly"), /There is no tool "fly"/);
  oneSentence(studio(cwd, "look", "{no"), /not JSON.*@args\.json/);
  oneSentence(studio(cwd, "look", "[1]"), /one JSON object/);
  oneSentence(studio(cwd, "look", "@missing.json"), /missing\.json/);
  oneSentence(studio(cwd, "look", "{}", "{}"), /Too many words/);
  oneSentence(studio(cwd, "look", "{}", "--out"), /--out needs a folder/);
  assert.deepEqual(fs.readdirSync(cwd), [], "nothing is written for a call that never ran");
});

test("list_templates gives one short line for each template", (t) => {
  const run = studio(temp(t), "list_templates");
  assert.equal(run.status, 0, run.stdout);
  assert.ok(run.stdout.length < 5500, `${run.stdout.length} letters`);
  assert.equal(run.stdout.split("\n").filter((line) => line.split(" | ").length === 3).length, 96);
  assert.match(run.stdout, /^barn \| Barn \| 3d$/m);
  oneSentence(studio(temp(t), "list_templates", '{"group":"cars"}'), /3d, words, sound, music/);
  oneSentence(studio(temp(t), "get_guide", '{"kind":"cars"}'), /thing, part, pixel/);
});
