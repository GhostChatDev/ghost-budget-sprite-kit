"""Behaviour checks for four-view-authorized thickening and honest refusals."""

import json
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from carve import build, carve, hull_extras, missing_voxels, repair_thin_parts, thin_parts
from voxel_rover import Model, dune_rover, project


def full_views(shape):
    h, length, width = shape
    return {"top": np.ones((length, width), dtype=int),
            "side": np.ones((h, length), dtype=int),
            "front": np.ones((h, width), dtype=int),
            "back": np.ones((h, width), dtype=int)}


def support(views):
    return ((views["top"][None] != 0)
            & (views["side"][::-1, :, None] != 0)
            & (views["front"][::-1, None, :] != 0)
            & (views["back"][::-1, None, ::-1] != 0))


def test_supported_seed_thickens_without_mutating_input_and_is_idempotent():
    occ = np.zeros((3, 3, 3), dtype=bool)
    occ[1, 1, 1] = True
    views = full_views(occ.shape)
    before = occ.copy()
    repaired, refused = repair_thin_parts(occ, views)
    assert thin_parts(occ) == 1
    assert thin_parts(repaired) == refused == 0
    assert repaired.sum() > occ.sum()
    assert np.array_equal(occ, before)
    assert np.all(repaired[occ])
    assert np.all(support(views)[repaired & ~occ])
    again, refused_again = repair_thin_parts(repaired, views)
    assert np.array_equal(repaired, again)
    assert refused_again == 0


@pytest.mark.parametrize("name", ["top", "side", "front", "back"])
def test_each_view_alone_can_veto_every_addition(name):
    occ = np.zeros((3, 3, 3), dtype=bool)
    occ[1, 1, 1] = True
    views = full_views(occ.shape)
    views[name][:] = 0
    repaired, refused = repair_thin_parts(occ, views)
    assert np.array_equal(repaired, occ)
    assert refused == 1


def test_back_is_mirrored_and_existing_one_sided_outline_is_not_removed():
    occ = np.zeros((2, 2, 4), dtype=bool)
    occ[:, :, 0] = True
    views = full_views(occ.shape)
    views["back"][:] = 0
    views["back"][:, 2] = 1  # drawn x=2 supports world x=1, not x=2
    repaired, refused = repair_thin_parts(occ, views)
    assert repaired[:, :, :2].all()
    assert not repaired[:, :, 2:].any()
    assert refused == 0


def test_boundaries_do_not_wrap_and_empty_occupancy_is_safe():
    occ = np.zeros((1, 1, 3), dtype=bool)
    occ[0, 0, 0] = True
    views = full_views(occ.shape)
    views["top"][0, 1] = 0
    repaired, refused = repair_thin_parts(occ, views)
    assert np.array_equal(repaired, occ)
    assert refused == 1
    empty = np.zeros((0, 0, 0), dtype=bool)
    repaired, refused = repair_thin_parts(empty, full_views(empty.shape))
    assert repaired.shape == empty.shape
    assert refused == 0


def test_missing_view_and_wrong_dimensions_are_refused():
    occ = np.ones((2, 2, 2), dtype=bool)
    views = full_views(occ.shape)
    del views["top"]
    with pytest.raises(ValueError, match="all four views"):
        repair_thin_parts(occ, views)
    views = full_views(occ.shape)
    views["front"] = np.ones((3, 2))
    with pytest.raises(ValueError, match="dimensions"):
        repair_thin_parts(occ, views)


def test_rover_preserves_views_and_reports_zero_unrepairable_voxels():
    model = dune_rover()
    views = project(model)
    originals = {name: view.copy() for name, view in views.items()}
    occ = carve(views)
    repaired, refused = repair_thin_parts(occ, views)
    assert thin_parts(occ) == thin_parts(repaired) == refused == 0
    assert not (support(views) & ~occ).any()
    assert np.array_equal(repaired, occ)
    assert hull_extras(model, repaired) == 39
    assert missing_voxels(model, repaired) == 0
    assert np.array_equal(build(model)[1], repaired)
    assert all(np.array_equal(views[name], originals[name]) for name in views)


def test_old_rover_without_bumper_still_refuses_six_thin_voxels():
    rgb = dune_rover().rgb.copy()
    # Remove the rear bumper row (y=1, z=6..7) that touches the hull.
    rgb[6:8, 1, 2:9] = 0
    model = Model(rgb)
    views = project(model)
    occ = carve(views)
    repaired, refused = repair_thin_parts(occ, views)
    assert thin_parts(occ) == thin_parts(repaired) == refused == 6
    assert np.array_equal(repaired, occ)


def test_projected_back_aligns_with_front_after_mirroring():
    mask = np.zeros((2, 2, 4), dtype=int)
    mask[:, :, :2] = 0x808080
    views = project(Model(mask))
    assert np.array_equal(views["front"], views["back"][:, ::-1])
    assert np.array_equal(carve(views), mask != 0)


def test_build_reports_refusals_in_console_and_metadata(tmp_path, monkeypatch, capsys):
    import build as cli

    out = tmp_path / "rover.png"
    monkeypatch.setattr(sys, "argv", ["build.py", "--out", str(out),
                                      "--views", str(tmp_path / "views.png")])
    assert cli.main() == 0
    checks = json.loads(out.with_suffix(".json").read_text())["checks"]
    assert checks["repair_refused"] == checks["thin_parts"] == 0
    assert checks["hull_extras"] == 39
    assert "repair    refused 0 thin voxels" in capsys.readouterr().out
