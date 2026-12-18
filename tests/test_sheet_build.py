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


def assert_sheet_picture_has_no_key_fringe(path) -> None:
    """The check on the sheet picture itself: no pixel is near the key colour without being it.

    The loader throws such pixels away, so a check on its output can never fail.
    This one reads the picture, so a sheet with a magenta fringe is caught.
    """
    with Image.open(path) as img:
        rgb = np.asarray(img.convert("RGB")).astype(np.int32)
    d = np.abs(rgb - KEY_RGB).max(axis=-1)
    assert int(((d > 0) & (d <= TOL)).sum()) == 0


def solid_heights(views: dict[str, np.ndarray]) -> dict[str, int]:
    """How many rows each view's own figure fills, top to bottom."""
    out = {}
    for name, v in views.items():
        rows = np.flatnonzero((v != EMPTY).any(axis=1))
        out[name] = int(rows[-1] - rows[0] + 1)
    return out


def assert_carved_views_are_one_height(views: dict[str, np.ndarray]) -> None:
    """The check on the views that are carved: their figures differ by at most one row.

    At sprite size one row is about ten rows of the photo, so a view that is
    two rows shorter has lost the top of the figure and must be refused.
    """
    heights = solid_heights(views)
    assert max(heights.values()) - min(heights.values()) <= 1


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
    assert_sheet_picture_has_no_key_fringe(sheet_path)
    # the loader's heights are the picture's own heights, measured above
    heights, union = measure_sheet_heights(sheet_path)
    assert len(heights) == 3
    assert_views_are_one_height(heights)  # the three figures really are one size
    assert views["side"].shape[0] == union  # and the loader cut them to that, not more or less
    # and what build.py --sheet does with it: cut to sprite size, then carved
    # from the three views. The sizes are read from the views, never written
    # down here, so another sheet can replace this one.
    views = shrink_views(views, 64)
    assert_carved_views_are_one_height(views)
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
    # The shipped sheet must pass the build's own list of problems. That list
    # holds no key colour, no carved voxel left black (a hole in the stack),
    # a strip a texture can hold, and side pixels that were not cut away.
    import build

    checks = {
        "key_pixels": count_key_pixels(strip),
        "hollow_voxels": build.hollow_voxels(strip, occ),
        "side_pixels": int((views["side"] != EMPTY).sum()),
        "side_pixels_lost": build.side_pixels_lost(views),
    }
    assert checks["hollow_voxels"] == 0
    assert build.strip_problems(strip, checks) == []  # the shipped sheet, not a made-up one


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
    # one pixel inside the side figure's body is nearly key colour, the way a
    # fringe looks in a real picture. KEY_RGB has a 255 channel, so a pixel
    # "five away" must be made by hand or it wraps round to white.
    body = np.argwhere(np.abs(sheet[:, x0:x1].astype(np.int32) - KEY_RGB).max(axis=-1) > TOL)[0]
    sheet[body[0], x0 + body[1]] = (250, 5, 250)
    bad = tmp_path / "bad_views.png"
    Image.fromarray(sheet, "RGB").save(bad)

    before, _ = measure_sheet_heights(sheet_path)
    heights, _ = measure_sheet_heights(bad)
    assert heights[0] == before[0] - 12  # the sheet really was broken
    with pytest.raises(AssertionError):
        assert_views_are_one_height(heights)
    with pytest.raises(AssertionError):
        assert_sheet_picture_has_no_key_fringe(bad)
    # a figure three rows shorter than the others is refused too (the limit is 2)
    sheet[rows[0] + 12 : rows[0] + 15, x0:x1] = KEY_RGB.astype(np.uint8)
    sheet[body[0], x0 + body[1]] = KEY_RGB.astype(np.uint8)
    worse = tmp_path / "worse_views.png"
    Image.fromarray(sheet, "RGB").save(worse)
    assert measure_sheet_heights(worse)[0][0] == before[0] - 15
    with pytest.raises(AssertionError):
        assert_views_are_one_height(measure_sheet_heights(worse)[0])
    # at sprite size one row is about ten rows of the photo. A figure 25 rows
    # shorter carves two rows shorter, and that must be refused as well.
    sheet[rows[0] + 15 : rows[0] + 25, x0:x1] = KEY_RGB.astype(np.uint8)
    shortest = tmp_path / "shortest_views.png"
    Image.fromarray(sheet, "RGB").save(shortest)
    carved = shrink_views(load_views(shortest), 64)
    assert solid_heights(carved)["side"] == solid_heights(carved)["front"] - 2  # really two rows shorter
    with pytest.raises(AssertionError):
        assert_carved_views_are_one_height(carved)

    strip, _ = strip_from_views(shrink_views(load_views(sheet_path), 64))
    shown = np.argwhere(strip.rgba[..., 3] > 0)
    assert len(shown) > 0
    strip.rgba[shown[0][0], shown[0][1], :3] = KEY_RGB.astype(np.uint8)  # one visible pixel in the key colour
    with pytest.raises(AssertionError):
        assert_strip_has_no_key_colour(strip)


def test_the_real_sheet_with_a_blended_rim_loses_the_rim(tmp_path, monkeypatch):
    # The rim cut in view_sheet.py removes an outline that is mostly key
    # colour. This takes the real sheet and blends its outline 70% toward the
    # key colour, the way a photo's edge is, and the views that come back must
    # hold about the sheet's inside only. With the rim cut taken away the
    # loader keeps about 13,000 rim pixels and the first check fails.
    import view_sheet

    root = Path(__file__).resolve().parent.parent
    with Image.open(root / "art" / "hero_views.png") as img:
        sheet = np.asarray(img.convert("RGB")).astype(np.int32)
    solid = np.abs(sheet - KEY_RGB).max(axis=-1) > TOL
    h, w = solid.shape
    pad = np.pad(solid, 1, constant_values=False)
    inside = solid.copy()
    for dy in range(3):
        for dx in range(3):
            inside &= pad[dy : dy + h, dx : dx + w]
    outline = solid & ~inside
    rimmed = sheet.copy()
    rimmed[outline] = np.round(sheet[outline] * 0.3 + KEY_RGB * 0.7)
    path = tmp_path / "rimmed_views.png"
    Image.fromarray(rimmed.astype(np.uint8), "RGB").save(path)

    def loaded_pixels() -> int:
        return sum(int((v != EMPTY).sum()) for v in load_views(path).values())

    limit = int(inside.sum() * 1.01)
    assert loaded_pixels() <= limit  # the rim is gone
    cut = view_sheet._fringe
    monkeypatch.setattr(view_sheet, "_fringe", lambda s, d: cut(s, d) & False)
    assert loaded_pixels() > limit  # without the rim cut the same sheet keeps the rim


def test_views_that_disagree_lose_side_pixels_and_the_build_reports_it(tmp_path):
    # A strip is carved where the side, front and back views agree. If the
    # front photo shows nothing in the lower half, every side pixel there is
    # cut away and the hero loses its legs. The build must say so and not PASS.
    import build

    views = shrink_views(load_views(Path(__file__).resolve().parent.parent / "art" / "hero_views.png"), 64)
    assert build.side_pixels_lost(views) <= views["side"].shape[0] * views["side"].shape[1] * build.MAX_SIDE_LOST_SHARE
    strip, _ = build.strip_from_views(views)
    good = {"key_pixels": 0, "hollow_voxels": 0, "side_pixels": int((views["side"] != 0).sum()),
            "side_pixels_lost": build.side_pixels_lost(views)}
    assert build.strip_problems(strip, good) == []  # the real hero passes

    cut = {k: v.copy() for k, v in views.items()}
    rows = cut["front"].shape[0]
    cut["front"][rows // 2 :] = EMPTY  # neither end shows the lower half
    cut["back"][rows // 2 :] = EMPTY
    assert build.side_pixels_lost(cut) > good["side_pixels"] * build.MAX_SIDE_LOST_SHARE
    bad_strip, _ = build.strip_from_views(cut)
    problems = build.strip_problems(bad_strip, {**good, "side_pixels_lost": build.side_pixels_lost(cut)})
    assert any("side-view" in sentence for sentence in problems)

    # and the command itself prints FAIL and returns 1 for such a sheet
    sheet = tmp_path / "halved_views.png"
    Image.fromarray(sheet_from(cut), mode="RGB").save(sheet)
    out = tmp_path / "halved_strip.png"
    argv = sys.argv
    sys.argv = ["build.py", "--sheet", str(sheet), "--out", str(out), "--json", str(out.with_suffix(".json"))]
    try:
        code = build.main()
    finally:
        sys.argv = argv
    assert code == 1


def test_front_and_back_outline_loss_are_enforced():
    import build

    views = {
        "side": np.ones((3, 2), dtype=np.int32),
        "front": np.ones((3, 4), dtype=np.int32),
        "back": np.ones((3, 4), dtype=np.int32),
    }
    views["side"][-2:] = EMPTY
    views["front"][-2:] = 0x808080
    views["back"][-2:] = 0x808080
    strip, _ = build.strip_from_views({**views, "back": views["back"][:, ::-1]})
    checks = {"key_pixels": 0, "hollow_voxels": 0,
              "front_pixels": int((views["front"] != EMPTY).sum()),
              "back_pixels": int((views["back"] != EMPTY).sum()),
              **build.outline_pixels_lost(views)}
    problems = build.strip_problems(strip, checks)
    assert any("front-view" in sentence for sentence in problems)
    assert any("back-view" in sentence for sentence in problems)
    checks.pop("front_pixels_lost")
    checks.pop("back_pixels_lost")
    assert not any("outline pixels" in sentence for sentence in build.strip_problems(strip, checks))
    assert any("front view is empty" in sentence for sentence in build.strip_problems(
        strip, {**checks, "front_pixels": 0, "back_pixels": 1}))


def test_cli_rejects_an_erased_front_view(tmp_path, monkeypatch):
    """The real build command refuses a sheet with no front outline."""
    import build

    sheet = tmp_path / "erased_views.png"
    Image.fromarray(sheet_from(project(step_model())), mode="RGB").save(sheet)
    real_load_views = build.load_views

    def erase_front(path):
        views = real_load_views(path)
        views["front"][:] = EMPTY
        return views

    monkeypatch.setattr(build, "load_views", erase_front)
    out = tmp_path / "erased_strip.png"
    monkeypatch.setattr(sys, "argv", ["build.py", "--sheet", str(sheet), "--out", str(out),
                                     "--json", str(out.with_suffix(".json"))])
    assert build.main() == 1


def test_build_path_carves_a_one_sided_protrusion():
    import build

    views = {
        "side": np.full((3, 4), 0x808080, dtype=np.int32),
        "front": np.full((3, 5), 0x808080, dtype=np.int32),
        "back": np.full((3, 5), 0x808080, dtype=np.int32),
    }
    views["front"][-1, :4] = EMPTY
    views["back"][-1, 1:] = EMPTY  # as drawn; only the mirrored right edge remains
    _, occ = build.strip_from_views(views)
    assert occ[0, :, 4].all()
    assert not occ[0, :, :4].any()


def test_three_view_paint_keeps_side_colour_and_reports_a_black_hole():
    from build import hollow_voxels, strip_from_views

    views = {
        "side": np.full((2, 2), 0x123456, dtype=np.int32),
        "front": np.full((2, 2), 0x808080, dtype=np.int32),
        "back": np.full((2, 2), 0x808080, dtype=np.int32),
    }
    strip, occ = strip_from_views(views)
    expected = round(0x12 * 0.74)
    assert strip.slice_at(0)[..., 0][occ[0]].min() == expected
    views["side"][:] = EMPTY
    strip, occ = strip_from_views(views)
    assert hollow_voxels(strip, occ) == 0  # an absent side uses a coloured end, not a false hole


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
