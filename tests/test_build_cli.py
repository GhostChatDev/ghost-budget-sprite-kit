#!/usr/bin/env python3
"""Tests for build.py CLI argument validation."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_out_without_png_extension_fails_cleanly(tmp_path: Path) -> None:
    target = tmp_path / "rover_check"
    proc = subprocess.run(
        [sys.executable, str(ROOT / "build.py"), "--out", str(target)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 1
    assert "problem   --out must end in .png" in proc.stdout
    assert "Traceback" not in proc.stderr
    assert not target.exists()


def test_out_with_non_png_extension_fails_cleanly(tmp_path: Path) -> None:
    target = tmp_path / "rover_check.jpg"
    proc = subprocess.run(
        [sys.executable, str(ROOT / "build.py"), "--out", str(target)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 1
    assert "problem   --out must end in .png" in proc.stdout
    assert "Traceback" not in proc.stderr
    assert not target.exists()
