"""Assemble the public static viewer folder at dist/site/.

Copies site/ and every confirmed strip PNG + JSON listed in art/ORIGIN.md.
Never copies any image marked as not confirmed in art/ORIGIN.md.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGIN_PATH = ROOT / "art" / "ORIGIN.md"
DIST_DIR = ROOT / "dist"
OUT_DIR = DIST_DIR / "site"
# The kit files the builder page runs; site/build-worker.js lists the same ones.
GODOT_FILES = (
    "pack/project.godot.txt", "pack/demo.tscn.txt", "pack/demo.gd", "pack/README.md",
    "sprite_stack.gd", "lit_stack.gd", "lit_stack.gdshader", "sheet_sprite.gd",
)
PY_FILES = (
    "align.py",
    "blink.py",
    "carve.py",
    "check_views.py",
    "faces.py",
    "kit_api.py",
    "palette.py",
    "view_sheet.py",
    "voxel_rover.py",
)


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


def site_files(root: Path = ROOT) -> list[tuple[str, Path]]:
    """Every file of the web pages: (path on the page, source file). One list for every copy."""
    if not (root / "site").is_dir():
        raise FileNotFoundError(f"Missing site directory: {root / 'site'}")
    files = [(src.name, src) for src in sorted((root / "site").iterdir())
             if src.is_file() and not src.name.startswith(".")]

    # Sub-folders of site/ (e.g. site/vendor/, site/assets/) are published at their own paths.
    for folder in ("vendor", "assets", "things", "backgrounds", "create"):
        base = root / "site" / folder
        if base.is_dir():
            for src in sorted(base.rglob("*")):
                if src.is_file() and not any(part.startswith(".") for part in src.relative_to(base).parts):
                    files.append((f"{folder}/{src.relative_to(base).as_posix()}", src))
    # smooth/ goes along for the moves and the GLB writer the low-poly characters borrow.
    smooth = root / "site" / "smooth"
    if smooth.is_dir():
        for src in sorted(smooth.rglob("*")):
            if src.is_file() and src.suffix in (".js", ".json", ".css") and not src.name.startswith("."):
                files.append((f"smooth/{src.relative_to(smooth).as_posix()}", src))
    # painted/people/ (people painted by code) goes along for site/painted.html.
    files += [(f"painted/people/{src.name}", src) for src in sorted((root / "painted" / "people").glob("*.js"))]
    # facet/ (the low-poly characters) goes along for site/library.html.
    facet = root / "site" / "facet"
    if facet.is_dir():
        for src in sorted(facet.glob("*.js")):
            files.append((f"facet/{src.name}", src))
    # cad/ (browser 3D modules) and RECIPES.md go along for site/3d.html.
    cad_dir = root / "cad"
    if cad_dir.is_dir():
        for src in sorted(cad_dir.rglob("*")):
            if src.is_file() and src.suffix in (".mjs", ".js", ".json", ".md") and not src.name.startswith("."):
                files.append((f"cad/{src.relative_to(cad_dir).as_posix()}", src))
    # models/ (the ready heroes) goes along for site/models.html.
    for src in sorted((root / "models").rglob("*")) if (root / "models").is_dir() else []:
        if src.is_file():
            files.append((f"models/{src.relative_to(root / 'models').as_posix()}", src))
    # mech/ (machine parts) goes along for site/parts.html.
    mech_dir = root / "mech"
    if mech_dir.is_dir():
        for src in sorted(mech_dir.iterdir()):
            if src.suffix in (".mjs", ".md"):
                files.append((f"mech/{src.name}", src))
        # mech/engine/ is the exact maker, other people's work: it goes along unchanged, with its licences.
        engine = mech_dir / "engine"
        for src in sorted(engine.rglob("*")) if engine.is_dir() else []:
            if src.is_file() and not src.name.startswith("."):
                files.append((f"mech/engine/{src.relative_to(engine).as_posix()}", src))
        # mech/samples/ holds the sample part recipes shown on site/parts.html.
        samples_dir = mech_dir / "samples"
        if samples_dir.is_dir():
            for src in sorted(samples_dir.glob("*.json")):
                files.append((f"mech/samples/{src.name}", src))
    # pixel/ (2D pixel art) goes along for site/pixel.html.
    pixel_dir = root / "pixel"
    if pixel_dir.is_dir():
        for src in sorted(pixel_dir.iterdir()):
            if src.suffix in (".mjs", ".md"):
                files.append((f"pixel/{src.name}", src))
    # The sheets of our pixel characters go along for site/sprite-studio.html.
    sheets = pixel_dir / "people" / "sprites-new"
    if (sheets / "index.json").is_file():
        files += [(f"pixel/people/sprites-new/{src.name}", src) for src in sorted(sheets.iterdir()) if src.suffix in (".png", ".json")]
    # backdrop/ (the Python that draws 2D backgrounds) goes along for site/create/python-worker.js, which runs it in the browser.
    files += [(f"backdrop/{src.name}", src) for src in sorted((root / "backdrop").glob("*.py")) if src.stem != "web_page"]
    if (root / "things/sky.py").is_file():
        files.append(("things/sky.py", root / "things/sky.py"))
    # The recipes of houses, things and places go along for site/create/make-house.js.
    files += [(f"things/{src.relative_to(root / 'things').as_posix()}", src) for src in sorted((root / "things").rglob("*")) if src.name.endswith((".thing.json", ".place.json"))]
    # godot/ holds what site/studio.html puts into a pack (site/pack.js lists the same).
    for name in GODOT_FILES:
        files.append((f"godot/{name}", root / name))
    # voice/, listen/ and clean/ go along for site/voice.html, transcript.html and clean.html; node.mjs and keep.mjs are only for the AI tools.
    files += [(src.relative_to(root).as_posix(), src) for box in ("voice", "listen", "clean") for src in sorted((root / box).rglob("*.mjs")) if src.name not in ("node.mjs", "keep.mjs")]
    # audio/ (math sound machine) goes along as audio/ in the published site.
    audio_dir = root / "audio"
    if audio_dir.is_dir():
        for src in sorted(audio_dir.rglob("*")):
            if src.is_file() and src.suffix in (".html", ".mjs", ".js") and not src.name.startswith("."):
                files.append((f"audio/{src.relative_to(audio_dir).as_posix()}", src))
    if (root / "RECIPES.md").is_file():
        files.append(("RECIPES.md", root / "RECIPES.md"))
    if (root / "MCP.md").is_file():
        files.append(("MCP.md", root / "MCP.md"))
    files += [(f"py/{name}", root / name) for name in PY_FILES]
    for rel_png in parse_confirmed_strips(root / "art" / "ORIGIN.md"):
        png = root / rel_png
        files.append((f"art/{png.name}", png))
        if png.with_suffix(".json").is_file():
            files.append((f"art/{png.stem}.json", png.with_suffix(".json")))
        light = png.with_name(f"{png.stem}_light.png")
        if light.is_file():
            files.append((f"art/{light.name}", light))
    for rel in ("art/farm.json", "templates/index.json"):
        if (root / rel).is_file():
            files.append((rel, root / rel))
    for recipe in sorted((root / "templates").glob("*/recipe.json")) if (root / "templates").is_dir() else []:
        files.append((f"templates/{recipe.parent.name}/recipe.json", recipe))
    wishes = root / "templates" / "wishes"  # the free templates made from words, with their pictures
    if wishes.is_dir():
        for src in sorted(wishes.rglob("*")):
            if src.name in ("index.json", "recipe.json", "picture.png"):
                files.append((f"templates/wishes/{src.relative_to(wishes).as_posix()}", src))
    for _, src in files:
        if not src.is_file():
            raise FileNotFoundError(f"Missing file for the web pages: {src}")
    return files


def build_site(out_dir: Path = OUT_DIR) -> list[str]:
    """Copy the web pages into out_dir, plus dist/.gdignore. Returns the art file names."""
    files = site_files()
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    (out_dir.parent / ".gdignore").write_text("", encoding="utf-8")
    for rel, src in files:
        (out_dir / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, out_dir / rel)
    return [src.name for rel, src in files if rel.startswith("art/")]


def main() -> int:
    out = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else OUT_DIR
    if out != OUT_DIR and out.exists():  # building clears the folder first, so never one that is in use
        sys.exit(f"{out} is there already. Name a new folder.")
    copied = build_site(out)
    print(f"Built {out} with {len(copied)} art file(s): {', '.join(copied)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
