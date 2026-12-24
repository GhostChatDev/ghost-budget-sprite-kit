#!/usr/bin/env python3
"""Tests for check_views. Each one builds views or a sheet, runs the real checker
(through the real sheet loader where a sheet is meant) and reads the sentences back.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from check_views import check_views  # noqa: E402
from test_view_sheet import sheet_from  # noqa: E402
from view_sheet import load_views, shrink_views, views_from_sheet  # noqa: E402
from voxel_rover import dune_rover, project  # noqa: E402


def taller(view: np.ndarray, rows: int) -> np.ndarray:
    """The same figure drawn `rows` px taller: the roof outline raised in body colour, ground unchanged."""
    cap = np.where(view[:1] != 0, 0xC9A06A, 0).astype(view.dtype)
    return np.vstack([np.repeat(cap, rows, axis=0), view])


def test_the_rovers_own_views_agree():
    assert check_views(project(dune_rover())) == []


def test_a_side_view_3_px_too_tall_is_refused_naming_the_side_view():
    views = project(dune_rover())
    views["side"] = taller(views["side"], 3)
    # through a real sheet: the loader lines the ground up, so only the height is wrong
    problems = check_views(views_from_sheet(sheet_from(views)))
    assert problems[0].startswith("the side view is 3 px too tall")
    assert all("side" in p for p in problems)  # only the side view is blamed, never front or back


def test_a_side_view_1_px_off_is_allowed():
    views = project(dune_rover())
    views["side"] = taller(views["side"], 1)
    assert check_views(views_from_sheet(sheet_from(views))) == []


def test_a_short_front_view_is_named():
    views = project(dune_rover())
    views["front"] = views["front"][3:]
    problems = check_views(views_from_sheet(sheet_from(views)))
    assert any(p.startswith("the front view is 3 px too short") for p in problems)


def test_a_view_standing_lower_than_the_others_is_named():
    views = project(dune_rover())
    side = views["side"]
    views["side"] = np.vstack([side[:-3], np.zeros((3, side.shape[1]), dtype=side.dtype)])  # ground 3 px up
    problems = check_views(views)
    assert any("the side view stands 3 px higher" in p for p in problems)


def test_a_top_view_that_faces_the_other_way_is_named():
    views = project(dune_rover())
    views["top"] = views["top"][::-1]
    problems = check_views(views)
    assert len(problems) == 1 and problems[0].startswith("the top view faces the other way")


def test_a_wrong_facing_is_found_even_with_blank_padding_around_the_view():
    views = project(dune_rover())
    pad = np.zeros((1, views["top"].shape[1]), dtype=views["top"].dtype)
    views["top"] = np.vstack([views["top"][::-1], pad])  # reversed, plus one empty row
    problems = check_views(views)
    assert any(p.startswith("the top view faces the other way") for p in problems)

    views = project(dune_rover())
    front = views["front"].copy()
    front[:, :4] = 0
    views["front"] = front
    views["back"] = np.pad(front, ((0, 0), (1, 0)))  # wrong: not mirrored
    assert any(p.startswith("the back view faces the wrong way") for p in check_views(views))


def test_a_top_view_at_the_wrong_scale_is_named():
    views = project(dune_rover())
    views["top"] = np.repeat(views["top"], 2, axis=0)
    problems = check_views(views)
    assert any(p.startswith("the top view is 28 px long but the side view is 14 px long") for p in problems)


def test_a_back_view_mirrored_the_wrong_way_is_named():
    # a figure that is not left-right symmetric, so the mirror is visible
    views = project(dune_rover())
    front = views["front"].copy()
    front[:, :4] = 0
    views["front"] = front
    views["back"] = front.copy()  # wrong: not mirrored
    assert not any(p.startswith("the back view faces the wrong way")
                   for p in check_views({**views, "back": front[:, ::-1]}))
    problems = check_views(views)
    assert any(p.startswith("the back view faces the wrong way") for p in problems)


def test_a_feature_at_a_different_height_is_named():
    views = project(dune_rover())
    lamp = 0xFFD166
    # move the whole lamp-coloured part of the back view 3 px down
    back = views["front"][:, ::-1].copy()  # same lamp visible on both ends in this fixture
    mask = back == lamp
    back[mask] = 0
    back[3:][mask[:-3]] = lamp
    problems = check_views({**views, "back": back})
    # two views disagree: the sentence names both, and by how much
    assert any("#ffd166" in p and "3 px higher in the front view than in the back view" in p for p in problems)


def test_an_empty_view_is_named():
    views = project(dune_rover())
    views["front"] = np.zeros_like(views["front"])
    assert check_views(views) == ["the front view is empty: draw the object in it"]


def test_build_refuses_a_sheet_with_a_tall_side_view(tmp_path, monkeypatch, capsys):
    import build
    from PIL import Image

    views = project(dune_rover())
    views["side"] = taller(views["side"], 3)
    sheet = tmp_path / "tall_views.png"
    Image.fromarray(sheet_from(views), mode="RGB").save(sheet)
    out = tmp_path / "tall_strip.png"
    monkeypatch.setattr(sys, "argv", ["build.py", "--sheet", str(sheet), "--out", str(out),
                                      "--json", str(out.with_suffix(".json"))])
    assert build.main() == 1
    assert "the side view is 3 px too tall" in capsys.readouterr().out
    assert not out.exists()


def test_a_back_view_drawn_twice_as_wide_is_named():
    views = project(dune_rover())
    views["back"] = np.repeat(views["back"], 2, axis=1)
    problems = check_views(views)
    assert any(p.startswith("the back view is 11 px wider than the front view") for p in problems)


def test_a_3_px_mistake_is_refused_on_a_big_sheet_before_it_is_shrunk(tmp_path, monkeypatch, capsys):
    import build
    from PIL import Image

    # the rover drawn 10x bigger, with the side view 3 px (not 30) too tall
    big = {k: np.kron(v, np.ones((10, 10), dtype=v.dtype)) for k, v in project(dune_rover()).items()}
    big["side"] = taller(big["side"], 3)
    problems = check_views(views_from_sheet(sheet_from(big)))
    assert problems and problems[0].startswith("the side view is 3 px too tall")
    # and the command refuses it before it cuts the views down to 64 px
    sheet = tmp_path / "big_views.png"
    Image.fromarray(sheet_from(big), mode="RGB").save(sheet)
    out = tmp_path / "big_strip.png"
    monkeypatch.setattr(sys, "argv", ["build.py", "--sheet", str(sheet), "--out", str(out),
                                      "--json", str(out.with_suffix(".json"))])
    assert build.main() == 1
    assert "the side view is 3 px too tall" in capsys.readouterr().out
    assert not out.exists()


def test_the_real_courier_bot_sheet_agrees_after_it_is_cut_to_sprite_size():
    views = shrink_views(load_views(Path(__file__).resolve().parent.parent / "art" / "courier_bot_f1_views.png"), 64)
    assert check_views(views) == []
