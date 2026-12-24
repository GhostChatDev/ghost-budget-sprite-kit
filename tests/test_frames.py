"""Tests for multi-frame animation packing, padding, and build.py --sheet/--clip/--fps."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from build import _merge_frame_checks, parse_clip
from carve import Strip, pack, pack_frames, pad_same_size

ROOT = Path(__file__).resolve().parent.parent


def _make_strip(h: int, l: int, w: int, colour: int) -> Strip:
    occ = np.ones((h, l, w), dtype=bool)
    rgb = np.full((h, l, w), colour, dtype=np.int32)
    return pack(rgb, occ)


def test_pack_frames_stacks_rows():
    s0 = _make_strip(3, 4, 2, 0xFF0000)
    s1 = _make_strip(3, 4, 2, 0x00FF00)
    stacked = pack_frames([s0, s1])
    assert stacked.count == 3
    assert stacked.slice_w == 2
    assert stacked.slice_h == 4
    assert stacked.rgba.shape == (8, 6, 4)
    np.testing.assert_array_equal(stacked.rgba[:4], s0.rgba)
    np.testing.assert_array_equal(stacked.rgba[4:], s1.rgba)


def test_pack_frames_rejects_mismatched_size_naming_frame():
    s0 = _make_strip(3, 4, 2, 0xFF0000)
    s1 = _make_strip(3, 5, 2, 0x00FF00)
    with pytest.raises(ValueError, match="frame 1"):
        pack_frames([s0, s1])


def test_pack_frames_rejects_mismatched_count_naming_frame():
    s0 = _make_strip(3, 4, 2, 0xFF0000)
    s1 = _make_strip(4, 4, 2, 0x00FF00)
    with pytest.raises(ValueError, match="frame 1"):
        pack_frames([s0, s1])


def test_pack_frames_rejects_empty_list():
    with pytest.raises(ValueError, match="at least one"):
        pack_frames([])


def test_pad_same_size_keeps_ground_and_centres_xy():
    occ0 = np.ones((2, 2, 2), dtype=bool)
    rgb0 = np.full((2, 2, 2), 0x112233, dtype=np.int32)
    occ1 = np.ones((4, 6, 4), dtype=bool)
    rgb1 = np.full((4, 6, 4), 0x445566, dtype=np.int32)
    padded = pad_same_size([(occ0, rgb0), (occ1, rgb1)])
    p0_occ, p0_rgb = padded[0]
    p1_occ, _ = padded[1]
    assert p0_occ.shape == (4, 6, 4)
    assert p1_occ.shape == (4, 6, 4)
    # Ground stays at z=0..1, top z=2..3 is empty.
    assert p0_occ[:2, 2:4, 1:3].all()
    assert not p0_occ[2:].any()
    assert int(p0_occ.sum()) == int(occ0.sum())
    assert int(p0_rgb[0, 2, 1]) == 0x112233


def test_parse_clip_ranges_and_errors():
    assert parse_clip("walk=0-3", 4) == ("walk", [0, 1, 2, 3])
    assert parse_clip("idle=0,2", 4) == ("idle", [0, 2])
    with pytest.raises(ValueError, match="outside"):
        parse_clip("bad=0-4", 4)
    with pytest.raises(ValueError, match="backwards"):
        parse_clip("bad=3-1", 4)
    with pytest.raises(ValueError, match="name=0-3"):
        parse_clip("walk", 4)


def test_merge_frame_checks_takes_max_and_null_scale():
    c0 = {"thin_parts": 1, "key_pixels": 0, "blink": {"groups": 1, "vanishing": 0, "worst_turns": 0, "turns": 64, "scale": 1}}
    c1 = {"thin_parts": 3, "key_pixels": 0, "blink": {"groups": 2, "vanishing": 1, "worst_turns": 4, "turns": 64, "scale": 1}}
    merged, scale = _merge_frame_checks([c0, c1], [1, 2])
    assert merged["thin_parts"] == 3
    assert merged["blink"]["vanishing"] == 1
    assert scale == 2
    _, scale_none = _merge_frame_checks([c0, c1], [1, None])
    assert scale_none is None


def test_build_multi_frame_cli(tmp_path: Path):
    sheet = ROOT / "art" / "rover_views.png"
    out_png = tmp_path / "walk_strip.png"
    out_json = tmp_path / "walk_strip.json"
    res = subprocess.run(
        [
            sys.executable,
            str(ROOT / "build.py"),
            "--sheet", str(sheet),
            "--sheet", str(sheet),
            "--clip", "walk=0-1",
            "--fps", "6",
            "--out", str(out_png),
            "--json", str(out_json),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stdout + res.stderr
    meta = json.loads(out_json.read_text(encoding="utf-8"))
    assert meta["frames"] == 2
    assert meta["fps"] == 6
    assert meta["clips"] == {"walk": [0, 1]}
    assert meta["strip_h"] == 2 * meta["slice_h"]
    with Image.open(out_png) as img:
        assert img.size == (meta["strip_w"], meta["strip_h"])
