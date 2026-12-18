# Build log — slicelab

Our own sprite-stacking kit, built from scratch after studying the approach (never the code) of
the `sprite-stacking` skill. Everything here is ours: our model, our carver, our strip format.

| Step | What was built | Next |
|---|---|---|
| 1 | `voxel_rover.py`: our dune rover as a voxel model, plus its four orthographic views | — |
| 2 | `carve.py`: visual-hull carve (a voxel survives only where all four views cover it), paint, pack the strip | — |
| 3 | `build.py`: writes `art/rover_strip.png` + `.json` and prints the measurements. 16 slices of 11x14, missing 0, invented 39, key pixels 0 | more checks |
| 4 | `tests/test_carve.py`: 15 pytest checks on the carve and pack rules | — |
| 5 | `sprite_stack.gd` + `main.gd` + `main.tscn`: Godot 4 viewer, pure `draw_plan()` placement maths, keyboard + controller + touch | art pass |
| 6 | `test_sprite_stack.gd`: headless test, `SMOKE: PASS (15 checks, 0 failed)` | — |

## Commands

```bash
cd slicelab
python3 build.py --scale 3                                  # rebuild art/ from the model
python3 -m pytest tests -q                                  # 15 passed
godot --headless --path . --script res://test_sprite_stack.gd  # SMOKE: PASS
godot --path .                                              # open the viewer
```

## Strip contract

Row 0 of the strip is the roof, the last slice is the ground; slice number = a column of
`slice_w` px. The viewer reads the count and sizes from the sidecar JSON and refuses a strip
whose width is not a whole number of slices, so a re-export can never slice mid-frame.

## Our rules (learned, not copied)

1. Four views are a visual hull: the carve can invent voxels the model never had (39 here) but
   must never drop one (0 here). Both numbers are printed, so the honest limit is visible.
2. One palette, one key colour, and **zero** key-coloured pixels left in the strip.
3. Thin parts (one voxel wide) blink as the stack turns — count them and keep the number low.
4. Rotation is about the slice centre, never a corner, or the stack wobbles.
5. Height shading is one multiply per slice (brighter going up), so the solid reads as lit
   without a light per pixel.
