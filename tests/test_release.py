#!/usr/bin/env python3
"""Tests for tools/release.py and start.py."""

from __future__ import annotations

import hashlib
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import release  # noqa: E402


def test_release_is_reproducible_and_has_expected_entries(tmp_path: Path):
    out1 = tmp_path / "run1"
    out2 = tmp_path / "run2"
    zip1, sums1, h1 = release.build_release("1.0.0", out_dir=out1)
    zip2, sums2, h2 = release.build_release("1.0.0", out_dir=out2)

    assert h1 == h2
    assert zip1.read_bytes() == zip2.read_bytes()
    assert hashlib.sha256(zip1.read_bytes()).hexdigest() == h1
    assert sums1.read_text(encoding="utf-8").strip() == f"{h1}  ghost-sprite-kit-1.0.0.zip"
    assert sums1.read_text(encoding="utf-8") == sums2.read_text(encoding="utf-8")

    with zipfile.ZipFile(zip1) as zf:
        names = set(zf.namelist())
        for expected in (
            "LICENSE",
            "ORIGIN.md",
            "addons/ghost_sprite_stack/sprite_stack.gd",
            "addons/ghost_sprite_stack/demo.tscn",
            "addons/ghost_sprite_stack/courier_bot_strip.png",
            "addons/ghost_sprite_stack/courier_bot_strip.json",
            "addons/ghost_sprite_stack/README.md",
            "web/stack.js",
            "web/viewer.js",
            "web/index.html",
            "web/art/courier_bot_strip.png",
            "web/art/courier_bot_strip.json",
            "python/build.py",
            "python/carve.py",
            "python/vox.py",
        ):
            assert expected in names, f"missing {expected} in release zip"
        # Unconfirmed hero images must never be in the release zip.
        assert not any("hero_" in n for n in names)
        gd = zf.read("addons/ghost_sprite_stack/sprite_stack.gd").decode("utf-8")
        assert 'res://addons/ghost_sprite_stack/courier_bot_strip.png' in gd
        assert 'res://addons/ghost_sprite_stack/courier_bot_strip.json' in gd
        # Fixed timestamps for reproducibility.
        for info in zf.infolist():
            assert info.date_time == release.FIXED_DATE


def test_release_fails_when_license_missing(tmp_path: Path):
    fake_root = tmp_path / "repo"
    fake_root.mkdir()
    shutil.copytree(ROOT / "art", fake_root / "art")
    with pytest.raises(release.ReleaseError, match="LICENSE"):
        release.build_release("1.0.0", root=fake_root, out_dir=tmp_path / "dist")


def test_release_cli_exits_1_without_license(tmp_path: Path):
    lic = tmp_path / "LICENSE_MISSING"
    with pytest.raises(release.ReleaseError, match="LICENSE"):
        release.collect_entries(license_path=lic)


def test_release_refuses_unconfirmed_sample(tmp_path: Path):
    fake_root = tmp_path / "repo"
    shutil.copytree(ROOT / "art", fake_root / "art")
    shutil.copy(ROOT / "LICENSE", fake_root / "LICENSE")
    origin = fake_root / "art" / "ORIGIN.md"
    origin.write_text(
        origin.read_text(encoding="utf-8") + "| `art/draft_strip.png` | not confirmed | not confirmed |\n",
        encoding="utf-8",
    )
    shutil.copy(ROOT / "art" / "courier_bot_strip.png", fake_root / "art" / "draft_strip.png")
    shutil.copy(ROOT / "art" / "courier_bot_strip.json", fake_root / "art" / "draft_strip.json")
    with pytest.raises(release.ReleaseError, match="unconfirmed"):
        release.build_release("1.0.0", root=fake_root, out_dir=tmp_path / "dist", sample="draft")


def test_release_refuses_invalid_version(tmp_path: Path):
    with pytest.raises(release.ReleaseError, match="Invalid version"):
        release.build_release("not-a-version", out_dir=tmp_path)


def test_release_cli_matches_twice(tmp_path: Path):
    d1 = tmp_path / "a"
    d2 = tmp_path / "b"
    r1 = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "release.py"), "--version", "1.0.0", "--out-dir", str(d1)],
        capture_output=True,
        text=True,
        check=False,
    )
    r2 = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "release.py"), "--version", "1.0.0", "--out-dir", str(d2)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert r1.returncode == 0, r1.stderr
    assert r2.returncode == 0, r2.stderr
    assert (d1 / "SHA256SUMS").read_text(encoding="utf-8") == (d2 / "SHA256SUMS").read_text(encoding="utf-8")
