# Ghost Budget Sprite Kit

Turn four flat views of a small voxel model into a sprite stack: a strip of thin slices that a
game spins so a 2D drawing reads as a 3D solid.

Built from scratch. Ideas were learned from published sprite-stacking technique; the model, the
carver, the strip format and the renderer here are our own code, and this repository has no
upstream — nothing was forked.

## Why it exists

A sprite stack is the cheapest way to get a solid object into a 2D game. No 3D engine, no
shadow map, no LOD. Fourteen slices of 11x14 pixels is enough for a roof, a hull and four wheels,
and the whole viewer is one draw loop that runs on anything from a phone to a Steam Deck.

## The idea in five lines

1. Build (or draw) the object from four directions: top, side, front, back.
2. Carve: a voxel survives only where all four views say something is there. What is left is the
   visual hull.
3. Paint each surviving voxel from the view that sees it, then shade it by height.
4. Pack the slices into one horizontal strip, ground slice first, and write the numbers beside it
   in a JSON sidecar.
5. The viewer draws one quad per slice: same rotation for all, squashed for camera pitch, lifted
   one pixel per slice.

## What is in the box

| File | What it does |
|---|---|
| `voxel_rover.py` | Our demo model: a dune rover as voxels, plus its four orthographic views |
| `carve.py` | Visual-hull carve, paint, pack the strip, and the checks that score it |
| `view_sheet.py` | Cuts one four-view sheet picture into the four views (B1) |
| `check_views.py` | Checks the four views agree before carving, one sentence per problem (B2) |
| `palette.py` | `one_palette(views, n)`: all four views share at most n colours, before carving (B3) |
| `build.py` | Writes the strip PNG + `.json` for the rover, samples (`--sample all`), `.vox` (`--vox`, `--vox-out`), GameMaker (`--gamemaker`), or a sheet (`--sheet`); prints the measurements; runs the thin-part repair (B4) |
| `start.py` | One-command launcher: creates `.venv`, installs `requirements.txt`, builds samples + site, serves locally and opens the browser (`--check` exits after verifying HTTP 200) |
| `tools/release.py` | Builds a reproducible `dist/ghost-sprite-kit-<version>.zip` + `SHA256SUMS`, refusing missing `LICENSE` or unconfirmed art from `art/ORIGIN.md` |
| `server.py` | A small upload server: a four-view sheet in, a zip with the strip and its JSON out. Refuses files over 2 MB and pictures over 4 million pixels (B7) |
| `tests/` | pytest checks (carve, view sheets, view checks, repair, sheet build, samples, release, server, pixel limit) plus the Godot smoke scene and Node golden tests |
| `sprite_stack.gd` | The Godot 4 viewer: pure `draw_plan()` maths plus `_draw()`, and the idle shift |
| `main.gd`, `main.tscn` | A scene with a floor grid and a read-out of the strip's numbers |
| `character.gd`, `game.gd`, `game.tscn` | A walk-and-turn character made of one stack, in a small game scene (B5) |
| `test_sprite_stack.gd`, `test_game.gd` | Headless tests: slice maths and strip contract; the game scene, idle order and touch drags |
| `export_presets.cfg`, `web/shell.html` | Export presets for Linux, Windows, macOS, Android, iOS and Web (B6) |
| `art/` | The saved strips, their JSON and the view sheets (rover and generated samples) |
| `BUILD-PLAN.md` | The first plan, steps A0 to B7: what is built, with its proof |
| `completebuildplan.md` | What comes next: 12 steps, each with a check and a text to give to a coding agent |
| `REPO-DESCRIPTION.md` | The About text and topics for this repository |

## Requirements

- Python 3.12 or newer. Godot 4.4.1 or newer. CI runs 4.4.1 and 4.7.2. Exports are built with 4.7.2.
- Python packages: pinned in `requirements.txt` (`numpy`, `pillow`) and `requirements-dev.txt` (`pytest`)

## Run it

```bash
python3 start.py                                          # one-command setup, build, serve & open browser
python3 start.py --check                                  # headless check: build, serve, fetch /, exit 0
python3 tools/release.py --version 1.0.0                  # reproducible release zip + SHA256SUMS
python3 -m pip install -r requirements-dev.txt            # dev setup (numpy, pillow, pytest)
python3 build.py --scale 3                                # model -> art/
python3 build.py --sheet art/courier_bot_f1_views.png       # sample sheet -> art/courier_bot_f1_strip.*
python3 -m pytest tests -q                                # full Python test suite
godot --headless --path . --script res://test_sprite_stack.gd   # SMOKE: PASS
godot --headless --path . --script res://test_game.gd           # GAME: PASS
godot --path .                                            # open the viewer
godot --path . res://game.tscn                            # open the walk-and-turn scene
python3 server.py                                         # upload page at http://127.0.0.1:8000
```

Controls in the viewer: **drag, left/right arrows or the gamepad stick** turn the stack;
**space** starts and stops the auto-spin. Keyboard, controller and touch all work from the
first build. A finger drag turns the stack once (Godot also sends a mouse copy of a touch
drag; the viewer ignores that copy).

In the game scene the character stands idle when nothing is pressed: for each of 3 idle frames
the body is squeezed by one more slice, then it comes back. The feet slice stays at the bottom,
the top slice stays on top, and the order never wraps, so the feet never show above the head.

## Last build's numbers

Run on Python 3.12 with numpy and pillow, Godot `v4.7.2.stable.official`:

```
model     11x14x16, 818 solid voxels
carved    857 voxels, missing 0, invented 39
strip     16 slices of 11x14 = 176x14
checks    thin 0, key pixels 0, hollow 0, side pixels lost 0 of 137 (all want to be small / zero)
repair    refused 0 thin voxels: no neighbour supported by all four views for at least one thin axis
outside   492 of 526 outside voxels match model colour
blink     0 of 0 thin parts disappear at 1x
result    PASS
```

- `missing 0` — the four views dropped nothing the model had. This must never change. Anything
  else is a real bug in the carve.
- `invented 39` — the hull filled in voxels the model never had. This is honest, not a bug: four
  look directions cannot tell some shapes apart.
- `thin 0` — voxels only one step wide in some direction. They blink as the stack turns.
- `key pixels 0` — nothing of the flat cut-out colour leaked into the strip.

## The strip contract

The JSON beside the PNG is the contract, never a guess:

```json
{ "name": "rover", "count": 16, "slice_w": 11, "slice_h": 14,
  "strip_w": 176, "strip_h": 14, "squash": 0.75, "spacing": 1.0 }
```

The strip is one row of slices, ground slice at the left edge, roof slice at the right. The
viewer reads the count and the sizes and refuses a strip whose width is not a whole number of
slices, so a re-export fails loudly instead of slicing mid-frame.

## Rules we keep

1. One palette, one flat key colour, and zero key-coloured pixels left in the strip.
2. Rotation about the slice centre, never a corner, or the stack wobbles as it turns.
3. No per-slice special-casing, so any strip that follows the contract draws.
4. Physics and timing in fixed steps, never tied to the frame rate.
5. Our own art, names and code only: inspired by a technique, never a copy of a game.

## Making your own sprite instead of the rover

Make a blank four-view sheet and a labelled guide overlay first:

```bash
python3 sheet_template.py --width 16 --length 20 --height 24 --scale 8 --out my_sheet.png
```

Draw the object inside the four boxes in this order on a flat key colour (magenta `#ff00ff` works):
**top, side, front, back**. Keep the guide layer (`my_sheet_guide.png`) hidden when you export.

Build the strip with the matching `--height` (without it, the default is `64`):

```bash
python3 build.py --sheet my_sheet.png --height 24
```

What a top view does: it gives one outline for all heights, which cuts the corners nicely. Without
it, the carver uses side, front and back only, so every slice has a box shape. If your top view is
off by a tiny amount (no more than 2 px or 3%), `load_views()` fits it by nearest pixels and prints
a note (also saved under `source.notes` in the JSON). Bigger mismatches are refused.

You can also cut a sheet directly in Python with `view_sheet.load_views()`, or build a multi-frame
strip by repeating `--sheet` and adding `--clip name=0-3 --fps 8`.

## Use it in your engine

- **Godot** — Load `art/<name>_strip.png` and its `.json` with `sprite_stack.gd`. Run `godot --path .` for the viewer or `godot --path . res://game.tscn` for the walk-and-turn scene.
- **Canvas** — Include `site/stack.js` and draw each slice onto a 2D canvas using the strip PNG and JSON metadata. See `site/index.html` for a minimal viewer.
- **Phaser** — Load the strip as a spritesheet or texture atlas and pass frames to `site/stack.js` (or copy the draw loop). See `site/phaser.html`.
- **GameMaker** — Run `python3 build.py --gamemaker` (optionally with `--sheet` or `--vox`) to also write `<name>_strip<count>.png` for each frame. If GameMaker does not split it by itself, use the strip import in its Image Editor and type the slice count and the slice size.
- **three.js** — Export a MagicaVoxel file with `python3 build.py --vox-out model.vox` (or build straight from one with `--vox model.vox`, no carving so missing and invented are both `0`) and load it with `VOXLoader` from `three/addons/loaders/VOXLoader.js`.

## Licence

MIT License — see `LICENSE`. Every image's origin and confirmation status is tracked in
`art/ORIGIN.md`.

### Release and packaging

`tools/release.py --version X.Y.Z` builds a reproducible zip (`dist/ghost-sprite-kit-X.Y.Z.zip`)
with fixed timestamps, sorted entries, and `dist/SHA256SUMS`. It packs:
- `addons/ghost_sprite_stack/` — Godot 4 addon with the confirmed `courier_bot` sample
- `web/` — minimal standalone Canvas viewer (`stack.js`, `viewer.js`, `index.html`)
- `python/` — core pipeline scripts and `requirements.txt`
- `LICENSE` and `ORIGIN.md`

It refuses to run if `LICENSE` is missing or if a sample is marked unconfirmed in `art/ORIGIN.md`.
Run it twice and compare `SHA256SUMS` to verify reproducibility before publishing a draft release.

---
<img src="https://ghostchat.tech/icons/ghost-code-dev.png" width="20" height="20" alt="" align="top"> Built by [Ghost Code Dev](https://ghostchat.tech)
