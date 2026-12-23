# Task notes

Written by Ghost Code from the task's records after each save.

## Goal
Godot stack stays centered and scales correctly; asymmetric views carve correctly and walking follows the nose; exposed colors and the rover tail pass regression checks; CI, animation, samples, web viewer, and sheet support are verified; browser builder, file exports, and one-command startup are ver

## Done
- Step 3: Add faces.py, wire carve.py and build.py, add test_faces.py, update test_sheet_build.py
- Step 4: Add rover rear bumper, blink.py, wire build.py and sprite_stack.gd, add test_blink.py, update test_repair.py
- Rebuild art/ strips, verify tests in sandbox, commit and run check_ci

## Left
- Step 5: Pinned requirements, .gitignore, AGENTS.md, CLAUDE.md, get_godot.sh, safe CI workflows (in progress)
- Steps 6-9: Animation frames, samples, web viewer, sheet template and top_fit
- Steps 10-12: kit_api/builder, .vox export, start.py and release tooling

## Decisions
- I’ll follow the repo’s build plan and keep fixes small.
- Publishing and release actions will wait for approval.

## Files touched
- .github/workflows/checks.yml
- .github/workflows/exports.yml
- .github/workflows/ghost-screenshots.yml
- .gitignore
- AGENTS.md
- CLAUDE.md
- README.md
- art/hero_strip.json
- art/hero_strip.png
- art/rover_strip.json
- art/rover_strip.png
- art/rover_views.png
- blink.py
- build.py
- carve.py
- export_presets.cfg
- faces.py
- game.gd
- game.tscn
- index.html
- main.gd
- main.tscn
- requirements-dev.txt
- requirements.txt
- sprite_stack.gd
- tests/picture.gd
- tests/stack_scale.gd
- tests/stack_scale.gd.uid
- tests/test_blink.py
- tests/test_check_views.py
- tests/test_faces.py
- tests/test_hero_model.py
- tests/test_repair.py
- tests/test_sheet_build.py
- tests/test_view_sheet.py
- tools/get_godot.sh
- voxel_rover.py
