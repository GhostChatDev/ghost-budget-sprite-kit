#!/usr/bin/env python3
"""Build a reproducible release zip and SHA256SUMS for Ghost Budget Sprite Kit.

Usage:
    python3 tools/release.py --version 1.0.0

Produces:
    dist/ghost-sprite-kit-<version>.zip
    dist/SHA256SUMS
"""

from __future__ import annotations

import argparse
import hashlib
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
LICENSE_PATH = ROOT / "LICENSE"
ORIGIN_PATH = ROOT / "art" / "ORIGIN.md"

FIXED_DATE = (2026, 1, 1, 0, 0, 0)
SAMPLE_NAME = "courier_bot"
VERSION_RE = re.compile(r"^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$")

PYTHON_FILES = (
    "blink.py",
    "build.py",
    "carve.py",
    "check_views.py",
    "faces.py",
    "kit_api.py",
    "palette.py",
    "samples.py",
    "sheet_template.py",
    "view_sheet.py",
    "vox.py",
    "voxel_rover.py",
    "requirements.txt",
)

ADDON_README = """# Ghost Sprite Stack (Godot 4 addon)

Drop `addons/ghost_sprite_stack/` into your Godot 4 project and open `demo.tscn`
to see the sample `courier_bot` sprite stack spinning.

To use your own strip, set `strip_path` and `meta_path` on the `Stack` node.
"""


class ReleaseError(Exception):
    """Raised when a release guard check fails."""


def parse_unconfirmed_images(origin_path: Path = ORIGIN_PATH) -> set[str]:
    """Return paths marked as not confirmed in art/ORIGIN.md."""
    if not origin_path.is_file():
        raise ReleaseError(f"Missing {origin_path}")
    unconfirmed: set[str] = set()
    for raw_line in origin_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line.startswith("|"):
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) < 2:
            continue
        file_cell = cells[0].strip("` ")
        status_text = " ".join(cells[1:]).lower()
        if "not confirmed" in status_text or "unconfirmed" in status_text or "do not publish" in status_text:
            unconfirmed.add(file_cell)
    return unconfirmed


def _check_origin(rel_path: str, unconfirmed: set[str]) -> None:
    if rel_path in unconfirmed:
        raise ReleaseError(f"Refusing to pack unconfirmed image: {rel_path}")


def _make_demo_tscn(sample: str) -> str:
    return (
        "[gd_scene load_steps=2 format=3]\n\n"
        '[ext_resource type="Script" path="res://addons/ghost_sprite_stack/sprite_stack.gd" id="1"]\n\n'
        '[node name="Demo" type="Node2D"]\n\n'
        '[node name="Stack" type="Node2D" parent="."]\n'
        "position = Vector2(320, 240)\n"
        'script = ExtResource("1")\n'
        f'strip_path = "res://addons/ghost_sprite_stack/{sample}_strip.png"\n'
        f'meta_path = "res://addons/ghost_sprite_stack/{sample}_strip.json"\n'
        "pixel_scale = 6\n"
    )


def _patch_addon_script(src_text: str, sample: str) -> str:
    old_strip = '@export var strip_path: String = "res://art/rover_strip.png"'
    old_meta = '@export var meta_path: String = "res://art/rover_strip.json"'
    new_strip = f'@export var strip_path: String = "res://addons/ghost_sprite_stack/{sample}_strip.png"'
    new_meta = f'@export var meta_path: String = "res://addons/ghost_sprite_stack/{sample}_strip.json"'
    if old_strip not in src_text or old_meta not in src_text:
        raise ReleaseError("Could not find default strip_path/meta_path in sprite_stack.gd")
    return src_text.replace(old_strip, new_strip, 1).replace(old_meta, new_meta, 1)


def _add_bytes(zf: zipfile.ZipFile, arcname: str, data: bytes) -> None:
    info = zipfile.ZipInfo(filename=arcname, date_time=FIXED_DATE)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.create_system = 3  # Unix
    info.external_attr = 0o644 << 16
    zf.writestr(info, data)


def collect_entries(
    root: Path = ROOT,
    *,
    sample: str = SAMPLE_NAME,
    license_path: Path | None = None,
    origin_path: Path | None = None,
) -> list[tuple[str, bytes]]:
    lic = license_path if license_path is not None else root / "LICENSE"
    orig = origin_path if origin_path is not None else root / "art" / "ORIGIN.md"

    if not lic.is_file():
        raise ReleaseError(f"Missing LICENSE at {lic}. Add a LICENSE before building a release.")
    unconfirmed = parse_unconfirmed_images(orig)

    strip_rel = f"art/{sample}_strip.png"
    meta_rel = f"art/{sample}_strip.json"
    _check_origin(strip_rel, unconfirmed)

    entries: list[tuple[str, bytes]] = []
    entries.append(("LICENSE", lic.read_bytes()))
    entries.append(("ORIGIN.md", orig.read_bytes()))

    # Godot addon
    addon_dir = "addons/ghost_sprite_stack"
    gd_src = (root / "sprite_stack.gd").read_text(encoding="utf-8")
    entries.append((f"{addon_dir}/sprite_stack.gd", _patch_addon_script(gd_src, sample).encode("utf-8")))
    entries.append((f"{addon_dir}/demo.tscn", _make_demo_tscn(sample).encode("utf-8")))
    entries.append((f"{addon_dir}/{sample}_strip.png", (root / strip_rel).read_bytes()))
    entries.append((f"{addon_dir}/{sample}_strip.json", (root / meta_rel).read_bytes()))
    entries.append((f"{addon_dir}/README.md", ADDON_README.encode("utf-8")))

    # Web viewer (minimal standalone sample)
    entries.append(("web/stack.js", (root / "site" / "stack.js").read_bytes()))
    entries.append(("web/viewer.js", (root / "site" / "viewer.js").read_bytes()))
    entries.append(("web/index.html", (root / "site" / "index.html").read_bytes()))
    entries.append((f"web/art/{sample}_strip.png", (root / strip_rel).read_bytes()))
    entries.append((f"web/art/{sample}_strip.json", (root / meta_rel).read_bytes()))

    # Python kit
    for name in PYTHON_FILES:
        src = root / name
        if not src.is_file():
            raise ReleaseError(f"Missing Python kit file: {src}")
        entries.append((f"python/{name}", src.read_bytes()))

    entries.sort(key=lambda item: item[0])
    return entries


def build_release(
    version: str,
    *,
    root: Path = ROOT,
    out_dir: Path = DIST_DIR,
    sample: str = SAMPLE_NAME,
    license_path: Path | None = None,
    origin_path: Path | None = None,
) -> tuple[Path, Path, str]:
    if not VERSION_RE.match(version):
        raise ReleaseError(f"Invalid version '{version}' (expected semver like 1.0.0).")

    entries = collect_entries(root, sample=sample, license_path=license_path, origin_path=origin_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    zip_path = out_dir / f"ghost-sprite-kit-{version}.zip"
    sums_path = out_dir / "SHA256SUMS"

    with zipfile.ZipFile(zip_path, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, data in entries:
            _add_bytes(zf, arcname, data)

    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    sums_path.write_text(f"{digest}  {zip_path.name}\n", encoding="utf-8")
    return zip_path, sums_path, digest


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build a reproducible Ghost Budget Sprite Kit release zip.")
    ap.add_argument("--version", required=True, help="Release version (e.g. 1.0.0)")
    ap.add_argument("--out-dir", type=Path, default=DIST_DIR, help="Output directory (default: dist)")
    ap.add_argument("--sample", default=SAMPLE_NAME, help=f"Confirmed sample name (default: {SAMPLE_NAME})")
    args = ap.parse_args(argv)

    try:
        zip_path, sums_path, digest = build_release(args.version, out_dir=args.out_dir, sample=args.sample)
    except ReleaseError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(f"Built {zip_path} ({zip_path.stat().st_size} bytes)")
    print(f"SHA256: {digest}")
    print(f"Wrote {sums_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
