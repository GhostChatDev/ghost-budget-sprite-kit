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
| `build.py` | Writes `art/rover_strip.png` + `.json`, prints the measurements |
| `tests/test_carve.py` | 15 pytest checks on the carve and pack rules |
| `sprite_stack.gd` | The Godot 4 viewer: pure `draw_plan()` maths plus `_draw()` |
| `main.gd`, `main.tscn` | A scene with a floor grid and a read-out of the strip's numbers |
| `test_sprite_stack.gd` | Headless test of the slice maths and the strip contract |
| `BUILD-PLAN.md` | The full plan: what is built, what comes next |
| `REPO-DESCRIPTION.md` | The About text and topics for this repository |

## Requirements

- Python 3.11 or newer, with `numpy` and `pillow`
- Godot 4.4 or newer (tested on 4.7.2) for the viewer — optional: the strip is a plain PNG

## Run it

```bash
python3 -m pip install numpy pillow                       # once
python3 build.py --scale 3                                # model -> art/
python3 -m pytest tests -q                                # 15 passed
godot --headless --path . --script res://test_sprite_stack.gd   # SMOKE: PASS
godot --path .                                            # open the viewer
```

Controls in the viewer: **drag, left/right arrows or the gamepad stick** turn the stack;
**space** starts and stops the auto-spin. Keyboard, controller and touch all work from the
first build.

## Last build's numbers

Run from a clean unzip of this folder — Python 3.12 with numpy 2.5.5 and pillow 13.0.0, Godot
`v4.7.2.stable.official`:

```
model     11x14x16, 804 solid voxels
carved    843 voxels, missing 0, invented 39
strip     16 slices of 11x14 = 176x14
checks    thin 6, key pixels 0
result    PASS
```

- `missing 0` — the four views dropped nothing the model had. This must never change. Anything
  else is a real bug in the carve.
- `invented 39` — the hull filled in voxels the model never had. This is honest, not a bug: four
  look directions cannot tell some shapes apart.
- `thin 6` — voxels only one step wide in some direction. They blink as the stack turns.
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

Draw or generate four views of your object on a flat key colour (magenta `#ff00ff` works), in
this order: top, side, front, back. Write a small model or view loader that returns the same
`dict[str, np.ndarray]` shape `voxel_rover.project()` returns, then call
`carve.carve(views)` and `carve.pack(...)`. Everything downstream — the checks, the strip, the
viewer — works unchanged.

## Licence

None yet, on purpose: the licence is the owner's decision. Until one is added, all rights are
reserved.
