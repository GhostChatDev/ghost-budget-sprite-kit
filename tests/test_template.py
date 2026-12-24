"""Tests for sheet_template.py blank four-view sheet and guide generation."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from sheet_template import layout_boxes, make_template
from voxel_rover import KEY, dune_rover, project


def test_layout_boxes_matches_dimensions_and_ground_line():
    (cw, ch), boxes = layout_boxes(11, 14, 16, scale=8)
    by_name = {name: box for name, box, _ in boxes}
    assert set(by_name) == {"top", "side", "front", "back"}
    assert cw > 0 and ch > 0
    # Top is width x length
    tx0, ty0, tx1, ty1 = by_name["top"]
    assert (tx1 - tx0, ty1 - ty0) == (11 * 8, 14 * 8)
    # Side is length x height
    sx0, sy0, sx1, sy1 = by_name["side"]
    assert (sx1 - sx0, sy1 - sy0) == (14 * 8, 16 * 8)
    # Front and back are width x height
    for name in ("front", "back"):
        x0, y0, x1, y1 = by_name[name]
        assert (x1 - x0, y1 - y0) == (11 * 8, 16 * 8)
        assert y1 == sy1  # shared bottom ground line


def test_layout_boxes_refuses_non_positive():
    with pytest.raises(ValueError):
        layout_boxes(0, 10, 10, scale=4)


def test_template_filled_with_rover_builds_same_strip(tmp_path, monkeypatch):
    import build

    sheet_path = tmp_path / "rover_tpl.png"
    out_sheet, guide_path = make_template(11, 14, 16, scale=1, out_path=sheet_path)
    assert out_sheet.is_file()
    assert guide_path.is_file()
    assert guide_path.name == "rover_tpl_guide.png"

    _, boxes = layout_boxes(11, 14, 16, scale=1)
    arr = np.array(Image.open(out_sheet).convert("RGB"))
    views = project(dune_rover())
    for name, (x0, y0, x1, y1), _ in boxes:
        v = views[name]
        assert v.shape == (y1 - y0, x1 - x0)
        mask = v != 0
        rgb = np.stack([(v >> 16) & 255, (v >> 8) & 255, v & 255], axis=-1).astype(np.uint8)
        arr[y0:y1, x0:x1][mask] = rgb[mask]
    Image.fromarray(arr, mode="RGB").save(out_sheet)

    out_8x, guide_8x = make_template(11, 14, 16, scale=8, out_path=tmp_path / "rover_8x.png")
    assert out_8x.is_file() and guide_8x.is_file()
    assert Image.open(out_8x).size == layout_boxes(11, 14, 16, scale=8)[0]

    out_png = tmp_path / "tpl_strip.png"
    out_json = tmp_path / "tpl_strip.json"
    monkeypatch.setattr(
        sys,
        "argv",
        ["build.py", "--sheet", str(out_sheet), "--height", "16", "--out", str(out_png), "--json", str(out_json)],
    )
    assert build.main() == 0

    meta = json.loads(out_json.read_text(encoding="utf-8"))
    ref_json = Path(__file__).resolve().parent.parent / "art" / "rover_strip.json"
    ref_meta = json.loads(ref_json.read_text(encoding="utf-8"))
    assert meta["count"] == ref_meta["count"]
    assert meta["slice_w"] == ref_meta["slice_w"]
    assert meta["slice_h"] == ref_meta["slice_h"]
    assert meta["strip_w"] == ref_meta["strip_w"]
    assert meta["strip_h"] == ref_meta["strip_h"]
