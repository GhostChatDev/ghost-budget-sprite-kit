#!/usr/bin/env python3
"""Tests for the picture cutter. Run from this folder:  python3 -m pytest tests -q

Every test builds a sheet, loads it with the real loader and checks what comes
back. Nothing here matches text in the source.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from view_sheet import _runs, load_views, views_from_sheet  # noqa: E402
from voxel_rover import EMPTY, KEY, Model, dune_rover, project  # noqa: E402

KEY_RGB = np.array([(KEY >> 16) & 255, (KEY >> 8) & 255, KEY & 255], dtype=np.int32)
TOL = 32  # the loader's default cut distance; a test must not depend on a hidden number


def step_model() -> Model:
    """A plinth with a tower: 4 wide, 6 long, 5 tall, three colours by height."""
    rgb = np.zeros((5, 6, 4), dtype=np.int32)
    rgb[0:2, :, :] = 0x8A6B3F
    rgb[2:5, 1:4, 1:3] = 0xC9A06A
    rgb[4, 2, 1] = 0xFFD166
    return Model(rgb=rgb)


def block_model() -> Model:
    """A plinth with a tower at hero size: 12 wide, 16 long, 20 tall."""
    rgb = np.zeros((20, 16, 12), dtype=np.int32)
    rgb[0:6, :, :] = 0x8A6B3F
    rgb[6:, 3:13, 2:10] = 0xC9A06A
    rgb[19, 7, 5] = 0xFFD166
    return Model(rgb=rgb)


def to_rgb(view: np.ndarray) -> np.ndarray:
    """A view turned into an (h, w, 3) picture with the key colour where it is empty."""
    out = np.tile(KEY_RGB.astype(np.uint8), (*view.shape, 1))
    solid = view != EMPTY
    out[solid, 0] = (view[solid] >> 16) & 255
    out[solid, 1] = (view[solid] >> 8) & 255
    out[solid, 2] = view[solid] & 255
    return out


def sheet_from(views: dict[str, np.ndarray], pad_top: int = 0, gap: int = 4, rim: float = 0.0) -> np.ndarray:
    """One picture of the four views in a row on the key colour, ground line shared.

    pad_top leaves empty key rows above every view, as an artist's sheet would.
    rim blends the outermost pixels into the key colour, the way a real picture
    is smoothed at its edges.
    """
    order = [k for k in ("top", "side", "front", "back") if k in views]  # a sheet may have no top view
    height = max(views[k].shape[0] for k in order) + pad_top
    width = sum(views[k].shape[1] for k in order) + gap * (len(order) - 1)
    sheet = np.tile(KEY_RGB.astype(np.uint8), (height, width, 1))
    x = 0
    for name in order:
        block = to_rgb(views[name]).astype(np.int32)
        solid = views[name] != EMPTY
        if rim > 0:
            p = np.pad(solid, 1, constant_values=False)
            inner = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
            edge = solid & ~inner
            block[edge] = np.round(block[edge] * (1 - rim) + KEY_RGB * rim).astype(np.int32)
        vh, vw = block.shape[:2]
        y = height - vh  # bottom row of every view is the ground line
        sheet[y : y + vh, x : x + vw] = block.astype(np.uint8)
        x += vw + gap
    return sheet


def nearest_key_distance(views: dict[str, np.ndarray]) -> int:
    """The smallest distance to the key colour among all non-empty pixels of all views."""
    best = 255
    for v in views.values():
        if not (v != EMPTY).any():
            continue
        px = to_rgb(v)[v != EMPTY].astype(np.int32)
        best = min(best, int(np.abs(px - KEY_RGB).max(axis=-1).min()))
    return best


def test_sheet_gives_back_the_four_views():
    views = project(step_model())
    got = views_from_sheet(sheet_from(views))
    assert set(got) == {"top", "side", "front", "back"}
    for name, v in views.items():
        assert np.array_equal(got[name], v[:, ::-1] if name == "back" else v), name


def test_standing_views_come_back_equal_height_and_grounded():
    views = project(step_model())
    got = views_from_sheet(sheet_from(views, pad_top=3))
    assert got["side"].shape[0] == got["front"].shape[0] == got["back"].shape[0]
    assert got["side"].shape[0] == 5  # the empty rows above the views are cut away
    assert got["side"][-1].any() and got["front"][-1].any() and got["back"][-1].any()
    assert got["top"].shape == (got["side"].shape[1], got["front"].shape[1])


def test_blended_edge_leaves_no_key_colour_and_keeps_the_inside():
    # A hero-sized shape: the step model's front view is two pixels wide, so
    # it has no pixel with solid neighbours all round to check.
    views = project(block_model())
    got = views_from_sheet(sheet_from(views, rim=0.35))
    assert nearest_key_distance(got) > 3 * TOL  # not even a faint rim
    for name, v in views.items():
        assert (got[name] != EMPTY).sum() > 0, name
        # the blended outline may be cut; every pixel inside it must be exact
        solid = v != EMPTY
        h, w = solid.shape
        pad = np.pad(solid, 1, constant_values=False)
        inside = solid.copy()
        for dy in range(3):
            for dx in range(3):
                inside &= pad[dy : dy + h, dx : dx + w]
        assert inside.any(), name
        assert np.array_equal(got[name][inside], v[inside]), name


def test_an_edge_that_is_mostly_key_colour_is_cut_away():
    # rim 0.7: an edge pixel that is mostly key colour, as a blurry photo has.
    # With the fringe cut the nearest key colour is 160 steps away; without it
    # the loader keeps those pixels and the nearest is 48, inside 3 * TOL.
    views = project(block_model())
    got = views_from_sheet(sheet_from(views, rim=0.7))
    assert nearest_key_distance(got) > 3 * TOL
    for name in views:
        assert (got[name] != EMPTY).any(), name


def test_jpeg_noise_does_not_break_the_cut(tmp_path):
    # A hero-sized shape, not the tiny one: a JPEG smears edges by a pixel or
    # two, which a shape only two pixels wide cannot survive at any setting.
    views = project(block_model())
    path = tmp_path / "sheet.jpg"
    Image.fromarray(sheet_from(views, rim=0.35), mode="RGB").save(path, quality=70)
    got = load_views(path)
    assert len(got) == 4
    for name, v in views.items():
        assert (got[name] != EMPTY).sum() > 0, name
    assert nearest_key_distance(got) > TOL


def test_stray_pixels_in_the_gap_do_not_make_a_fifth_view():
    views = project(step_model())
    sheet = sheet_from(views)
    sheet[0, 15] = (10, 200, 10)
    sheet[3, 16] = (10, 10, 200)
    got = views_from_sheet(sheet)
    for name, v in views.items():
        assert np.array_equal(got[name], v), name


def test_wrong_number_of_views_is_refused():
    views = project(step_model())
    sheet = sheet_from(views)
    cut = sheet[:, : sheet.shape[1] // 2]  # only the top and side views are left
    with pytest.raises(ValueError) as err:
        views_from_sheet(cut)
    assert "2" in str(err.value)


def test_top_view_of_the_wrong_size_is_refused():
    views = project(step_model())
    wide = np.zeros((6, 5), dtype=np.int32)
    wide[:, :4] = views["top"]
    wide[:, 4] = 0xC9A06A
    views["top"] = wide
    with pytest.raises(ValueError) as err:
        views_from_sheet(sheet_from(views))
    assert "top" in str(err.value).lower()


def test_pure_black_shape_is_refused_because_the_kit_reads_black_as_empty():
    sheet = sheet_from(project(step_model()))
    sheet[3, 19] = (0, 0, 0)  # one pure black pixel inside the front view
    with pytest.raises(ValueError) as err:
        views_from_sheet(sheet)
    assert "black" in str(err.value).lower()


def test_the_kits_own_rover_sheet_comes_back_exact():
    # The rover has parts only two pixels big; a cut that keeps only the big
    # shapes returns a side view one pixel too short and refuses the sheet.
    views = project(dune_rover())
    got = views_from_sheet(sheet_from(views))
    for name, v in views.items():
        expected = v[:, ::-1] if name == "back" else v
        assert np.array_equal(got[name], expected), name


def test_faint_specks_of_two_or_three_pixels_go():
    # Key colour plus ringing, 60 steps away with the cut at 32: noise.
    views = project(step_model())
    sheet = sheet_from(views, pad_top=4)
    faint = KEY_RGB + np.array([-50, 0, -60])
    sheet[0:2, 15] = faint  # two faint pixels in the gap between side and front
    sheet[1, 16] = faint  # joined to them, so the group is three pixels
    sheet[1, 1] = KEY_RGB + np.array([-40, 40, -200])  # a lone strong pixel: ringing can do this
    got = views_from_sheet(sheet, tolerance=TOL)
    assert set(got) == {"top", "side", "front", "back"}
    for name, v in views.items():
        assert np.array_equal(got[name], v), name


def measure_sheet_heights(path):
    """Heights of the figures in the sheet picture, measured from the picture itself.

    No loader involved: non-key pixels are found, split into column blocks at
    gaps, and each block's top and bottom row give its height. The second
    value is the height from the highest top to the lowest bottom of all
    blocks. A test compares the loader's answer with these, so a loader that
    silently pads or cuts a short view cannot hide a bad sheet.
    """
    with Image.open(path) as img:
        rgb = np.asarray(img.convert("RGB")).astype(np.int32)
    solid = np.abs(rgb - KEY_RGB).max(axis=-1) > TOL
    blocks, tops, bottoms = [], [], []
    for start, end in _runs(solid.any(axis=0)):
        if blocks and start - blocks[-1][1] < 12:
            blocks[-1] = (blocks[-1][0], end)
        else:
            blocks.append((start, end))
    out = []
    for x0, x1 in blocks:
        rows = np.flatnonzero(solid[:, x0:x1].any(axis=1))
        out.append(int(rows[-1] - rows[0] + 1))
        tops.append(int(rows[0]))
        bottoms.append(int(rows[-1]))
    return out, max(bottoms) - min(tops) + 1


# How far the figures of one sheet may differ in height, in pixels. A real
# turnaround is drawn by hand or generated, so its figures rarely match to the
# pixel; this photo's three figures differ by 2 px. The limit is the photo's own
# spread: a figure 3 px shorter than the others is refused, not padded.
MAX_SPREAD = 2


def test_three_views_are_taken_as_they_are_and_nothing_is_made_up():
    # A sheet without a top view comes back with side, front and back only.
    views = project(step_model())
    three = {k: views[k] for k in ("side", "front", "back")}
    got = views_from_sheet(sheet_from(three))
    assert set(got) == {"side", "front", "back"}
    for name, v in three.items():
        assert np.array_equal(got[name], v), name
    # two views are still refused
    with pytest.raises(ValueError):
        views_from_sheet(sheet_from({"side": views["side"], "front": views["front"]}))


def test_a_narrower_end_view_never_takes_pixels_from_its_neighbour():
    # The back figure is 30 columns narrower than the front one and the gap
    # between figures is 4 columns, so the window that centres the back view
    # reaches into the front figure. The back view must still hold only its
    # own ten columns.
    wide = Model(rgb=np.full((5, 6, 40), 0xC9A06A, dtype=np.int32))
    views = project(wide)
    views["back"] = views["back"][:, 15:25].copy()
    got = views_from_sheet(sheet_from(views, gap=4))
    assert got["back"].shape == views["front"].shape
    filled = np.flatnonzero((got["back"] != EMPTY).any(axis=0))
    assert filled.tolist() == list(range(15, 25))
    assert np.array_equal(got["back"][:, 15:25], views["back"])


def test_shrinking_keeps_the_views_in_proportion():
    from view_sheet import shrink_views

    views = project(block_model())
    small = shrink_views(views, 10)
    assert {k: v.shape for k, v in small.items()} == {"top": (8, 6), "side": (10, 8), "front": (10, 6),
                                                      "back": (10, 6)}
    for name, v in small.items():
        assert (v != EMPTY).any(), name
    assert all(np.array_equal(shrink_views(views, 100)[k], v) for k, v in views.items())  # small enough: untouched


def test_a_sheet_whose_views_are_not_the_same_height_is_caught(tmp_path):
    # The loader gives the standing views one shared row range, so its own
    # output cannot show a short view. Measuring the picture does. The sheet
    # here is built by the test, so the cutter's tests need no picture in art/.
    views = project(block_model())
    # the gap is 12 columns so the three figures are separate blocks
    sheet = sheet_from({k: views[k] for k in ("side", "front", "back")}, gap=12)
    good = tmp_path / "good.png"
    Image.fromarray(sheet, "RGB").save(good)
    x0, x1 = _runs((np.abs(sheet.astype(np.int32) - KEY_RGB).max(axis=-1) > TOL).any(axis=0))[0]
    rows = np.flatnonzero((np.abs(sheet[:, x0:x1].astype(np.int32) - KEY_RGB).max(axis=-1) > TOL).any(axis=1))
    sheet[rows[0] : rows[0] + 12, x0:x1] = KEY_RGB.astype(np.uint8)  # the side figure loses its top twelve rows
    bad = tmp_path / "bad.png"
    Image.fromarray(sheet, "RGB").save(bad)

    before, union = measure_sheet_heights(good)
    assert max(before) - min(before) <= MAX_SPREAD
    assert load_views(good)["side"].shape[0] == union  # the loader cut the good sheet to its own height
    heights, _ = measure_sheet_heights(bad)
    assert heights[0] == before[0] - 12  # the cut rows were solid, so the side figure is exactly twelve shorter
    assert max(heights) - min(heights) > MAX_SPREAD  # the check the real-sheet tests make, and it fails here


def test_black_label_pixels_on_the_background_do_not_refuse_the_sheet():
    views = project(step_model())
    sheet = sheet_from(views, pad_top=4)
    sheet[0, 0] = (0, 0, 0)  # a lone black letter pixel in the margin
    sheet[0, sheet.shape[1] // 2] = (0, 0, 0)
    got = views_from_sheet(sheet)
    for name, v in views.items():
        assert np.array_equal(got[name], v), name


def test_mirrored_back_carves_a_one_sided_protrusion():
    from carve import carve_three_views

    views = {
        "side": np.full((3, 4), 0x808080, dtype=np.int32),
        "front": np.full((3, 5), 0x808080, dtype=np.int32),
        "back": np.full((3, 5), 0x808080, dtype=np.int32),
    }
    views["front"][-1, 0] = EMPTY
    views["front"][-1, 4] = EMPTY
    views["back"][-1, 1:] = EMPTY  # after mirroring, its ground pixel is on the right
    sheet = sheet_from(views, gap=12)
    aligned = views_from_sheet(sheet, min_blob=1)
    assert np.array_equal(aligned["back"], views["back"][:, ::-1])
    occ = carve_three_views(views)
    assert occ[0, :, 4].all()
    assert not occ[0, :, 0].any()
    assert not np.array_equal(carve_three_views({**views, "back": views["back"][:, ::-1]}), occ)


def test_a_sword_drawn_only_on_the_front_survives():
    from carve import carve_three_views

    views = {
        "side": np.full((1, 2), 0x808080, dtype=np.int32),
        "front": np.full((1, 5), 0x808080, dtype=np.int32),
        "back": np.zeros((1, 5), dtype=np.int32),
    }
    views["back"][0, 1:4] = 0x808080
    views["front"][0, 4] = 0xC0C0C0  # sword beyond the body's right edge
    occ = carve_three_views(views)
    assert occ[0, :, 4].all()


def test_near_black_shape_is_kept():
    views = project(step_model())
    views["front"][0, 1] = 0x050505
    got = views_from_sheet(sheet_from(views))
    assert int(got["front"][0, 1]) == 0x050505
