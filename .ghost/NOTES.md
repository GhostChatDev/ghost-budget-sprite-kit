# Task notes

Written by Ghost Code from the task's records after each save.

## Goal
Godot stack stays centered and scales correctly; asymmetric views carve correctly and walking follows the nose; exposed colors and the rover tail pass regression checks; CI, animation, samples, web viewer, and sheet support are verified; browser builder, file exports, and one-command startup are ver

## Done
- (none)

## Left
- Verify drawing, view directions, colors, and rover (1–4) (in progress)
- Improve CI, animation, samples, web viewer, and sheets (5–9)
- Add browser builder, exports, and startup (10–12)

## Decisions
- I’ll follow the repo’s build plan and keep fixes small.
- Publishing and release actions will wait for approval.

## Files touched
- .github/workflows/checks.yml
- .github/workflows/ghost-screenshots.yml
- blink.py
- build.py
- carve.py
- faces.py
- game.gd
- game.tscn
- main.gd
- main.tscn
- sprite_stack.gd
- tests/picture.gd
- tests/stack_scale.gd
- tests/stack_scale.gd.uid
- tests/test_check_views.py
- tests/test_hero_model.py
- tests/test_view_sheet.py
- voxel_rover.py
