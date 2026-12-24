"""Checks for the five code-made samples in samples.py and art/ORIGIN.md."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from build import measure_blink
from carve import carve, missing_voxels, thin_parts
from samples import SAMPLES
from voxel_rover import project

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"


def _as_list(raw):
    return raw if isinstance(raw, list) else [raw]


def test_every_sample_fits_limits_and_passes_round_trip():
    assert set(SAMPLES.keys()) == {"courier_bot", "pine_tree", "stone_well", "rowboat", "lamp_post"}
    for name, spec in SAMPLES.items():
        models = _as_list(spec["fn"]())
        assert len(models) >= 1, f"{name}: no frames"
        colours: set[int] = set()
        for idx, model in enumerate(models):
            w, l, h = model.size
            assert w <= 24 and l <= 28 and h <= 32, f"{name}[{idx}]: size {(w, l, h)} over limit"
            assert model.solid[0].any(), f"{name}[{idx}]: not grounded at z=0"
            colours.update(int(c) for c in np.unique(model.rgb[model.solid]))

            occ = carve(project(model))
            assert missing_voxels(model, occ) == 0, f"{name}[{idx}]: round trip lost voxels"
            assert thin_parts(occ) == 0, f"{name}[{idx}]: has 1-voxel thin parts"
            blink_1x, min_scale = measure_blink(occ, squash=0.75, spacing=1.0)
            assert blink_1x["vanishing"] == 0, f"{name}[{idx}]: blinks at 1x"
            assert min_scale == 1, f"{name}[{idx}]: min_scale is {min_scale}, expected 1"

        assert len(colours) <= 12, f"{name}: {len(colours)} colours, max is 12"
        union = np.logical_or.reduce([m.solid for m in models])
        assert union[0].any() and union[-1].any(), f"{name}: empty z edge"
        assert union[:, 0, :].any() and union[:, -1, :].any(), f"{name}: empty y edge"
        assert union[:, :, 0].any() and union[:, :, -1].any(), f"{name}: empty x edge"


def test_sample_strips_and_origin_md_are_in_sync():
    origin_text = (ART / "ORIGIN.md").read_text(encoding="utf-8")
    for png in sorted(ART.glob("*.png")):
        assert f"`art/{png.name}`" in origin_text, f"art/{png.name} has no row in art/ORIGIN.md"
    for extra in ("hero_screenshot.png", "icon.svg"):
        assert f"`{extra}`" in origin_text, f"{extra} has no row in art/ORIGIN.md"

    for name in SAMPLES:
        meta_path = ART / f"{name}_strip.json"
        strip_path = ART / f"{name}_strip.png"
        assert meta_path.is_file(), f"missing {meta_path}"
        assert strip_path.is_file(), f"missing {strip_path}"
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        assert meta["min_scale"] == 1, f"{name}: json min_scale is {meta['min_scale']}"
        assert meta["checks"]["missing_voxels"] == 0, f"{name}: missing_voxels != 0"
        assert meta["checks"]["thin_parts"] == 0, f"{name}: thin_parts != 0"
        assert meta["checks"]["key_pixels"] == 0, f"{name}: key_pixels != 0"
