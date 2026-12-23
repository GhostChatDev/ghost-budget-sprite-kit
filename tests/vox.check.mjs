import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { VOXLoader } from "three/addons/loaders/VOXLoader.js";

test("VOXLoader reads rover.vox with exact size 11x14x16 and 818 voxels", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ghost-vox-"));
  const voxPath = path.join(tmpDir, "rover.vox");
  try {
    execFileSync(
      "python3",
      [
        "-c",
        `import sys; from pathlib import Path; sys.path.insert(0, '.'); from vox import write_vox; from voxel_rover import dune_rover; Path(sys.argv[1]).write_bytes(write_vox([dune_rover()]))`,
        voxPath,
      ],
      { stdio: "inherit" },
    );
    const bytes = fs.readFileSync(voxPath);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const loader = new VOXLoader();
    const chunks = loader.parse(ab);
    assert.ok(chunks.length >= 1, "expected at least one VOX chunk");
    const chunk = chunks[0];
    assert.equal(chunk.size.x, 11);
    assert.equal(chunk.size.y, 14);
    assert.equal(chunk.size.z, 16);
    assert.equal(chunk.data.length / 4, 818);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
