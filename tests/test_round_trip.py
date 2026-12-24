import numpy as np
from PIL import Image

from build import strip_from_views, views_sheet
from carve import build, carve
from view_sheet import load_views
from voxel_rover import GLASS, HULL, Model, _box, dune_rover, project


def test_asymmetric_sheet_keeps_one_arm(tmp_path):
    rgb = np.zeros((10, 4, 6), dtype=np.int32)
    _box(rgb, 0, 2, 0, 3, 0, 9, HULL)
    _box(rgb, 3, 5, 0, 3, 6, 7, GLASS)
    model = Model(rgb)
    expected = project(model)
    path = tmp_path / "arm.png"
    Image.fromarray(views_sheet(expected)).save(path)
    actual = load_views(path)
    occupancy = carve(actual)
    assert occupancy.sum() == 144
    np.testing.assert_array_equal(occupancy, model.solid)
    for name, view in expected.items():
        np.testing.assert_array_equal(actual[name], view)


def test_rover_sheet_matches_model_strip(tmp_path):
    model = dune_rover()
    path = tmp_path / "rover.png"
    Image.fromarray(views_sheet(project(model))).save(path)
    actual, occupancy = strip_from_views(load_views(path))
    expected, expected_occupancy = build(model)
    np.testing.assert_array_equal(occupancy, expected_occupancy)
    np.testing.assert_array_equal(actual.rgba, expected.rgba)
