"""Assemble the public static viewer folder at dist/site/.

Copies site/ and every confirmed strip PNG + JSON listed in art/ORIGIN.md.
Never copies any image marked as not confirmed in art/ORIGIN.md.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "site"
ART_DIR = ROOT / "art"
ORIGIN_PATH = ART_DIR / "ORIGIN.md"
DIST_DIR = ROOT / "dist"
OUT_DIR = DIST_DIR / "site"


def parse_confirmed_strips(origin_path: Path = ORIGIN_PATH) -> list[str]:
    """Return relative paths (e.g. 'art/courier_bot_strip.png') confirmed in ORIGIN.md."""
    text = origin_path.read_text(encoding="utf-8")
    confirmed: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line.startswith("|"):
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) < 2:
            continue
        file_cell = cells[0].strip("` ")
        origin_cell = cells[1].lower()
        licence_cell = cells[2].lower() if len(cells) > 2 else ""
        if not file_cell.startswith("art/") or not file_cell.endswith("_strip.png"):
            continue
        combined = f"{origin_cell} {licence_cell}"
        if "not confirmed" in combined or "unconfirmed" in combined or "do not publish" in combined:
            continue
        confirmed.append(file_cell)
    return sorted(dict.fromkeys(confirmed))


def build_site(out_dir: Path = OUT_DIR) -> list[str]:
    """Copy site/ and confirmed strips into out_dir, plus dist/.gdignore."""
    if not SITE_DIR.is_dir():
        raise FileNotFoundError(f"Missing site directory: {SITE_DIR}")
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    (out_dir.parent / ".gdignore").write_text("", encoding="utf-8")

    for src in sorted(SITE_DIR.iterdir()):
        if src.is_file():
            shutil.copy2(src, out_dir / src.name)

    py_out = out_dir / "py"
    py_out.mkdir(parents=True, exist_ok=True)
    for py_name in (
        "blink.py",
        "carve.py",
        "check_views.py",
        "faces.py",
        "kit_api.py",
        "palette.py",
        "view_sheet.py",
        "voxel_rover.py",
    ):
        src_py = ROOT / py_name
        if not src_py.is_file():
            raise FileNotFoundError(f"Missing Python kit file: {src_py}")
        shutil.copy2(src_py, py_out / py_name)

    art_out = out_dir / "art"
    art_out.mkdir(parents=True, exist_ok=True)
    copied: list[str] = []
    for rel_png in parse_confirmed_strips():
        src_png = ROOT / rel_png
        src_json = src_png.with_suffix(".json")
        if not src_png.is_file():
            raise FileNotFoundError(f"Confirmed strip missing: {src_png}")
        shutil.copy2(src_png, art_out / src_png.name)
        copied.append(src_png.name)
        if src_json.is_file():
            shutil.copy2(src_json, art_out / src_json.name)
            copied.append(src_json.name)
    return copied


def main() -> int:
    copied = build_site()
    print(f"Built {OUT_DIR} with {len(copied)} art file(s): {', '.join(copied)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
