# Complete build plan: ghost-budget-sprite-kit

The finished thing: you give four small pictures of an object (top, side, front, back), or a voxel file, and you get one small strip picture. A game draws the strip as slices on top of each other, and the object looks solid and turns to any angle. It works in Godot, in a plain web page and in Phaser, and there is a public page where anyone can make a strip on a phone, with no install and no upload to a server.

Written 2026-12-23 from commit `5b0a7f7` (main). This file is `completebuildplan.md` in the main folder, and every prompt below reads it there. Do one step per run, in order.

**How this relates to `BUILD-PLAN.md`.** That file is the history: steps A0 to A5 and B1 to B7. They are built, and this plan does not build them again. This plan starts after B7. It first repairs four faults that the old checks did not see (steps 1 to 4), then finishes the kit. Part C of `BUILD-PLAN.md` (the rules) still counts.

## Progress

The pull request of a step also ticks its box here.

- [ ] Step 1: Make the Godot viewer draw the stack right (S)
- [ ] Step 2: One direction rule for all views (M)
- [ ] Step 3: Paint each outside voxel from the view that sees it (S)
- [ ] Step 4: Measure the blink, and fix the rover's tail (M)
- [ ] Step 5: Safe CI, pinned versions and AGENTS.md (S)
- [ ] Step 6: Animation frames in one strip (M)
- [ ] Step 7: Five sample sprites made in code (M)
- [ ] Step 8: Web viewer, Phaser example and the public page (L)
- [ ] Step 9: Sheets that people can really draw (M)
- [ ] Step 10: Builder page in the browser, no server (L)
- [ ] Step 11: Files that other tools can read (M)
- [ ] Step 12: One command to start, and the release (M)

## 1. Where it is now

I copied the repository, ran every test, and then opened the Godot scenes with a software screen and looked at the pictures. That last part is new: `BUILD-PLAN.md` says nobody had opened the viewer in a window. Steps 1 to 4 were then built a second time in a new copy, and this file was corrected.

| Part | State | How it was checked |
|---|---|---|
| Python tests | works | `python -m pytest tests -q`: 103 passed (Python 3.13, numpy 2.5.5, pillow 13.0.0) |
| Rover build | works | `python3 build.py --scale 3`: 804 voxels, carved 843, missing 0, invented 39, thin 6, PASS |
| Hero build from three views | works | `python3 build.py --sheet art/hero_views.png`: 64 slices of 32x21, thin 511, PASS |
| Godot tests, 4.4.1 and 4.7.2 | works | I ran all three on both: `SMOKE: PASS (17 checks)`, `GAME: PASS (25 checks)`, scene smoke PASS |
| **Godot viewer picture** | **broken** | At `pixel_scale` 4 the hero is a flat block, 93 px high at 0 degrees instead of about 255, and it swings up to 57 px left and right. The centre of the ground slice lands at (48.5, 24) and not (0, 0). All checks still pass, because they never use `pixel_scale` |
| Scene layout | partly | When the height is right, the hero's head covers the text at the top of both scenes. The floor grid in `main.tscn` is drawn round the top left corner, not under the stack |
| **Back view direction** | **broken** | `view_sheet.py` mirrors the back view, then `carve.py` mirrors it again. A test block with one arm (144 voxels, see Step 2) comes back from a correct sheet with two arms (240 voxels) |
| **Colours on front and back** | **broken** | `paint()` uses the side picture for almost everything. The rover has 30 glass voxels, the strip shows 0. The hero's face and back are only sideways stripes |
| **Walking direction** | **broken** | At turn 0 the nose points down the screen, but the character walks to the right. It walks sideways |
| Thin parts (old step B4) | partly | The rover still has `thin 6`: the tail plate does not touch the car. The fault is in the model, not in the repair code |
| Top view in a sheet | partly | It works only when the size is exact. A top view 1 px too long is refused, although the check allows 2 px |
| `hero_screenshot.png` | wrong | It shows a tall hero. The code in the repository draws a flat one |
| `server.py` | works on your own computer only | Its tests pass. But a 25 KB picture kept it busy for about 9 s, and a client that stops sending is waited for with no limit |
| Exports for six systems | works in CI | The `exports` run on main is green for `5b0a7f7`. I did not export here (the template download is 1.28 GB) |
| CI safety | partly | Actions use tags and not fixed commits. `checks.yml` has no `permissions`. Downloads have no checksum. Playwright has no version |
| Versions in the README | partly | "Godot 4.4 or newer (tested on 4.7.2)": CI uses 4.4.1 for logic and 4.7.2 for exports, and the README does not say it. "Python 3.11 or newer": numpy 2.5.5, which the README names, needs 3.12 |
| Licence, picture origin, release, web page, `AGENTS.md` | missing | No `LICENSE`, no note about who made `art/hero_views.png`, 0 releases, Pages is off |

Not tested by anyone: a real phone, a real gamepad, a store build, and the Android or iOS app on a device.

**Tried in a scratch copy, and it worked**

- Steps 1, 2 and 3, the bumper of Step 4 and its measuring code, on Godot 4.4.1 and 4.7.2. The numbers in those steps come from these runs. Only the old tests that the steps name go red. The rover from its sheet and from its model give the same strip, byte for byte (before: 847 and 843 voxels).
- The same Python code ran inside a browser page (Pyodide) and gave the same strip pixels as normal Python. Pillow was not tried there, because its download host is blocked here.
- The same strip drew correctly on a plain canvas and in Phaser 4.2.1. A `.vox` file from trial code was read correctly by the loader of three.js 0.187.0.

**Tried and rejected:** rounding the slices when there is no top view. It added noise and more thin parts (534 became 622 or more). **Not tried:** Step 6, and the parts of steps 5 and 7 to 12 that do not say "tried".

## 2. What "finished" means

1. Every test passes: pytest, and the three Godot tests on 4.4.1 and 4.7.2. **(true now)**
2. A picture test shows that the stack has the right height and turns on its own centre at `pixel_scale` 8: box 64x116 px, centre within 1 px. (no)
3. A model that is not symmetric goes model, sheet, views, strip and comes back the same, byte for byte. (no)
4. The rover strip shows its glass and lamps, and at least 90% of its outside voxels have the model's colour. (no: 438 of 522 now, 84%)
5. The rover builds with thin 0, missing 0, invented 39 or less. Every build says at how many angles a thin part disappears. (no)
6. The character walks nose first. `test_game.gd` checks it. (no)
7. There are at least five sample sprites made in code, one of them with a walk animation, and both Godot scenes start with one of them. (no)
8. A public web page spins a sample at 390x844 with no sideways scroll and no console error. (no)
9. A public builder page turns a sheet into a zip in the browser, with the same strip pixels and the same JSON numbers as the command line. The picture never leaves the device. (no)
10. One strip draws the same in Godot, on a canvas and in Phaser, and another program (three.js) reads a `.vox` file from the kit. (no)
11. In CI every action is pinned to a commit, rights are read-only by default, downloads have checksums, and both Godot versions run. (no)
12. There is a `LICENSE`, a written origin for every picture, one command to start, and a published release with a zip. (no)

## 3. Rules while building

- One step is one pull request, under about 400 lines of code. If a step needs more, split it and say so. Each step adds one row with its proof to the table in `BUILD-PLAN.md`.
- Never weaken a check. Steps 2, 3, 4 and 7 change a few old tests, because those tests hold a wrong fact or the name of the old demo. The step names them. List each changed line in the pull request, with the reason. Change no other old test. If another old test goes red, stop and report.
- Every number in a text comes from a command that you ran. If you did not run it, write "not checked". When a number of tests or checks changes, correct it in `README.md` too.
- `godot` in this plan means your Godot program. If you have none, download 4.4.1 and 4.7.2 as the two workflows do; after Step 5 use `tools/get_godot.sh`.
- After every change in `art/` run `godot --headless --path . --import --quit`, and commit the new `.import` files. Without it Godot shows the old picture.
- "All Godot tests" means: `--script res://test_sprite_stack.gd`, `--script res://test_game.gd`, the scene `res://tests/smoke.tscn`, and from Step 1 on the picture test.
- The JSON beside the strip is the contract. New fields are optional, and old strips must still load.
- One strip for any angle. Never store pre-turned pictures.
- Python uses numpy and pillow only. The web page has no build step and no `package.json`.
- New files stay small, under about 250 lines, with one job each. Our own art, names and code, nothing copied from an existing game.
- Never build: a public upload server, user accounts, a gallery of other people's pictures, tracking, or a paid image generator inside the kit. Never commit a signing key.
- The pull request of a step also ticks its box under "Progress" at the top of `completebuildplan.md`.

## 4. Build steps

### Step 1: Make the Godot viewer draw the stack right (size S)
**Why** Today the viewer squeezes every stack and swings it around the wrong point. Nothing else can be judged by eye until this is right.  
**Needs** nothing.  
**Build**
- `sprite_stack.gd`, in `draw_plan()`: use `"xform": to_screen * slice_transform(z, at)`. Now it is the other way round, so the scale does not reach the centre offset and the lift.
- In `slice_transform()`: use `Vector2(slice_w * 0.5, slice_h * 0.5)` as the centre. Now it is half a pixel off. The old test looks only at 45 degrees, an angle that hides the error.
- `main.tscn` and `game.tscn`: set `pixel_scale = 3`, so the 64 slices stay below the text at the top. Step 7 sets 4 again for the smaller bot. `game.tscn`: put `hero` at (320, 330). `game.gd`: break `HELP` into two lines, because its end is cut off now. `main.gd`, first line of `_draw()`: `draw_set_transform(stack.position)`, so the floor grid lies under the stack. All of this was tried and looks right.
- `test_sprite_stack.gd`: with `pixel_scale` 4 and turns 0.0, 0.3, 1.2 and 2.5, the middle of slice 0 must land at (0, 0), and the middle of the top slice at (0, -(count-1)*4). Tolerance 0.01.
- New `tests/picture.gd` (extends `SceneTree`). It loads `res://sprite_stack.gd`, or the script named in the first user argument (Step 12 needs that). It makes a test strip in code: 8 slices of 8x10; the last row of each slice red, the first row blue, the rest green, the top slice white. It saves strip and JSON under `user://`, loads them with `sprite_stack.gd` at `pixel_scale` 8, waits for `RenderingServer.frame_post_draw`, and reads the picture at 0, 90, 180 and 270 degrees. Put the stack at (320, 240) in the 640x480 window. Print `PICTURE: PASS` or `PICTURE: FAIL` and set the exit code.
- `.github/workflows/checks.yml`: after the import step, run `xvfb-run -a "$GODOT" --path . --audio-driver Dummy --rendering-driver opengl3 --script res://tests/picture.gd`. If the runner lacks them, install `xvfb` and `libgl1-mesa-dri` with apt first.
- `BUILD-PLAN.md`: correct the sentence that says nobody has opened `main.tscn`.

**Check**
- `godot --headless --path . --script res://test_sprite_stack.gd` prints `SMOKE: PASS` with more than 17 checks. `test_game.gd` still prints `GAME: PASS (25 checks, 0 failed)`.
- The picture test: at 0 degrees the box is 64x116 px, centre x is 0 (allow 1 px), and red covers much more than blue. At 180 degrees blue covers much more than red. I ran such a test on both Godot versions: 2688 red and 0 blue pixels at 0 degrees, the other way round at 180.
- Must fail: put the old order back in `draw_plan()`. The box becomes about 64x67, the centre is about 28 px off, and both tests print FAIL. Then restore the fix.

**Done when** the picture test is green in CI and red with the old order.  
**Prompt to paste**
```text
Read completebuildplan.md, sections 3 and 4, and do Step 1 only.
Files: sprite_stack.gd, main.gd, game.gd, main.tscn, game.tscn, test_sprite_stack.gd, new tests/picture.gd, .github/workflows/checks.yml, BUILD-PLAN.md.
Fix the matrix order in draw_plan() and the half pixel in slice_transform(), then the two scenes. Add the number checks and the picture test. Run pytest and all Godot tests. Put the old
order back once, show that the new checks FAIL, and restore the fix. Report what each command printed and attach a picture of main.tscn and game.tscn.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 2: One direction rule for all views (size M)
**Why** The back view is mirrored twice, so an object with one arm gets two. The character also walks sideways.  
**Needs** Step 1.  
**Build**
- The rule, written in the README under "Directions": in a slice, row 0 is the tail and the last row is the nose, so at turn 0 the nose points down the screen. On a sheet, the top view has its nose down, the side view has its nose to the right, and front and back are drawn as you see them. `views["back"]` is always kept as drawn; only `carve.py` flips it.
- `view_sheet.py`: `"back": end_view(standing[2])`, without `[:, ::-1]`. New option `load_views(path, side_faces="right", **options)`; with `"left"` it flips the side view's columns after the cut.
- `check_views.py`, `_facing_problems()`: compare the front with `masks["back"][:, ::-1]`.
- `build.py`: in `strip_from_views()`, remove the special `painted_views` line and give `views` to `paint()`. Add `--side-faces left|right` (default right) and write it in the JSON as `source.side_faces`. The hero sheet faces left, so build it with `--side-faces left`, and correct the hero command in `README.md` and `BUILD-PLAN.md`.
- `carve.py`, `paint()`: flip the back view once at the top, as `carve()` does.
- `voxel_rover.py`, `project()`: for `back` and `side`, write a pixel only if it is still empty. Now the far side wins, and the back view shows the headlights.
- `character.gd`: walk along `Vector2.from_angle(stack.turn + PI / 2.0)`.
- `hero_model.py`: turn the estimate round (return `Model(rgb=rgb[:, ::-1])`), so its face is at the nose side.
- New `tests/test_round_trip.py`: a block with one arm: `rgb = np.zeros((10, 4, 6), np.int32)`, `_box(rgb, 0, 2, 0, 3, 0, 9, HULL)`, `_box(rgb, 3, 5, 0, 3, 6, 7, GLASS)`, together 144 voxels. Make its sheet with `build.views_sheet(project(model))`, save it as PNG, load it, and check that all four views equal `project(model)`, that missing is 0, and that the carve has 144 voxels. The rover's sheet must give the same strip bytes as the rover's model.
- `test_game.gd`: at turn 0 and turn PI/2 one `tick(0.1, 0.0, 1.0)` moves the character straight down and straight left.
- Old tests that hold the wrong direction (only these may change): in `test_check_views.py` the tests `a_wrong_facing_is_found_even_with_blank_padding...`, `a_back_view_mirrored_the_wrong_way...` and `a_feature_at_a_different_height...`; in `test_view_sheet.py` the tests `the_kits_own_rover_sheet_comes_back_exact` and `mirrored_back_carves_a_one_sided_protrusion`; in `test_hero_model.py` the test `estimate_overlap_regression`, which must now load the sheet with `side_faces="left"` and build it with `--side-faces left`. Its new numbers are 7515, 1150 and 11196 (I measured them). One more test needs a small repair, but its check stays: in `test_sheet_build.py`, `cli_rejects_an_erased_front_view`, the helper `erase_front(path)` must accept `**options` and pass them on.
- Build the files in `art/` again.

**Check**
- pytest: all pass. `test_game.gd` prints `GAME: PASS`. The hero build prints `carved    17561 voxels` and `result PASS`; the rover still has 843.
- Must fail: put `[:, ::-1]` back in `view_sheet.py`. The round trip test then reports 240 voxels and not 144. Put `Vector2.from_angle(stack.turn)` back in `character.gd`: `GAME: FAIL`.

**Done when** a sheet that is not symmetric comes back exactly as its model, and the character walks nose first.  
**Prompt to paste**
```text
Read completebuildplan.md, sections 3 and 4, and do Step 2 only.
Files: view_sheet.py, check_views.py, carve.py, build.py, voxel_rover.py, hero_model.py, character.gd, test_game.gd, README.md, BUILD-PLAN.md, new tests/test_round_trip.py, the old tests the
step names, and the art/ files.
Write the round trip test first and show that it fails on today's code (240 voxels, not 144). Change only the six old tests and the one helper that the step names. List each changed line and
why. Run both builds (the hero with --side-faces left), pytest and all Godot tests. Report the output.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 3: Paint each outside voxel from the view that sees it (size S)
**Why** This is the biggest change you can see. Front, back and sides get their own drawing. Today the front and back are stripes.  
**Needs** Steps 1 and 2.  
**Build**
- New `faces.py` with `paint_faces(views, occ)`. This code was tried and works:
```python
import numpy as np
def depth(occ, axis, from_end):
    o = np.moveaxis(occ, axis, 0)[::-1 if from_end else 1]   # 1 = on that face, 2 = one behind it
    out, run = np.zeros(o.shape, np.int32), np.zeros(o.shape[1:], np.int32)
    for i in range(o.shape[0]):
        run = np.where(o[i], run + 1, 0)
        out[i] = run
    return np.moveaxis(out[::-1] if from_end else out, 0, axis)
def paint_faces(views, occ):
    side = np.broadcast_to(views["side"][::-1][:, :, None], occ.shape)
    front = np.broadcast_to(views["front"][::-1][:, None, :], occ.shape)
    back = np.broadcast_to(views["back"][::-1, ::-1][:, None, :], occ.shape)
    d_side = np.minimum(depth(occ, 2, True), depth(occ, 2, False))
    far = 1 << 20
    cost = np.stack([np.where(front != 0, depth(occ, 1, True), far),
                     np.where(back != 0, depth(occ, 1, False), far),
                     np.where(side != 0, d_side, far)])
    rgb = np.choose(cost.argmin(axis=0), [front, back, side]).astype(np.int32)
    if "top" in views:
        roof = occ & ~np.concatenate([occ[1:], np.zeros((1, *occ.shape[1:]), bool)])
        rgb = np.where(roof, np.broadcast_to(views["top"], occ.shape), rgb)
    return np.where(occ, rgb, 0)
```
- `carve.py`: `paint(model, views, occ)` keeps its name and calls `paint_faces(views, occ)`. `build.py`: for a model build, add `checks.outside_voxels` and `checks.outside_colour_right`, and print them. An outside voxel is a voxel of the model that has at least one empty neighbour in the six directions (the edge of the grid counts as empty).
- New `tests/test_faces.py`: a block with a red front, blue back and green sides keeps each colour on its own face; the rover strip has more than 0 glass voxels; at least 90% of the rover's outside voxels have the model's colour.
- One old test holds the old rule "the side colour always wins": `three_view_paint_keeps_side_colour...` in `test_sheet_build.py`. Its first colour check now expects the front colour, `round(0x80 * 0.74)`, because in a 2x2 block the front is as near as the side and a tie goes to the front. Change only that check.
- Build `art/` again (the hero with `--side-faces left`). Replace `hero_screenshot.png` with a new picture of `main.tscn`. In the README, correct step 3 of "The idea in five lines".

**Check**
- `python3 -m pytest tests -q` passes. For the rover I measured 479 of 522 outside voxels right (before: 438), 26 glass voxels (before: 0) and hollow 0.
- Must fail: let `paint()` use the side picture first again. `test_faces.py` then fails on the glass and on the red front.

**Done when** the rover has windows on screen, the hero has a front, and `test_faces.py` is green.  
**Prompt to paste**
```text
Read completebuildplan.md, sections 3 and 4, and do Step 3 only.
Files: new faces.py, carve.py, build.py, new tests/test_faces.py, tests/test_sheet_build.py, the art/ files, hero_screenshot.png, README.md, BUILD-PLAN.md.
Use the paint_faces code from the plan. Keep the name paint(model, views, occ). Change only the one old test it names. Run both builds, pytest and all Godot tests. Switch the old painting
back on once, show that tests/test_faces.py FAILS, and restore. Report outside_voxels and outside_colour_right, with pictures at 0, 90, 180.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 4: Measure the blink, and fix the rover's tail (size M)
**Why** "Thin" is only a guess about blinking. The real question is: does the part disappear while the stack turns? I measured it at 64 angles. Drawn at 1x, a post 1 voxel wide disappears at some angles (how many depends on where it stands). For the hero after Step 2, 28 of 43 thin groups disappear at some angle at 1x, and none at 2x or 3x.  
**Needs** Steps 1 to 3.  
**Build**
- `voxel_rover.py`: the tail plate floats one voxel behind the hull. Add `_box(rgb, 2, 8, 1, 1, 6, 7, HULL_DARK)` (a rear bumper that touches the hull) before the tail plate line. Measured result: 818 voxels, carved 857, missing 0, invented 39, thin 0.
- New `blink.py` with `blink_report(occ, scale, turns=64)`. Find the thin voxels as `thin_parts()` does. Join neighbours (6 directions) into groups. Draw each group alone with the viewer's maths (turn, squash 0.75, lift one sprite pixel per slice; a screen pixel is drawn when its middle falls inside the voxel). Return `{"groups", "vanishing", "worst_turns", "turns", "scale"}`.
- `build.py`: measure at 1x; if something vanishes, also at 2x, and then at 3x. Write `checks.blink` (the numbers at 1x) and a new field `min_scale` (the first of 1, 2, 3 where nothing vanishes, else null). Print one sentence, for example: `blink     28 of 43 thin parts disappear at some angle at 1x: draw this at 2x or more`.
- `sprite_stack.gd`: if the JSON has `min_scale` and `pixel_scale` is smaller, call `push_warning` with one clear sentence. No error. A missing or `null` value means no warning.
- Keep `repair_thin_parts()` and its rule. It must never thicken a voxel that the four views do not support.
- Tests: new `tests/test_blink.py`. In `tests/test_repair.py` two rover tests expect 6 (`rover_preserves_views_and_reports_six_unrepairable_voxels` and `build_reports_refusals_in_console_and_metadata`). They now expect 0. Add a test with the old rover (take the bumper out of the model) that still expects 6 refused voxels, so that a refused repair is still tested.

**Check**
- `python3 build.py` prints `thin 0`, `missing 0`, `invented 39` and `result PASS`.
- `python3 -m pytest tests -q` passes. The hero build takes a few seconds more at most (I measured about 1 s for each scale).
- Must fail: remove the bumper line. `test_repair.py` reports 6 thin voxels.

**Done when** the rover has thin 0 and every JSON that `build.py` writes has `min_scale`.  
**Prompt to paste**
```text
Read completebuildplan.md, sections 3 and 4, and do Step 4 only.
Files: voxel_rover.py, new blink.py, build.py, sprite_stack.gd, new tests/test_blink.py, tests/test_repair.py, README.md, BUILD-PLAN.md, the art/ files.
Do not change thin_parts() or the repair rule. Expected for the rover: 818 voxels, missing 0, invented 39, thin 0. If a number is different, stop and report it. Run both builds, pytest and
all Godot tests. The hero is built with --side-faces left. Remove the bumper once, show the failing test, and restore it.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 5: Safe CI, pinned versions and AGENTS.md (size S)
**Why** The next steps add a public site and a release. The build must be safe and repeatable before that. An agent also needs a short rules file.  
**Needs** Step 1 (CI runs its picture test).  
**Build**
- `requirements.txt`: `numpy==2.5.5`, `pillow==13.0.0`. `requirements-dev.txt`: the same, plus `pytest==9.2.0`. Both workflows install from these files.
- `.gitignore`: add `node_modules/`, `dist/`, `build/` and `.venv/`. In `export_presets.cfg`, add `node_modules/*, dist/*, site/*` to all six `exclude_filter` lines.
- Both workflows: `permissions: contents: read` at the top, `timeout-minutes` on every job, `persist-credentials: false` on checkout. Keep `GIT_DEFAULT_HASH: sha256`, because this repository uses SHA-256.
- Pin the actions: `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1` and `actions/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7.1.0`. The change log of `actions/checkout` says that v6.0.3 fixed SHA-256 repositories, so v7.0.1 should work. If it does not, pin today's v4, `11d5960a326750d5838078e36cf38b85af677262`, and say so.
- New `tools/get_godot.sh <version> [--templates]`: download and check the SHA-512 sum. Copy the sums into the script from `SHA512-SUMS.txt` on the 4.4.1 and 4.7.2 release pages (Linux zips start with `ef4e76880a51` and `9aa00f7a6052`; the 4.7.2 templates start with `ca4d71c4d7b8`). A wrong sum stops the script.
- `checks.yml`: run the Godot job as a matrix, 4.4.1 and 4.7.2, with all three tests, the scene smoke test and the picture test. `exports.yml`: use the same script with `--templates`, and `playwright@1.58.2`.
- New `AGENTS.md` (under 60 lines): the rules of section 3, a file map, and the commands to run after a change. New `CLAUDE.md` with one line: `@AGENTS.md`.
- README: "Python 3.12 or newer. Godot 4.4.1 or newer. CI runs 4.4.1 and 4.7.2. Exports are built with 4.7.2."

**Check**
- Both workflows are green on the branch. `grep -rnE "uses: .*@v[0-9]" .github/workflows` prints nothing.
- Must fail: change one letter of a SHA-512 sum on your computer. `tools/get_godot.sh 4.7.2` stops with "checksum does not match" and exit code 1.

**Done when** CI is green on both Godot versions with pinned actions and read-only rights.  
**Prompt to paste**
```text
Read completebuildplan.md, sections 3 and 4, and do Step 5 only.
Files: new requirements.txt, requirements-dev.txt, tools/get_godot.sh, AGENTS.md and CLAUDE.md; .gitignore, export_presets.cfg, both workflows, README.md, BUILD-PLAN.md.
Use the exact action commits from the plan and the SHA-512 sums from the official Godot release pages. Change no product code and no test. Run pytest, all Godot tests on 4.4.1 and 4.7.2, the
grep, and the wrong-sum test. Wait for CI and report each job. If CI fails because the repository uses SHA-256, stop and report the message.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 6: Animation frames in one strip (size M)
**Why** A game character needs a walk. Today the only motion is the idle squeeze.  
**Needs** Steps 1 to 4. This part was not tried in advance.  
**Build**
- The contract: one row for each frame. `strip_h = frames * slice_h`. New optional JSON fields: `"frames"` (missing means 1), `"fps"` (missing means 8) and `"clips"`, for example `{"walk": [0, 1, 2, 3]}`.
- `carve.py`: `pack_frames(list_of_strips)` puts strips under each other. All must have the same slice size and count; if not, raise `ValueError` that names the frame. New helper `pad_same_size(list_of_occ_and_rgb)`: the ground stays at the bottom, width and length are centred.
- `build.py`: allow `--sheet` more than once, one sheet for each frame, in order. Add `--clip walk=0-3` and `--fps`. Run every check on every frame, and name the frame in each problem. In the JSON, `checks` keeps its names and holds the largest value of all frames, and so does `min_scale` (null if one frame has null). Refuse a strip higher than 16384 px, the same limit as the width.
- `sprite_stack.gd`: read `frames`, `fps` and `clips`. Size check: the height must equal `frames * slice_h`. `slice_rect(z)` uses `y = frame * slice_h`. New: `frame`, `play(clip)`, `stop()`. The timer adds up `delta`, so the speed does not depend on the frame rate. `character.gd` plays `walk` while walking, if that clip exists, and calls `stop()` when it stands still (back to frame 0, then the old idle squeeze works as before).
- Tests: `tests/test_frames.py` (packing, padding, wrong sizes) and new checks in `test_sprite_stack.gd` (a strip with 2 frames; an old JSON with no `frames` still loads).

**Check**
- `python3 -m pytest tests -q` and all Godot tests pass on both versions.
- Must fail: make `slice_rect()` ignore `frame`. The Godot check "frame 1 reads the second row" fails.

**Done when** a strip with several frames plays in Godot and every old strip still loads.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 6 only.
Files: carve.py, build.py, sprite_stack.gd, character.gd, test_sprite_stack.gd, test_game.gd, new tests/test_frames.py, README.md (the strip contract), BUILD-PLAN.md.
The new JSON fields are optional: test that an old strip loads and draws as before. Run pytest, both builds, all Godot tests on 4.4.1 and 4.7.2, and the picture test. Report what they
printed. Make slice_rect() ignore the frame once, show the failing check, and restore it.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 7: Five sample sprites made in code (size M)
**Why** One rover does not show what the kit can do. Samples made in code also have a clear origin, so the public page and the release can use them safely.  
**Needs** Step 6.  
**Build**
- New `samples.py`. Each sample is a function that returns one `Model`, or a list of `Model` for frames: `courier_bot()` (4 walk frames), `pine_tree()`, `stone_well()`, `rowboat()` and `lamp_post()`. Use `_box` from `voxel_rover.py`. Size: at most 24 wide, 28 long and 32 high, at most 12 colours. Every part is 2 voxels thick or more and touches another part. The grid is tight: no empty row, column or slice at an edge, or the round trip cannot be exact. At least two are not symmetric (the bot has a parcel on one side, the boat has one oar), so a mirror fault is easy to see.
- `build.py --sample <name>` and `--sample all`: write `art/<name>_strip.png`, the `.json` and `art/<name>_views.png` (for frames: `art/<name>_f1_views.png` and so on, one sheet for each frame).
- `main.tscn` and `game.tscn` start with `courier_bot` at `pixel_scale = 4`. Commit the `.import` files of the new pictures.
- Old checks that name the old demo (only these may change): in `test_game.gd` the fixed count 64; in `test_sprite_stack.gd` the path `res://art/hero_strip.json` and the line "strip height is slice_h", which becomes `frames * slice_h`. Both files read the expected numbers from the JSON of the strip in the scene.
- The hero files stay in `art/`, but no scene uses them. Add `art/hero_*` to every `exclude_filter` in `export_presets.cfg` until the owner confirms their origin (section 5).
- New `art/ORIGIN.md`: one row for each picture in `art/`, and for `hero_screenshot.png` and `icon.svg`: file, who or what made it, licence. Samples: "made by `samples.py`". Rover: "made by `voxel_rover.py`". Hero: "not confirmed" until the owner answers.

**Check**
- `python3 build.py --sample all`: for each sample `missing 0`, `thin 0`, `key pixels 0`, `result PASS`.
- `tests/test_samples.py`: each sample passes the round trip from Step 2 and `min_scale` is 1; every PNG in `art/` has a row in `ORIGIN.md`. `python3 -m pytest tests -q` and all Godot tests pass.
- Must fail: give the lamp post a pole 1 voxel wide. `test_samples.py` fails and names `lamp_post`.

**Done when** five samples build clean and both scenes start with the bot.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 7 only.
Files: new samples.py, build.py, main.tscn, game.tscn, main.gd, game.gd, test_game.gd, test_sprite_stack.gd, export_presets.cfg, new art/ORIGIN.md, new tests/test_samples.py, the new art/
files, README.md, BUILD-PLAN.md. Original designs only.
Run python3 build.py --sample all, pytest and all Godot tests on both versions. Make one part 1 voxel wide once, show that the test names the sample, and restore it. Attach pictures of every
sample at 0, 45 and 90 degrees and say what you see. If a check fails, change the sample, not the check.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 8: Web viewer, Phaser example and the public page (size L)
**Why** People can try the kit on a phone with one tap. The drawing file has no engine inside, so it also works in our Phaser games.  
**Needs** Steps 5 and 7. The owner must switch on Pages (section 5). That switch is the owner's yes to publishing.  
**Build**
- New folder `site/` with an empty file `site/.gdignore`, so Godot does not import it. If the step grows past 400 lines, make two pull requests: first the canvas page, the outline and the golden file, then Phaser and Pages.
- `site/stack.js`, no dependencies: `plan(meta, turn, scale, frame)` returns for each slice the source place and a canvas matrix; `draw(ctx, img, meta, x, y, turn, scale, options)`; `tint(img, colour)`. The matrix (tried, it works):
```js
const c = Math.cos(turn), s = Math.sin(turn), q = meta.squash;
const a = c * scale, b = s * q * scale, cc = -s * scale, d = c * q * scale;
const ox = -meta.slice_w / 2, oy = -meta.slice_h / 2;
const m = [a, b, cc, d, a * ox + cc * oy, b * ox + d * oy - Math.round(z * meta.spacing) * scale];
```
- Outline, the same in both viewers: draw the whole stack in black four times, moved by one sprite pixel left, right, up and down, and then the normal stack on top. In Godot it is `@export var outline: bool = false`, with `Color.BLACK` as the last argument of `draw_texture_rect_region`.
- `site/index.html`: choose a sample, drag or arrow keys to turn, auto-spin, size 1x to 8x, outline on and off, links to download the strip and JSON. Buttons are 44 px or more. No auto-spin when the visitor asks for reduced motion. The address can hold `?sample=`, `?turn=` (degrees, stops the spin) and `?scale=`; the test needs them, on the Phaser page too.
- `site/phaser.html`: Phaser 4.2.1 from `https://cdn.jsdelivr.net/npm/phaser@4.2.1/dist/phaser.esm.min.js`, with `pixelArt: true`. Load the strip as a spritesheet (frame number = `frame * count + z`). Make a container with `setScale(k, k * squash)`. Each slice is an image with `setRotation(turn)` at `y = -Math.round(z * spacing) / squash`.
- `tests/plan_golden.json`: about 30 cases with input and expected matrix, read by both `test_sprite_stack.gd` and a new `tests/stack.test.mjs` (`node --test`).
- `tools/make_site.py`: copy `site/` and the sample strips to `dist/site/`, and write an empty `dist/.gdignore`. Never copy a picture that `art/ORIGIN.md` marks as not confirmed.
- `.github/workflows/pages.yml`, for main only. Build job: read-only rights. Deploy job: `pages: write` and `id-token: write`, environment `github-pages`. Use `actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf # v5.0.1` and `actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1`. Do not publish by pushing a branch made with a fresh `git init`: that makes a SHA-1 branch, and this repository is SHA-256.
- `checks.yml`: a job that runs both new Node tests.

**Check**
- `node --test tests/stack.test.mjs` passes, and the Godot golden checks pass.
- A Playwright test at 390x844 (`tests/site.check.mjs`): no sideways scroll, no console error, the picture changes after a drag. At turn 0 and 90 the bot has the same width and height on the canvas page and the Phaser page (allow 2 px). If jsDelivr is blocked on your machine, add `phaser@4.2.1` to the same `npm install --no-save --no-package-lock playwright@1.58.2` command and answer that address from `node_modules` with `page.route`.
- Must fail: change the sign of `cc` in `stack.js`. The golden test fails.

**Done when** the public page spins the bot on a phone and one golden file guards both viewers.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 8 only.
Files: new site/ (index.html, stack.js, phaser.html, .gdignore), sprite_stack.gd (outline), test_sprite_stack.gd, new tests/plan_golden.json, tests/stack.test.mjs, tests/site.check.mjs,
tools/make_site.py, .github/workflows/pages.yml, checks.yml, README.md, BUILD-PLAN.md.
No package.json, no build step, and no picture that art/ORIGIN.md marks as not confirmed. Run node --test tests/stack.test.mjs, the Playwright check at 390x844, pytest and all Godot tests.
Change one sign in stack.js once, show the failing test, and restore it. The Pages job runs only after the owner merges: say that it is not checked yet.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 9: Sheets that people can really draw (size M)
**Why** A top view that is 1 px wrong is refused today, and there is no empty sheet to start from. A picture full of dots can also block the program for many seconds.  
**Needs** Steps 2 and 3.  
**Build**
- `view_sheet.py`, new `fit_top(top, length, width)`: if each side differs by no more than 2 px or 3% (the larger one), resize the top view with nearest pixels to the exact size and give a note such as `top view fitted from 11x15 to 11x14`. A bigger difference is refused, as today. `views_from_sheet()` gets two new arguments, `fit=False` and `notes=None` (a list that collects the notes), and only `load_views()` passes `fit=True`. So the old test `top_view_of_the_wrong_size_is_refused`, which calls `views_from_sheet()` with a view that is 1 px too wide, stays green and unchanged. The note goes in the JSON as `source.notes` and is printed.
- `view_sheet.py`, in `_drop_specks()`: count the row pieces first; more than 100,000 is refused with `the sheet is full of tiny dots: use one flat background colour`. The hero sheet has 4,537, so real art is far from this limit. A sheet just under the limit took about 1.5 s here.
- New `sheet_template.py --width 16 --length 20 --height 24 --scale 8 --out my_sheet.png`: write an empty magenta sheet with the right space, and `my_sheet_guide.png` with four boxes, names and nose arrows, to use as a separate layer. It also prints the build command, which must hold the right height: `python3 build.py --sheet my_sheet.png --height 24`. Without `--height 24` the default is 64, and the strip gets 64 slices.
- README: rewrite "Making your own sprite". The current text says you must write your own loader, and that is out of date. Say plainly what a top view does: it gives one outline for all heights. Without it, every slice is a box shape.
- Tests: `tests/test_top_fit.py` and `tests/test_template.py`. Take the rover sheet, make the top view 1 px longer, and build it. Fill a template (11 x 14 x 16, scale 8) with the rover's views, build it with `--height 16`, and get the rover's strip (I tried this path, and the strip was the same).

**Check**
- `python3 -m pytest tests -q` passes.
- A 2000x2000 picture with a 2x2 dot every 4 px (487,000 row pieces) is refused in less than 2 s. Today it takes about 9 s here.
- Must fail: remove the call to `fit_top()`. The test with the longer top view fails with "15 long, but the side view says 14 long".

**Done when** a top view that is 1 px wrong builds with a note, and the template gives a strip with no code.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 9 only.
Files: view_sheet.py, build.py, new sheet_template.py, tests/test_top_fit.py, tests/test_template.py, README.md, BUILD-PLAN.md.
A top view that is wrong by more than 2 px and more than 3% must still be refused. Keep that test. Run pytest, python3 build.py --sample all and both older builds. Report the time for a
2000x2000 picture of dots, before and after. Remove the fit_top() call once, show the failing test, and restore it.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 10: Builder page in the browser, no server (size L)
**Why** A person with four pictures and no Python gets a strip on a phone. The same Python runs inside the page, so there is no second program to keep in step, no server cost, and the picture stays private.  
**Needs** Steps 8 and 9.  
**Build**
- New `kit_api.py` with two functions. `views_to_strip(views, name, *, height, colours, max_width, source) -> (png_bytes, meta, problems)` does everything after the cut: checks, shrink, carve, paint, measure, JSON (`source` goes into the JSON). `sheet_to_strip(rgb_array, name, *, side_faces, height, colours)` cuts the sheet and then calls it. Problems are plain sentences. Command line, server and page all use `views_to_strip()`.
- Old tests replace `build.load_views`, `build.MAX_STRIP_W` and `server.load_views`, and import helpers from `build`. Keep those names where they are and keep using them there: `build.py` and `server.py` load the picture themselves, and give the views and `MAX_STRIP_W` to `kit_api`.
- `site/build.html` and `site/build-worker.js`. The worker loads Pyodide 314.0.8 from `https://cdn.jsdelivr.net/pyodide/v314.0.8/full/`, and then `numpy` and `pillow` with `loadPackage`. Load only after the person presses "Load the builder (about 15 MB)". Measure the real size and write that number.
- The page draws the picture on a canvas that is **first filled with `#ff00ff`**, and sends the pixels to Python. Without that fill, see-through pixels read as black and a good sheet is refused. This happened in my trial.
- Limits: 4 million pixels, height 16 to 96. A question "the side view faces: right / left". Show problems as text. Write them with `textContent`, never as HTML. Show the result with `stack.js`, and a button for a zip with the same two files as `server.py` (Python's `zipfile` makes it in the worker). If the strip is wider than 4096 px, say that some phones cannot show it. If the step grows past 400 lines, make two pull requests: first `kit_api.py`, then the page.
- `server.py`: use `kit_api.py`, set `timeout = 20` on the handler, add the question about the side view to its form, and write at the top: "For your own computer only. Do not put this on the internet."
- `tools/make_site.py` also copies the needed `.py` files to `dist/site/py/`. `tests/builder.check.mjs`: open the page, upload `art/rover_views.png`, unzip, and compare the PNG pixels and JSON numbers with `kit_api.py` in normal Python. Do the same with a painted sheet of about 1200x800 px made in code, because pillow is 12.2.0 in Pyodide 314.0.8 and 13.0.0 in our file. If the resize differs, write a small box resize in numpy and use it in both.

**Check**
- `node tests/builder.check.mjs` passes at 390x844: same strip, no console error, a bad sheet gives a sentence. If jsDelivr is blocked on your machine, let CI run it, and say so.
- The check writes down every request from the moment the builder is loaded until the zip is there. The list must be empty. This proves that nothing is uploaded.
- Must fail: remove the magenta fill. The rover sheet is refused and the test goes red.

**Done when** the public page gives the same strip as the command line.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 10 only.
Files: new kit_api.py, build.py, server.py, new site/build.html, site/build-worker.js, tools/make_site.py, new tests/builder.check.mjs, .github/workflows/checks.yml, README.md,
BUILD-PLAN.md.
Do not write the carver again in JavaScript: the page runs our Python files with Pyodide. Run pytest, node tests/builder.check.mjs and the site check. Report the real download size. Remove
the magenta fill once, show the failing test, and restore it. No old test may change. If browser and Python differ, report where.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 11: Files that other tools can read (size M)
**Why** Many people draw voxels in MagicaVoxel. A `.vox` file holds the full shape, so nothing has to be guessed from four views. It is also the best way to three.js.  
**Needs** Steps 3 and 6.  
**Build**
- New `vox.py`: `write_vox(list_of_rgb) -> bytes` and `read_vox(bytes) -> list_of_rgb`. The format: `VOX `, version 150, `MAIN`, then `SIZE` and `XYZI` for each frame, then `RGBA`. A colour index starts at 1 and the first palette row belongs to index 1. Store `y` as `length - 1 - y`; if you do not, the model is a mirror image in other tools. Limits: 256 voxels on each side, 255 colours, with a clear sentence when it is too much. A pure black voxel in a file becomes `0x050505`, because the kit reads 0 as empty.
- Reading: accept version 150 and 200, skip unknown chunks by their size, stop on a file that is cut off, and refuse files over 8 MB. Several models of the same size become animation frames, and the build prints how many. Models with different sizes in one file are refused with a sentence.
- `build.py --vox model.vox` (no carving, so missing and invented are both 0) and `--vox-out file.vox`.
- `build.py --gamemaker`: also save `<name>_strip16.png` (the number is the slice count), one file for each frame. Say in the README: if GameMaker does not split it by itself, use the strip import in its Image Editor and type the count and the slice size.
- README, one short part for each tool: Godot, canvas, Phaser, GameMaker, three.js (`VOXLoader` in `three/addons/loaders/VOXLoader.js`).
- Tests: `tests/test_vox.py` (round trip, limits, cut-off file) and `tests/vox.check.mjs`, which reads our file with the loader of `three@0.187.0` and compares size and voxel count. `checks.yml` runs it.

**Check**
- `python3 -m pytest tests -q` passes. `node tests/vox.check.mjs` says size 11x14x16 and 818 voxels for the rover.
- Must fail: write `y` without the flip. The test with the block that is not symmetric fails.
- The owner opens `rover.vox` in MagicaVoxel once and looks. I could not run that program here.

**Done when** a `.vox` file goes in and out with no change, and another program reads it.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 11 only.
Files: new vox.py, build.py, new tests/test_vox.py, tests/vox.check.mjs, checks.yml, README.md, BUILD-PLAN.md.
Add no Python package. A .vox file from outside is not trusted: check every length before you read, and test a cut-off file. Run pytest, python3 build.py --sample all, and node
tests/vox.check.mjs with three@0.187.0 (npm install --no-save). Leave out the y flip once, show the failing test, and restore it. If three.js reads other numbers, report them.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

### Step 12: One command to start, and the release (size M)
**Why** Now a new person can use it in one minute, and a game can take one zip.  
**Needs** Steps 5 to 11, the licence, and the answer about the hero pictures (section 5).  
**Build**
- `LICENSE` with the licence that the owner chose. `start.py` (standard library only): make `.venv` if it is missing, install `requirements.txt`, run `build.py --sample all`, make the site, serve it on `http://127.0.0.1:8000` and open the browser. `--check` does the same without a browser, reads `/` once and stops. If the port is taken, use the next free one. If Python is older than 3.12, say so and stop.
- `tools/release.py --version 1.0.0`: write `dist/ghost-sprite-kit-1.0.0.zip` with `addons/ghost_sprite_stack/` (the Godot script, `demo.tscn`, one sample strip with its JSON, a short README; correct the two default paths in that copy), `web/` (`stack.js`, one sample, one page), `python/` (the kit files), `LICENSE` and `ORIGIN.md`. Use fixed file dates, so two runs give the same bytes. Write `SHA256SUMS`. Stop with an error if `LICENSE` is missing or a picture in the zip is not confirmed.
- `.github/workflows/release.yml`, started only by hand (`workflow_dispatch`) on main, with a `version` field: run all tests, make the zip, then `gh release create v<version> --draft`. Only the job that makes the draft gets `contents: write`. The owner reads the draft and presses Publish. Nothing goes out without that.
- README: start with a picture of the bot, the public address and `python3 start.py`. Then the parts "make your own", "use it in your engine" and "directions". Correct "Fourteen slices" (the rover has 16). Shorten `REPO-DESCRIPTION.md`, because its set-up part is not needed any more.

**Check**
- `python3 start.py --check` in a clean clone ends with exit code 0.
- Unzip the release in an empty Godot 4.4.1 project and in a 4.7.2 project. `demo.tscn` loads and the picture test passes with the script from the zip (`-- res://addons/ghost_sprite_stack/sprite_stack.gd`). `checks.yml` does this.
- `python3 tools/release.py --version 1.0.0` twice gives the same SHA-256.
- Must fail: rename `LICENSE`. The release tool stops with a sentence and exit code 1.

**Done when** a new person runs one command and sees a turning sprite, and the owner can publish version 1.0.0 from the Actions page.  
**Prompt to paste**
```text
Read AGENTS.md and completebuildplan.md, sections 3 and 4, and do Step 12 only.
First check the owner's answers: the licence and the hero pictures. If one is missing, stop and ask. Files: new start.py, LICENSE, tools/release.py, .github/workflows/release.yml,
tests/test_release.py, checks.yml, README.md, REPO-DESCRIPTION.md, BUILD-PLAN.md.
Do not make a tag or a release: the owner does that after the merge. Run python3 start.py --check in a fresh clone, tools/release.py twice (same SHA-256), all other tests, and the unzip test
on Godot 4.4.1 and 4.7.2. Then answer each of the 12 lines in section 2 with yes, no or "waits for the owner", and the proof.
Do not loosen a check. If one fails and you cannot fix the code, stop and report. Open one pull request.
```

## 5. What only the owner can do

| Decision | My advice | Cost |
|---|---|---|
| **Licence.** Without one, nobody else may use the kit | MIT. `ghost-game-template-2d` already uses it. Needed for Step 12 | free |
| **Hero pictures.** Did you draw or generate `art/hero_views.png`? With which tool, and do its terms allow you to share it? | Answer in one sentence for `art/ORIGIN.md`. If you are not sure, ask the agent to delete `art/hero_*`, `hero_screenshot.png`, `hero_model.py` and `tests/test_hero_model.py`, and to use a painted sheet made in code for the other tests that need one. Old commits still hold the pictures, and the repository is public | free |
| **Switch on Pages** before Step 8 is merged: Settings, Pages, Source: GitHub Actions | Yes | free for a public repository, and this one is public (search result, check first) |
| **Look at pictures** after steps 1, 3, 7 and 8, on your phone | Say if it looks wrong. A test cannot see "ugly" | your time |
| **Public upload server** | No. The builder page does the same job without a server | hosting money and care, if you do it anyway |
| **Name.** The app inside is called "slicelab", the repository "ghost-budget-sprite-kit" | Choose one before Step 12 | free |
| **Store apps** (Android key, Apple account) | Not needed for this kit | a paid account at each store (from general knowledge, check first) |
| **Repository page**: topics (there are none now; a list is in `REPO-DESCRIPTION.md`), protect `main`, delete merged branches (there are 13 branches) | Yes | free |
| **Release** after Step 12: Actions, release, Run workflow, type `1.0.0`; then read the draft and press Publish | Yes | free |

If you ever put `server.py` on the internet anyway, it first needs a real web server with HTTPS in front, limits for time and number of requests, each build in its own process that can be stopped, and a text about privacy. The Python docs say `http.server` is not for production.

## 6. Not in this plan

- **A public upload server**: more risk and cost than the builder page, for the same result. **Round shapes guessed without a top view**: tried, and the picture got noisier.
- **Light that moves while the object turns**: needs a second picture with directions and a shader. The fixed light by height is enough for pixel art.
- **The outline inside the slices**: it would give dark walls when the stack turns. Drawing it behind the stack looks right (tried).
- **Drawing extra copies between slices**: I measured it. At 1x thin parts still disappeared.
- **A real 3D version for three.js**: a 3D engine should load the `.vox` file, not a fake-3D strip.
- **The Godot web export on the public page**: it works in CI, but the small page shows the same thing without a game engine to download.
- **An image generator inside the kit**: costs money, and the origin of the pictures is less clear.
- **A drawing editor, a gallery, Unity or Unreal packages**: other tools do it well, or it needs accounts and care. Add only if people ask.

## 7. Risks

| What could go wrong | The sign |
|---|---|
| Step 2 changes old tests, and a real fault hides behind it | A changed test that the step does not name, or no red run of the round trip test on the old code |
| Picture tests differ a little on another machine | A difference of 1 or 2 px only in CI. Allow 1 px in the test from the start, never more than 2 |
| SHA-256 repositories are new on GitHub (public preview since December 2026). Actions work here today. Pages is not proven | The first deploy fails, or a checkout reports a wrong object format. Then stop, and ask before you move the site to another repository |
| The builder page depends on jsDelivr and is large (the core of Pyodide alone is 13 MB before compression) | The load button waits forever on a slow network. Show progress, and a clear sentence after 60 s |
| Pillow has another version in the browser | `builder.check.mjs` finds other pixels on a large sheet |
| A wide strip on an old phone. The kit allows 16384 px, but some phones can load only 4096 px (from general knowledge, check first) | An empty or black picture on that phone. Use a lower `--height`. The samples are at most 768 px wide |
| Memory on an old phone | The page reloads by itself during the build. Lower the pixel limit on the page |
| Somebody puts `server.py` online because it is there | An issue about "deploying the server". Keep the warning at the top of the file |
| The hero pictures turn out to be not ours | The owner cannot name the tool or the source. Delete them before Step 12, or earlier |

## 8. Research

| Source | What we learned | Read or general knowledge |
|---|---|---|
| [MagicaVoxel file format](https://raw.githubusercontent.com/ephtracy/voxel-model/master/MagicaVoxel-file-format-vox.txt) | Chunks, one byte for each coordinate, 255 colours, the palette starts at index 1, z is up | read |
| [three.js r187 VOXLoader](https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/jsm/loaders/VOXLoader.js) | Accepts version 150 and 200. It read our trial file correctly | read, and run here |
| [vox2png](https://github.com/jemisa/vox2png) | Another free tool that makes slices from `.vox`, with horizontal, vertical or square packing. So a horizontal strip is a normal format | read (its README) |
| [npm: pyodide](https://registry.npmjs.org/pyodide/latest) | Version 314.0.8, licence MPL-2.0. Its lock file names Python 3.14.2, numpy 2.4.6 and Pillow 12.2.0. The default address is `cdn.jsdelivr.net/pyodide/v<version>/full/` | read; core and numpy run here, Pillow not |
| [PyPI: numpy](https://pypi.org/pypi/numpy/2.5.5/json), [PyPI: pillow](https://pypi.org/pypi/pillow/13.0.0/json) | numpy 2.5.5 needs Python 3.12 or newer. pillow 13.0.0 needs 3.11 or newer | read |
| [npm: phaser](https://registry.npmjs.org/phaser/latest) | The newest is 4.3.0, MIT. We stay on 4.2.1 like `ghost-game-template-2d` | read; 4.2.1 run here |
| [Godot 4.7.2 sums](https://github.com/godotengine/godot/releases/download/4.7.2-stable/SHA512-SUMS.txt), [4.4.1 sums](https://github.com/godotengine/godot/releases/download/4.4.1-stable/SHA512-SUMS.txt) | Official SHA-512 sums exist for the files that CI downloads | read |
| [actions/deploy-pages](https://github.com/actions/deploy-pages) | Needs `pages: write` and `id-token: write`, and an artifact from an earlier step. The commits of all pinned actions were read with `git ls-remote`, twice | read |
| [actions/checkout change log](https://raw.githubusercontent.com/actions/checkout/v7.0.1/CHANGELOG.md) | v6.0.3: "Fix checkout init for SHA-256 repositories". The code of v7.0.1 asks GitHub for the object format | read |
| [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | A site of at most 1 GB, a soft limit of 100 GB a month | search result only, check first |
| [SHA-256 repositories on GitHub](https://securityonline.info/github-sha-256-repositories-public-preview/) | Public preview since 3 December 2026, a repository cannot be converted, Git 2.30 or newer. Nothing found about Pages | search result only, check first |
| [Python http.server](https://docs.python.org/3.13/library/http.server.html) | "Not recommended for production", only basic security checks | search result only |
| [GameMaker Sprite Editor manual](https://manual.yoyogames.com/The_Asset_Editors/Sprites.htm), [TexturePacker guide](https://www.codeandweb.com/texturepacker/tutorials/how-to-use-sprite-sheets-with-gamemaker) | A name that ends in `_stripN` is split into N frames. The Image Editor can import a strip by hand. [One forum report](https://itch.io/t/466047/issue-importing-strips-longer-than-9-frames) of trouble with more than 9 frames; it may be about an add-on | search result only, check first |
| `xvfb` and Mesa on GitHub's Linux machines | They worked in this sandbox. Whether the runner has them already must be checked in Step 1 | general knowledge, check first |
