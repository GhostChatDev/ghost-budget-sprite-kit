# Task notes

Written by Ghost Code from the task's records after each save.

## Goal
Godot stack stays centered and scales correctly; asymmetric views carve correctly and walking follows the nose; exposed colors and the rover tail pass regression checks; CI, animation, samples, web viewer, and sheet support are verified; browser builder, file exports, and one-command startup are ver

## Done
- (none)

## Left
- Steps 1–4: Fix Godot drawing, directions, colors, and rover (in progress)
- Steps 5–9: Improve CI, add animation, samples, web viewer, and sheet support
- Steps 10–12: Add browser builder, export formats, and release setup

## Decisions
- I’ll follow the repo’s build plan and keep fixes small.
- Publishing and release actions will wait for approval.

## Files touched
- .github/workflows/checks.yml
- game.gd
- game.tscn
- main.gd
- main.tscn
- sprite_stack.gd
- tests/picture.gd
- tests/stack_scale.gd
- tests/stack_scale.gd.uid
