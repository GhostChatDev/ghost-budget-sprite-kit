"""Tests for blink.blink_report."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from blink import blink_report  # noqa: E402


def test_solid_2x2x2_block_has_no_thin_groups():
    occ = np.ones((2, 2, 2), dtype=bool)
    report = blink_report(occ, scale=1, turns=64)
    assert report == {"groups": 0, "vanishing": 0, "worst_turns": 0, "turns": 64, "scale": 1}


def test_single_thin_voxel_reports_one_group_and_scale_helps():
    occ = np.zeros((3, 5, 5), dtype=bool)
    occ[1, 2, 2] = True
    r1 = blink_report(occ, scale=1, turns=64)
    r3 = blink_report(occ, scale=3, turns=64)
    assert r1["groups"] == 1
    assert r1["turns"] == 64
    assert r1["scale"] == 1
    assert r3["vanishing"] == 0
    assert r3["worst_turns"] == 0
    assert r3["vanishing"] <= r1["vanishing"]


def test_adjacent_thin_voxels_join_into_one_group():
    occ = np.zeros((4, 5, 5), dtype=bool)
    occ[1:3, 2, 2] = True
    report = blink_report(occ, scale=2, turns=16)
    assert report["groups"] == 1
