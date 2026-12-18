#!/usr/bin/env python3
"""Tests for what build.py does with a picture sheet.  python3 -m pytest tests -q

These tests need build.py and art/hero_views.png, so they sit apart from the
cutter's own tests (test_view_sheet.py): that file needs only view_sheet.py.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from carve import count_key_pixels  # noqa: E402
from test_view_sheet import (  # noqa: E402
    KEY_RGB,
    MAX_SPREAD,
    TOL,
    measure_sheet_heights,
    nearest_key_distance,
    project,
    sheet_from,
    step_model,
    views_from_sheet,
)
from view_sheet import _runs, load_views, shrink_views  # noqa: E402
from voxel_rover import EMPTY  # noqa: E402


def assert_views_are_one_height(heights: list[int]) -> None:
    """The check the real-sheet tests make on the heights of a sheet's figures."""
    assert max(heights) - min(heights) <= MAX_SPREAD


def assert_strip_has_no_key_colour(strip) -> None:
    """The check the real-sheet test makes on a carved strip."""
    assert count_key_pixels(strip) == 0
    # an opaque strip pixel nearer the key colour than the cut allows would be a rim
    shown = strip.rgba[..., 3] > 0
    px = strip.rgba[shown][:, :3].astype(np.int32)
    assert int(np.abs(px - KEY_RGB).max(axis=-1).min()) > TOL


def test_the_real_hero_sheet_carves_into_a_strip_without_loss():
    from build import strip_from_views

    root = Path(__file__).resolve().parent.parent
    sheet_path = root / "art" / "hero_views.png"
    views = load_views(sheet_path)
    # the sheet holds side, front and back only: the photo has no top view
    assert set(views) == {"side", "front", "back"}
    for name, v in views.items():
        assert (v != EMPTY).any(), name
    assert views["side"].shape[0] == views["front"].shape[0] == views["back"].shape[0]
    assert views["back"].shape == (views["side"].shape[0], views["front"].shape[1])
    assert nearest_key_distance(views) > TOL
    # the loader's heights are the picture's own heights, measured above
    heights, union = measure_sheet_heights(sheet_path)
    assert len(heights) == 3
    assert_views_are_one_height(heights)  # the three figures really are one size
    assert views["side"].shape[0] == union  # and the loader cut them to that, not more or less
    # and what build.py --sheet does with it: cut to sprite size, then carved
    # from the three views. The sizes are read from the views, never written
    # down here, so another sheet can replace this one.
    views = shrink_views(views, 64)
    strip, occ = strip_from_views(views)
    height = views["side"].shape[0]
    length = views["side"].shape[1]
    width = views["front"].shape[1]
    assert strip.count == height == occ.shape[0]
    assert occ.shape == (height, length, width)
    assert strip.slice_w == width and strip.slice_h == length
    assert strip.rgba.shape == (strip.slice_h, strip.count * strip.slice_w, 4)
    assert int((strip.rgba[..., 3] > 0).sum()) > 0
    assert count_key_pixels(strip) == 0
    # an opaque strip pixel nearer the key colour than the cut allows would be a rim
    shown = strip.rgba[..., 3] > 0
    px = strip.rgba[shown][:, :3].astype(np.int32)
    assert int(np.abs(px - KEY_RGB).max(axis=-1).min()) > TOL
    # a sheet is cut down to sprite size, so the strip is far under the texture limit
    assert strip.rgba.shape[1] < 16384


def test_a_sheet_whose_views_are_not_the_same_height_is_caught(tmp_path):
    # The loader gives the standing views one shared row range, so its own
    # output cannot show a short view. Measuring the picture does: a sheet
    # with the side figure twelve rows shorter must fail here.
    root = Path(__file__).resolve().parent.parent
    with Image.open(root / "art" / "hero_views.png") as img:
        sheet = np.asarray(img.convert("RGB")).copy()
    blocks = [b for b in _runs((np.abs(sheet.astype(np.int32) - KEY_RGB).max(axis=-1) > TOL).any(axis=0))]
    x0, x1 = blocks[0]
    rows = np.flatnonzero((np.abs(sheet[:, x0:x1].astype(np.int32) - KEY_RGB).max(axis=-1) > TOL).any(axis=1))
    sheet[rows[0] : rows[0] + 12, x0:x1] = KEY_RGB.astype(np.uint8)  # the side figure loses its top twelve rows
    bad = tmp_path / "bad_views.png"
    Image.fromarray(sheet, "RGB").save(bad)
    before, _ = measure_sheet_heights(root / "art" / "hero_views.png")
    heights, _ = measure_sheet_heights(bad)
    assert heights[0] == before[0] - 12  # the cut rows were solid, so the side figure is exactly twelve shorter
    assert max(heights) - min(heights) > MAX_SPREAD  # the check the real-sheet tests make, and it fails here


def test_the_real_hero_sheet_loads_as_three_views_of_one_height():
    # The sheet in art/ is cut from the turnaround photo and has no top view.
    # This test uses only the cutter (no build.py), and reads every size from
    # the sheet itself, so a better sheet can replace this one.
    root = Path(__file__).resolve().parent.parent
    sheet_path = root / "art" / "hero_views.png"
    views = load_views(sheet_path)
    assert set(views) == {"side", "front", "back"}
    for name, v in views.items():
        assert (v != EMPTY).any(), name
    assert views["side"].shape[0] == views["front"].shape[0] == views["back"].shape[0]
    assert views["back"].shape == (views["side"].shape[0], views["front"].shape[1])
    assert nearest_key_distance(views) > TOL  # no key colour left, rim included
    heights, union = measure_sheet_heights(sheet_path)
    assert_views_are_one_height(heights)
    assert views["side"].shape[0] == union


def test_the_real_sheet_checks_fail_when_the_sheet_or_the_strip_is_wrong(tmp_path):
    # The checks the two tests above make must be able to fail. The same real
    # sheet is broken on purpose: one figure loses its top twelve rows, and the
    # strip gets one key-coloured pixel. Each check must reject it, so taking
    # a check out of the tests above makes this test fail.
    from build import strip_from_views

    root = Path(__file__).resolve().parent.parent
    sheet_path = root / "art" / "hero_views.png"
    with Image.open(sheet_path) as img:
        sheet = np.asarray(img.convert("RGB")).copy()
    blocks = [b for b in _runs((np.abs(sheet.astype(np.int32) - KEY_RGB).max(axis=-1) > TOL).any(axis=0))]
    x0, x1 = blocks[0]
    rows = np.flatnonzero((np.abs(sheet[:, x0:x1].astype(np.int32) - KEY_RGB).max(axis=-1) > TOL).any(axis=1))
    sheet[rows[0] : rows[0] + 12, x0:x1] = KEY_RGB.astype(np.uint8)  # the side figure loses its top twelve rows
    bad = tmp_path / "bad_views.png"
    Image.fromarray(sheet, "RGB").save(bad)

    before, _ = measure_sheet_heights(sheet_path)
    heights, _ = measure_sheet_heights(bad)
    assert heights[0] == before[0] - 12  # the sheet really was broken
    with pytest.raises(AssertionError):
        assert_views_are_one_height(heights)

    strip, _ = strip_from_views(shrink_views(load_views(sheet_path), 64))
    shown = np.argwhere(strip.rgba[..., 3] > 0)
    assert len(shown) > 0
    strip.rgba[shown[0][0], shown[0][1], :3] = KEY_RGB.astype(np.uint8)  # one visible pixel in the key colour
    with pytest.raises(AssertionError):
        assert_strip_has_no_key_colour(strip)


def test_a_strip_too_wide_for_a_texture_is_reported_as_a_problem():
    # A sheet at photo size carves into a strip no texture can hold. The old
    # pass rule (key pixels 0 and width = count * slice_w) called it PASS.
    from build import MAX_STRIP_W, strip_from_views, strip_problems

    views = project(step_model())
    strip, _ = strip_from_views(views_from_sheet(sheet_from(views)))
    checks = {"key_pixels": 0, "hollow_voxels": 0}
    assert strip_problems(strip, checks) == []
    wide = strip.__class__(rgba=np.zeros((strip.slice_h, MAX_STRIP_W + 1, 4), dtype=np.uint8),
                           count=MAX_STRIP_W + 1, slice_w=1, slice_h=strip.slice_h)
    assert any("wide" in sentence for sentence in strip_problems(wide, checks))


def test_a_missing_sheet_path_is_an_error_and_writes_nothing(tmp_path):
    # A mistyped or missing --sheet path must not fall back to building the
    # rover: that used to leave a rover picture where the person's sheet goes.
    import build

    target = tmp_path / "hero_views.png"
    argv = sys.argv
    sys.argv = ["build.py", "--sheet", str(target), "--out", str(tmp_path / "s.png"), "--json", str(tmp_path / "s.json")]
    try:
        code = build.main()
    finally:
        sys.argv = argv
    assert code == 2
    assert not target.exists()
    assert not (tmp_path / "s.png").exists()


def test_a_sheet_too_wide_for_a_texture_is_refused_before_anything_is_written(tmp_path, monkeypatch):
    # The strip's width follows from the views, so build.py can refuse a sheet
    # that is too big before it carves or saves. It used to write the unusable
    # strip picture and its JSON first, and only then print FAIL.
    import build

    monkeypatch.setattr(build, "MAX_STRIP_W", 10)  # the step model's strip is 5 x 4 = 20 px wide
    sheet = tmp_path / "big_views.png"
    Image.fromarray(sheet_from(project(step_model())), mode="RGB").save(sheet)
    out = tmp_path / "big_strip.png"
    argv = sys.argv
    sys.argv = ["build.py", "--sheet", str(sheet), "--out", str(out), "--json", str(out.with_suffix(".json"))]
    try:
        code = build.main()
    finally:
        sys.argv = argv
    assert code == 1
    assert not out.exists()
    assert not out.with_suffix(".json").exists()
