# Task notes

Written by Ghost Code from the task's records after each save.

## Goal
Complete Step 5 review and progress, then implement and verify Steps 6-12 in order with clean commits and green CI

## Done
- Check CI status on 19f770a and inspect repo state
- Step 5: Pinned requirements, .gitignore, AGENTS.md, CLAUDE.md, get_godot.sh, safe CI workflows
- Step 6: Animation frames in carve.py, build.py, sprite_stack.gd, character.gd, and tests
- Step 7: Build 5 samples, wire scenes, art/ORIGIN.md, export_presets.cfg, and tests/test_samples.py
- Step 8: Web viewer site/ (stack.js, index.html, phaser.html), golden test, make_site.py
- Step 9: fit_top, MAX_RUNS guard, sheet_template.py, tests, and README
- Step 10: kit_api.py, server.py/build.py refactor, site/build.html & worker, make_site.py

## Left
- Step 11: vox.py read/write, build.py --vox/--vox-out/--gamemaker, tests/test_vox.py (in progress)
- Step 12: Check owner decisions (LICENSE & hero pictures), start.py & release prep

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
- art/courier_bot_f1_views.png
- art/courier_bot_f2_views.png
- art/courier_bot_f3_views.png
- art/courier_bot_f4_views.png
- art/courier_bot_strip.png
- art/hero_strip.json
- art/hero_strip.png
- art/lamp_post_strip.png
- art/lamp_post_views.png
- art/pine_tree_strip.png
- art/pine_tree_views.png
- art/rover_strip.json
- art/rover_strip.png
- art/rover_views.png
- art/rowboat_strip.png
- art/rowboat_views.png
- art/stone_well_strip.png
- art/stone_well_views.png
- blink.py
- build.py
- carve.py
- character.gd
- export_presets.cfg
- faces.py
- game.gd
- game.tscn
- index.html
- kit_api.py
- main.gd
- main.tscn
- requirements-dev.txt
- requirements.txt
- samples.py
- server.py
- site/.gdignore
- site/build-worker.js
- site/build.html
- site/build.js
- site/index.html
- site/phaser.html
- site/stack.js
- site/viewer.js
- sprite_stack.gd
- test_sprite_stack.gd
- tests/picture.gd
- tests/plan_golden.json
- tests/stack.test.mjs
- tests/stack_scale.gd
- tests/stack_scale.gd.uid
- tests/test_blink.py
- tests/test_check_views.py
- tests/test_faces.py
- tests/test_hero_model.py
- tests/test_repair.py
- tests/test_server_side_faces.py
- tests/test_sheet_build.py
- tests/test_template.py
- tests/test_top_fit.py
- tests/test_view_sheet.py
- tests/test_vox.py
- tests/vox.check.mjs
- tools/get_godot.sh
- tools/make_site.py
- view_sheet.py
- vox.py
- voxel_rover.py
