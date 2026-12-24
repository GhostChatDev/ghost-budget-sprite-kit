"""Behavior checks for the independent hero estimate and sheet comparison."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from carve import carve_three_views, hull_extras, missing_voxels  # noqa: E402
from hero_model import estimated_hero  # noqa: E402
from view_sheet import load_views, shrink_views  # noqa: E402

SHEET = ROOT / "art" / "hero_views.png"


def run_build(tmp_path: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(ROOT / "build.py"), "--out", str(tmp_path / "strip.png"), *args],
        cwd=ROOT, capture_output=True, text=True, check=False,
    )


def test_estimate_comparison_measures_the_sheet_and_detects_a_removed_voxel(tmp_path):
    model = estimated_hero()
    assert model.size == (32, 21, 64)
    assert model.solid.any()
    views = shrink_views(load_views(SHEET), 64)
    carved = carve_three_views(views)
    overlap = np.argwhere(model.solid & carved)
    assert len(overlap) > 0
    removed = carved.copy()
    removed[tuple(overlap[0])] = False
    assert missing_voxels(model, removed) == missing_voxels(model, carved) + 1

    result = run_build(tmp_path, "--sheet", str(SHEET), "--compare-hero-estimate")
    assert result.returncode == 0, result.stdout + result.stderr
    meta = json.loads((tmp_path / "strip.json").read_text())
    assert (tmp_path / "strip.png").is_file()
    assert (meta["count"], meta["slice_w"], meta["slice_h"]) == (64, 32, 21)
    assert meta["checks"]["missing_voxels"] is None
    comparison = meta["hero_estimate_comparison"]
    assert comparison["kind"] == "hand-shaped estimate, not ground truth"
    assert comparison["model_voxels"] == int(model.solid.sum())
    assert comparison["model_voxels_outside_carve"] == missing_voxels(model, carved)
    assert comparison["carved_voxels_outside_model"] == hull_extras(model, carved)
    assert "estimate, not ground truth" in result.stdout


def test_estimate_overlap_regression(tmp_path):
    # Baseline for this sheet and rough estimate, not the unknown original model.
    model = estimated_hero()
    carved = carve_three_views(shrink_views(load_views(SHEET, side_faces="left"), 64))
    assert int(model.solid.sum()) == 7515
    assert missing_voxels(model, carved) == 1150
    assert hull_extras(model, carved) == 11196
    result = run_build(tmp_path, "--sheet", str(SHEET), "--side-faces", "left", "--compare-hero-estimate")
    assert result.returncode == 0, result.stdout + result.stderr
    meta = json.loads((tmp_path / "strip.json").read_text())
    assert meta["source"]["side_faces"] == "left"
    comparison = meta["hero_estimate_comparison"]
    assert comparison["model_voxels"] == 7515
    assert comparison["model_voxels_outside_carve"] == 1150
    assert comparison["carved_voxels_outside_model"] == 11196


def test_normal_sheet_build_does_not_claim_to_have_a_source_model(tmp_path):
    result = run_build(tmp_path, "--sheet", str(SHEET))
    assert result.returncode == 0, result.stdout + result.stderr
    meta = json.loads((tmp_path / "strip.json").read_text())
    assert meta["checks"]["missing_voxels"] is None
    assert "hero_estimate_comparison" not in meta


def test_estimate_comparison_rejects_different_dimensions_before_writing(tmp_path):
    result = run_build(tmp_path, "--sheet", str(SHEET), "--height", "32", "--compare-hero-estimate")
    assert result.returncode != 0
    assert "hero estimate is" in result.stdout
    assert not (tmp_path / "strip.png").exists()
    assert not (tmp_path / "strip.json").exists()


def test_estimate_comparison_requires_a_sheet(tmp_path):
    result = run_build(tmp_path, "--compare-hero-estimate")
    assert result.returncode != 0
    assert "requires --sheet" in result.stderr
    assert not (tmp_path / "strip.png").exists()


def test_sheet_build_reports_that_missing_count_is_unknown(tmp_path):
    result = run_build(tmp_path, "--sheet", str(SHEET))
    assert result.returncode == 0, result.stdout + result.stderr
    assert "missing unknown (no source model)" in result.stdout
    meta = json.loads((tmp_path / "strip.json").read_text())
    assert meta["checks"]["missing_voxels"] is None
