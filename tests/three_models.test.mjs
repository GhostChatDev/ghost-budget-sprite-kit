// The shed, the tractor and the lighthouse: what showed when they were looked at from eight sides must not come back.
//   node --test tests/three_models.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadManifold } from "../cad/shapes.mjs";
import { buildParts } from "../cad/build.mjs";
import { unionSolid } from "../cad/stl.mjs";
import { checkPrint } from "../cad/check.mjs";
import { voxelizeRecipe } from "../site/recipe-voxels.js";

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../templates/${name}/recipe.json`, import.meta.url)));
const M = await loadManifold();

/** The name of the part that is met first from above, from the front or from the back, at each place of that picture. */
function seenFrom(recipe, side) {
  const { owner, w, l, h } = voxelizeRecipe(recipe), at = (x, y, z) => owner[(z * l + y) * w + x], names = [];
  const first = (steps) => { const hit = steps.find((n) => n >= 0); return hit === undefined ? null : recipe.parts[hit].name; };
  for (let b = 0; b < (side === "top" ? l : h); b += 1) for (let x = 0; x < w; x += 1) {
    const way = side === "top" ? [...Array(h)].map((_, i) => at(x, b, h - 1 - i)) : [...Array(l)].map((_, i) => at(x, side === "front" ? l - 1 - i : i, b));
    names.push({ x, b, name: first(way) });
  }
  return names;
}
const count = (seen, name) => seen.filter((s) => s.name === name).length;

test("they stand as one piece and can be printed 8 cm tall", () => {
  for (const name of ["shed", "tractor", "lighthouse"]) {
    const recipe = read(name), parts = buildParts(M, recipe), whole = unionSolid(M, parts), pieces = whole.decompose();
    assert.equal(pieces.length, 1, `${name}: ${pieces.length} pieces`);
    assert.deepEqual(checkPrint(M, parts, { heightCm: 8 }).problems, [], name);
    for (const s of [...pieces, whole, ...parts.map((p) => p.solid)]) s.delete();
  }
});

test("every part of them can be seen in the 3D model", () => {
  for (const name of ["shed", "tractor", "lighthouse"]) {
    const recipe = read(name), parts = buildParts(M, recipe), has = new Set(parts.map((p) => p.name));
    assert.deepEqual(recipe.parts.filter((p) => !p.cut && !has.has(p.name)).map((p) => p.name), [], name);
    parts.forEach((p) => p.solid.delete());
  }
});

test("shed: from above only roof, chimney and ground, no wall through the roof", () => {
  const seen = new Set(seenFrom(read("shed"), "top").map((s) => s.name).filter(Boolean));
  for (const name of ["wall", "gable wall", "frieze", "vent frame", "vent"]) assert.ok(!seen.has(name), `${name} shows through the roof`);
});

test("shed: both ends under the roof are open, so wall, vent and window show", () => {
  const recipe = read("shed");
  assert.ok(count(seenFrom(recipe, "front"), "gable wall") > 40 && count(seenFrom(recipe, "front"), "vent") > 0, "front");
  assert.ok(count(seenFrom(recipe, "back"), "gable wall") > 40 && count(seenFrom(recipe, "back"), "loft window") > 0, "back");
});

test("shed: the front stands as far out as the back", () => {
  const { size, parts } = read("shed"), of = (name) => parts.find((p) => p.name === name);
  for (const name of ["base", "wall", "roof", "gable wall"]) assert.equal(of(name).at[1] * 2 + of(name).size[1], size[1], name);
});

test("lighthouse: the door is free, and the lamp can be seen over the railing", () => {
  const recipe = read("lighthouse"), door = recipe.parts.find((p) => p.name === "door frame"), top = door.at[2] + door.size[2];
  for (const p of recipe.parts.filter((q) => /^window/.test(q.name))) assert.ok(p.at[2] >= top + 2, `${p.name} sits on the door`);
  const lamp = seenFrom(recipe, "front").filter((s) => s.name === "lantern glass"), rows = new Set(lamp.map((s) => s.b));
  assert.ok(lamp.length >= 24 && rows.size >= 4, `${lamp.length} dots of the lamp in ${rows.size} rows`);
});
