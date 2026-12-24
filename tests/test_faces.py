"""Tests for per-face painting (faces.paint_faces and carve.paint)."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from build import outside_colour_counts  # noqa: E402
from carve import carve, paint  # noqa: E402
from voxel_rover import GLASS, dune_rover, project  # noqa: E402


def test_block_keeps_red_front_blue_back_and_green_sides():
    red, blue, green = 0xFF0000, 0x0000FF, 0x00FF00
    occ = np.ones((5, 5, 5), dtype=bool)
    views = {
        "front": np.full((5, 5), red, dtype=np.int32),
        "back": np.full((5, 5), blue, dtype=np.int32),
        "side": np.full((5, 5), green, dtype=np.int32),
    }
    rgb = paint(None, views, occ)
    # Interior of each face (away from corner ties) keeps its own view's colour.
    assert np.all(rgb[2, 4, 1:4] == red)
    assert np.all(rgb[2, 0, 1:4] == blue)
    assert np.all(rgb[2, 1:4, 0] == green)
    assert np.all(rgb[2, 1:4, 4] == green)


def test_rover_has_glass_voxels_and_over_90_percent_outside_colours_right():
    model = dune_rover()
    views = project(model)
    occ = carve(views)
    rgb = paint(model, views, occ)
    glass_count = int(np.count_nonzero(occ & (rgb == GLASS)))
    assert glass_count > 0
    outside, right = outside_colour_counts(model, rgb, occ)
    assert outside > 0
    assert right / outside >= 0.90
