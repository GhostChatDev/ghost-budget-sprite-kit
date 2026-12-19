"""Exercise the shared palette through views, carving and the build command."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import build  # noqa: E402
from palette import one_palette  # noqa: E402
from voxel_rover import TIRE, dune_rover, project  # noqa: E402


def visible_colours(views):
    return set(np.concatenate([view.ravel() for view in views.values()])) - {0}


def test_four_views_share_a_palette_and_keep_the_wheel_colour():
    views = project(dune_rover())
    # The front wheel is a slightly different dark colour, as in separate art.
    views["front"][views["front"] == TIRE] = 0x2D3037
    original = {name: view.copy() for name, view in views.items()}
    reduced = one_palette(views, 4)

    assert len(visible_colours(reduced)) <= 4
    side_wheel = reduced["side"][views["side"] == TIRE]
    front_wheel = reduced["front"][views["front"] == 0x2D3037]
    assert side_wheel.size and front_wheel.size
    assert len(set(side_wheel) | set(front_wheel)) == 1
    for name in views:
        assert np.array_equal(views[name], original[name])
        assert np.array_equal(reduced[name] == 0, views[name] == 0)
        assert reduced[name].shape == views[name].shape


def test_identical_colours_map_identically_across_all_views():
    views = {name: np.array([[0, 0x112233, colour]], dtype=np.int32)
             for name, colour in zip(("top", "side", "front", "back"),
                                     (0xEE4422, 0x33EE44, 0x4455EE, 0xAA77BB))}
    reduced = one_palette(views, 2)
    assert len(visible_colours(reduced)) <= 2
    assert len({view[0, 1] for view in reduced.values()}) == 1


def test_palette_keeps_few_colours_and_handles_empty_views():
    views = {"side": np.array([[0, 1, 0x123456]], dtype=np.int32),
             "front": np.zeros((2, 2), dtype=np.int32)}
    result = one_palette(views, 2)
    assert all(np.array_equal(result[name], view) for name, view in views.items())
    assert one_palette({}, 1) == {}
    assert not one_palette({"side": views["front"]}, 1)["side"].any()
    blackish = one_palette({"side": np.array([[1, 0x100]], dtype=np.int32)}, 1)
    assert np.all(blackish["side"] != 0)


@pytest.mark.parametrize("n", [0, -1, 257, 1.5, True])
def test_invalid_palette_size_is_refused(n):
    with pytest.raises(ValueError, match="n must be"):
        one_palette({}, n)


@pytest.mark.parametrize("n", [1, 2, 4, 8])
def test_strip_stays_inside_shared_palette_after_shading(n):
    views = project(dune_rover())
    reduced = one_palette(views, n)
    strip, occ = build.strip_from_views(views, colours=n)
    shown = strip.rgba[..., 3] > 0
    rgb = strip.rgba[shown, :3].astype(np.int32)
    packed = (rgb[:, 0] << 16) | (rgb[:, 1] << 8) | rgb[:, 2]
    assert occ.any()
    assert len(set(packed)) <= n
    assert set(packed) <= visible_colours(reduced)
    assert shown.sum() == occ.sum()


def test_build_command_writes_a_limited_palette(tmp_path, monkeypatch):
    output = tmp_path / "strip.png"
    monkeypatch.setattr(sys, "argv", ["build.py", "--colours", "8", "--out", str(output),
                                     "--views", str(tmp_path / "views.png")])
    assert build.main() == 0
    with Image.open(output) as image:
        pixels = np.asarray(image.convert("RGBA"))
    assert len(np.unique(pixels[pixels[..., 3] > 0, :3], axis=0)) <= 8
