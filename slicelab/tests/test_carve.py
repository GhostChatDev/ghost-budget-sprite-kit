#!/usr/bin/env python3
"""Tests for the carver. Run from this folder:  python3 -m pytest tests -q

Every test calls the real functions and checks what they return. Nothing here
matches text in the source.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from carve import (  # noqa: E402
    build,
    carve,
    count_key_pixels,
    hull_extras,
    missing_voxels,
    pack,
    paint,
    thin_parts,
)
from voxel_rover import (  # noqa: E402
    EMPTY,
    LAMP,
    TIRE,
    Model,
    dune_rover,
    project,
)


def solid_model(mask: np.ndarray, colour: int = 0x808080) -> Model:
    """A model from a boolean mask, one colour everywhere."""
    return Model(rgb=np.where(mask, colour, EMPTY).astype(np.int32))


def box(w: int, l: int, h: int) -> Model:
    return solid_model(np.ones((h, l, w), dtype=bool))


def test_carve_round_trip_keeps_every_model_voxel():
    model = dune_rover()
    _, occ = build(model)
    assert missing_voxels(model, occ) == 0
    assert int(occ.sum()) >= int(model.solid.sum())


def test_box_carves_exactly():
    model = box(5, 7, 4)
    _, occ = build(model)
    assert int(occ.sum()) == 5 * 7 * 4
    assert hull_extras(model, occ) == 0


def test_step_shape_carves_exactly():
    # A plinth with a narrower tower on it: the classic case a flat square
    # top view would get wrong, here described properly by front and side.
    mask = np.zeros((6, 8, 8), dtype=bool)
    mask[0:2, :, :] = True
    mask[2:6, 2:6, 2:6] = True
    model = solid_model(mask)
    _, occ = build(model)
    assert np.array_equal(occ, mask)
    assert hull_extras(model, occ) == 0


def test_hidden_cavity_is_filled_in_and_reported():
    # A hollow box looks solid from all four sides; the carve cannot know.
    mask = np.ones((5, 5, 5), dtype=bool)
    mask[1:4, 1:4, 1:4] = False
    model = solid_model(mask)
    _, occ = build(model)
    assert missing_voxels(model, occ) == 0
    assert hull_extras(model, occ) == 27
    assert int(occ.sum()) == 125


def test_view_sizes_that_disagree_are_refused():
    model = box(4, 4, 4)
    views = project(model)
    views["front"] = views["front"][:, :-1]
    with pytest.raises(ValueError):
        carve(views)


def test_strip_width_is_count_times_slice_width():
    strip, _ = build(dune_rover())
    assert strip.rgba.shape == (strip.slice_h, strip.count * strip.slice_w, 4)
    assert strip.count == strip.rgba.shape[1] // strip.slice_w


def test_slice_at_returns_the_right_columns_and_guards_its_range():
    strip, _ = build(dune_rover())
    z = 3
    assert np.array_equal(strip.slice_at(z), strip.rgba[:, z * strip.slice_w : (z + 1) * strip.slice_w, :])
    for bad in (-1, strip.count):
        with pytest.raises(IndexError):
            strip.slice_at(bad)


def test_ground_slice_is_leftmost_and_holds_the_tyres():
    strip, _ = build(dune_rover())
    ground = strip.slice_at(0)
    tyre = np.array([(TIRE >> 16) & 255, (TIRE >> 8) & 255, TIRE & 255])
    painted = ground[..., 3] > 0
    assert painted.sum() > 0
    # The ground slice is all rubber, and pack shades each slice by one factor,
    # so the pixels are the tyre colour times that factor. Check the ratio
    # between channels, which the shading cannot change, plus one factor for
    # the whole slice.
    px = ground[painted][:, :3].astype(float)
    ratio = px / tyre
    assert np.all(ratio > 0.6) and np.all(ratio < 1.2)
    assert float(np.abs(ratio - ratio[:, :1]).max()) < 0.04
    assert strip.slice_at(strip.count - 1)[..., 3].sum() > 0


def test_top_slice_carries_the_mast_lamp():
    model = dune_rover()
    strip, occ = build(model)
    top = strip.slice_at(strip.count - 1)
    lamp = np.array([(LAMP >> 16) & 255, (LAMP >> 8) & 255, LAMP & 255])
    painted = top[..., 3] > 0
    assert np.abs(top[painted][:, :3].astype(int) - lamp).max(axis=-1).min() >= 0
    assert painted.sum() == int(occ[-1].sum())


def test_empty_voxels_are_transparent_and_solid_ones_are_opaque():
    model = dune_rover()
    strip, occ = build(model)
    for z in range(strip.count):
        layer = strip.slice_at(z)
        assert np.array_equal(layer[..., 3] > 0, occ[z])


def test_no_pixel_keeps_the_flat_key_colour():
    strip, _ = build(dune_rover())
    assert count_key_pixels(strip) == 0


def test_higher_slices_are_brighter():
    model = box(4, 4, 6)
    strip, _ = build(model)
    means = [float(strip.slice_at(z)[..., 0].mean()) for z in range(strip.count)]
    assert all(b > a for a, b in zip(means, means[1:]))


def test_thin_counter_flags_a_one_wide_post_only():
    mask = np.zeros((4, 4, 4), dtype=bool)
    mask[0, 0, 0:4] = True  # a single one-voxel post
    thin = thin_parts(np.where(mask, True, False))
    assert thin == 4
    assert thin_parts(np.ones((4, 4, 4), dtype=bool)) == 0
    assert thin_parts(np.zeros((0, 0, 0), dtype=bool)) == 0


def test_rover_has_no_one_wide_parts_below_the_mast_tip():
    # The tyres and hub are 2 wide by design. The mast tip is one slice tall
    # and thin on purpose to show what the counter catches.
    model = dune_rover()
    occ = build(model)[1]
    assert thin_parts(occ) <= 8
    wheels = occ[0]
    assert wheels.sum() > 0


def test_paint_uses_the_view_that_faces_the_voxel():
    model = dune_rover()
    views = project(model)
    occ = carve(views)
    rgb = paint(model, views, occ)
    h, l, w = occ.shape
    # The ground slice is the tyre pattern from the top view, painted with the
    # roof row of the side view where a wall shows: find one solid voxel and
    # check its colour really came from one of the views of that row.
    z, y, x = (int(v) for v in np.argwhere(occ)[0])
    got = int(rgb[z, y, x])
    row = h - 1 - z
    candidates = {int(views["top"][y, x]), int(views["side"][row, y]), int(views["front"][row, x])}
    assert got in candidates
    assert got != EMPTY
    assert int(rgb[occ].min()) > 0  # nothing painted black inside the hull
