"""Tests for fit_top() and the MAX_RUNS dot-picture guard in view_sheet.py."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from view_sheet import fit_top, load_views, views_from_sheet
from voxel_rover import KEY, dune_rover, project

ROOT = Path(__file__).resolve().parent.parent


def _sheet_from_views(views: dict[str, np.ndarray], gap: int = 6) -> np.ndarray:
    order = ["top", "side", "front", "back"]
    h = max(views[k].shape[0] for k in order)
    w = sum(views[k].shape[1] for k in order) + gap * (len(order) - 1)
    sheet = np.full((h, w, 3), [(KEY >> 16) & 255, (KEY >> 8) & 255, KEY & 255], dtype=np.uint8)
    x = 0
    for name in order:
        v = views[name]
        vh, vw = v.shape
        mask = v != 0
        rgb = np.stack([(v >> 16) & 255, (v >> 8) & 255, v & 255], axis=-1).astype(np.uint8)
        sheet[:vh, x : x + vw][mask] = rgb[mask]
        x += vw + gap
    return sheet


def test_fit_top_exact_match_has_no_note():
    top = np.full((14, 11), 0x4488CC, dtype=np.int32)
    fitted, note = fit_top(top, length=14, width=11)
    assert np.array_equal(fitted, top)
    assert note is None


def test_fit_top_resizes_small_mismatch_with_note():
    top = np.full((15, 11), 0x4488CC, dtype=np.int32)
    fitted, note = fit_top(top, length=14, width=11)
    assert fitted.shape == (14, 11)
    assert note == "top view fitted from 11x15 to 11x14"


def test_fit_top_refuses_large_mismatch():
    top = np.full((17, 11), 0x4488CC, dtype=np.int32)
    with pytest.raises(ValueError, match="11 wide and 17 long"):
        fit_top(top, length=14, width=11)


def test_views_from_sheet_refuses_1px_off_without_fit():
    views = project(dune_rover())
    views["top"] = np.vstack([views["top"], views["top"][-1:]])
    sheet = _sheet_from_views(views)
    with pytest.raises(ValueError, match="15 long, but the side view says 14 long"):
        views_from_sheet(sheet)


def test_build_cli_fits_1px_longer_top_view_and_records_note(tmp_path, monkeypatch):
    import build

    views = project(dune_rover())
    views["top"] = np.vstack([views["top"], views["top"][-1:]])
    sheet_path = tmp_path / "rover_long_top.png"
    Image.fromarray(_sheet_from_views(views), mode="RGB").save(sheet_path)

    loaded_notes: list[str] = []
    fitted = load_views(sheet_path, notes=loaded_notes)
    assert fitted["top"].shape == (14, 11)
    assert loaded_notes == ["top view fitted from 11x15 to 11x14"]

    out_png = tmp_path / "fitted_strip.png"
    out_json = tmp_path / "fitted_strip.json"
    monkeypatch.setattr(
        sys,
        "argv",
        ["build.py", "--sheet", str(sheet_path), "--height", "16", "--out", str(out_png), "--json", str(out_json)],
    )
    assert build.main() == 0
    meta = json.loads(out_json.read_text(encoding="utf-8"))
    assert meta["source"]["notes"] == ["top view fitted from 11x15 to 11x14"]


def test_noisy_2000x2000_dot_sheet_refused_quickly():
    rgb = np.full((2000, 2000, 3), [(KEY >> 16) & 255, (KEY >> 8) & 255, KEY & 255], dtype=np.uint8)
    # 2x2 dot every 4 px -> 250,000+ row runs, well over MAX_RUNS (100,000)
    rgb[0::4, 0::4] = (20, 20, 20)
    rgb[0::4, 1::4] = (20, 20, 20)
    rgb[1::4, 0::4] = (20, 20, 20)
    rgb[1::4, 1::4] = (20, 20, 20)

    t0 = time.monotonic()
    with pytest.raises(ValueError, match="full of tiny dots"):
        views_from_sheet(rgb)
    elapsed = time.monotonic() - t0
    assert elapsed < 2.0, f"dot picture took {elapsed:.2f}s (limit 2.0s)"
