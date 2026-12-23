# Task notes

Written by Ghost Code from the task's records after each save.

## Goal
Step 12 complete: MIT LICENSE, start.py (--check), tools/release.py (reproducible zip + SHA256SUMS + ORIGIN/LICENSE guards), release.yml workflow, tests/test_release.py, checks.yml unzip test on Godot 4.4.1 & 4.7.2, README & REPO-DESCRIPTION & BUILD-PLAN updated, all CI checks pass

## Done
- Check CI on 99d6a17 (Step 11 green) and get licence choice (MIT)
- LICENSE + start.py (one-command launcher with --check)
- tools/release.py (reproducible zip + SHA256SUMS + checks)
- tests/test_release.py + .github/workflows/release.yml
- Update checks.yml (release unzip test on Godot 4.4.1 & 4.7.2)

## Left
- Update README.md, REPO-DESCRIPTION.md, BUILD-PLAN.md & verify CI (in progress)

## Decisions
- I’ll follow the repo’s build plan and keep fixes small.
- Publishing and release actions will wait for approval.

## Files touched
- .github/workflows/checks.yml
- .github/workflows/exports.yml
- .github/workflows/ghost-screenshots.yml
- .github/workflows/release.yml
- .gitignore
- AGENTS.md
- BUILD-PLAN.md
- CLAUDE.md
- LICENSE
- README.md
- REPO-DESCRIPTION.md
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
- start.py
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
- tests/test_release.py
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
- tools/release.py
- view_sheet.py
- vox.py
- voxel_rover.py
