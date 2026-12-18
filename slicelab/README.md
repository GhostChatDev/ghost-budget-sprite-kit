# slicelab — our own sprite-stacking kit

Four orthographic views in, a spinning stack out. Built from scratch after studying how the
`sprite-stacking` skill works. Nothing here is copied from it: our voxel model, our carver, our
strip format, our renderer.

## The idea in five lines

A sprite stack is a 3D object sliced flat. Each slice is one image; the viewer draws them
bottom to top, squashed vertically and lifted a pixel per slice. Turn the whole stack by the
same angle and a flat sprite reads as a solid you can spin. Fourteen slices of 11x14 px is
enough for a roof, a hull and four wheels.

## Run it

```bash
cd slicelab
python3 -m pip install numpy pillow        # once
python3 build.py --scale 3                 # model -> art/rover_strip.png + .json
python3 -m pytest tests -q                 # the carve and pack rules
godot --headless --path . --script res://test_sprite_stack.gd
godot --path .                             # open the viewer (drag to turn)
```

Controls: **drag / left-right arrows / gamepad stick** turn the stack, **space** starts and
stops the auto-spin. All three work from the first build.

## What is in here

| File | What it does |
|---|---|
| `voxel_rover.py` | Our dune rover as a voxel model, and its four orthographic views |
| `carve.py` | Visual-hull carve, paint, pack the strip |
| `build.py` | Writes the art and the sidecar JSON, prints the measurements |
| `tests/test_carve.py` | 15 pytest checks on the rules that matter |
| `sprite_stack.gd` | The viewer: pure `draw_plan()` maths plus `_draw()` |
| `main.gd` / `main.tscn` | The scene on a floor grid, with a text read-out |
| `test_sprite_stack.gd` | Headless test of the slice maths and the strip contract |
| `BUILD-LOG.md` | One line per step, and the rules we keep |

## Numbers from the last build

```
model     11x14x16, 804 solid voxels
carved    843 voxels, missing 0, invented 39
strip     16 slices of 11x14 = 176x14
checks    thin 6, key pixels 0
result    PASS
```

`missing 0` is the one that must never change: the four views dropped nothing the model had.
`invented 39` is honest — four look directions cannot tell some shapes apart, so the hull fills
in voxels the model never had. `thin 6` counts one-voxel-wide parts, which blink as the stack
turns.

## Our own ground rules

1. One palette, one flat key colour, and zero key-coloured pixels left in the strip.
2. Rotation is about the slice centre, never a corner, or the stack wobbles as it turns.
3. The viewer reads the slice count from the JSON and refuses a strip whose width is not a whole
   number of slices: a re-export fails loudly instead of slicing mid-frame.
4. Nothing is per-slice special-cased, so any strip that follows the contract draws.
5. Credits: the pipeline is ours and free to run. The only paid tools are optional image models
   for real art later.
