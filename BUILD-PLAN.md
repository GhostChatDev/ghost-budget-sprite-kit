# Build plan — Ghost Budget Sprite Kit

Every step is one session and one pull request. A pull request stays under about 400 lines of
code; if a step needs more, split it and say so first. Each step names what it builds, the files
it touches, the command that proves it, and what "done" means.

The plan is in three parts: **Part A** is what already exists in this repository, **Part B** is
the path from this kit to a real game sprite pipeline, **Part C** is the rules that keep it
small, ours, and honest.

---

## Part A — Built (this repository, today)

### A0. The model — `voxel_rover.py`

- **Builds:** a dune rover as a voxel grid (11 wide x 14 long x 16 tall, 804 solid voxels) and
  its four orthographic views: top, side, front, back.
- **Proof:** `python3 build.py --scale 3` prints `model 11x14x16, 804 solid voxels`.
- **Done when:** every view is non-empty and the model has no empty slice at the roof or the
  floor (the grid is tight, not padded).

### A1. The carver — `carve.py`

- **Builds:** `carve(views)` — a voxel survives only where all four views cover it (the visual
  hull) — plus `paint`, `pack`, and four checks: `missing_voxels`, `hull_extras`, `thin_parts`,
  `count_key_pixels`.
- **Proof:** `missing 0`, `invented 39`, `thin 6`, `key pixels 0`.
- **Done when:** `missing_voxels == 0` (a dropped voxel is a real bug), the strip's width is
  exactly `count * slice_w`, and no pixel still shows the flat key colour.

### A2. The exporter — `build.py`

- **Builds:** the command that turns the model into `art/rover_strip.png` (865 bytes, 176x14),
  a 3x nearest-neighbour copy, `art/rover_views.png` (the four views in one sheet) and
  `art/rover_strip.json`, then prints every number it measured.
- **Proof:** `python3 build.py --scale 3` ends with `result PASS` and exit code 0.
- **Done when:** the JSON beside the PNG holds `count`, `slice_w`, `slice_h`, `squash`,
  `spacing`, and the checks, so a viewer never has to guess.

### A3. The rules under test — `tests/test_carve.py`

- **Builds:** 15 pytest checks: a voxel outside any view never survives, a voxel inside all four
  does, the hull is never smaller than the model, the pack tiles the strip with no gap or
  overlap, shading brightens going up, empty voxels stay fully transparent, and the key colour
  never appears.
- **Proof:** `python3 -m pytest tests -q` -> `15 passed`.
- **Done when:** every check fails if the rule it guards is broken. A check that passes on
  broken code is deleted and rewritten, never kept for the count.

### A4. The viewer — `sprite_stack.gd`, `main.gd`, `main.tscn`

- **Builds:** a Godot 4 node that reads the strip and its JSON, plans one quad per slice
  (`draw_plan()`), and draws them all with the same rotation about the slice centre, squashed
  vertically, lifted one pixel per slice. Keyboard, gamepad and touch turn it.
- **Proof:** `godot --headless --path . --script res://test_sprite_stack.gd` -> `SMOKE: PASS`.
- **Done when:** the scene loads the real strip, the plan holds exactly `count` entries whose
  source rects tile the strip end to end, and a 60-frame headless run draws with no error.

### A5. The headless test — `test_sprite_stack.gd`

- **Builds:** the check that the placement maths is right as numbers, with no screen: a slice is
  `slice_w` wide at 0 degrees, width and height swap at 90 degrees, squash 0.75 flattens the
  height, the stack is `(count-1)*spacing + slice_h*squash` tall, and the centre stays on x=0
  while it turns.
- **Proof:** `SMOKE: PASS (15 checks, 0 failed)`, exit 0.
- **Done when:** the tree's own test fails loudly with `SMOKE: FAIL` and a non-zero exit when a
  rule breaks.

---

## Part B — Next (one step per pull request)

### B1. Take a real hero from four views

- **Goal:** stop drawing the voxel model by hand and start from four pictures.
- **Builds:** `view_sheet.py` — load a four-view sheet (top, side, front, back in one row on a
  flat key colour), cut the key colour with a tolerance so a JPEG's noise does not survive, and
  return the same `dict[str, np.ndarray]` shape `voxel_rover.project()` gives today.
- **Proof:** a new pytest file loads a code-made four-view sheet and asserts four non-empty views of
  equal height and a key-colour crop that leaves no magenta rim.
- **Done when:** `python3 build.py --sheet art/courier_bot_f1_views.png` writes a strip and
  the same four checks report `missing 0`.
- **Watch out:** a picture cutter is not a carver. Keep the two apart: pictures in, views out.

### B2. Check the views before carving

- **Goal:** catch a bad sheet before it becomes a bad strip.
- **Builds:** `check_views()` — four views must be the same scale, face the same way, and share
  one height for the same feature (wheels line up in side and front). Report each problem as a
  sentence, not a score.
- **Proof:** pytest feeds it a deliberately misaligned sheet and asserts the sentence names the
  view that is wrong.
- **Done when:** a sheet whose side view is 3 px taller than its front view is refused with a
  message a person can act on.
- **Why this matters:** every bad strip from a good model came from views that agreed on nothing.

### B3. One palette

- **Goal:** four pictures from different models have four different palettes; the stack must not.
- **Builds:** `one_palette(views, n)` — reduce all four views to one shared n-colour palette, with
  the same colour for the same part across views.
- **Proof:** pytest counts distinct colours after the reduction and asserts it is at most `n`.
- **Done when:** the strip's colour count is `n` or less, and a wheel's colour is identical in
  the side and front views.
- **Watch out:** reduce the palette *before* carving, never after, or the shading pass will
  smear.

### B4. Kill the blink

- **Goal:** thin parts flash as the stack turns; the eye sees a flicker instead of a solid.
- **Builds:** a repair pass that thickens one-voxel parts only where the four views still agree,
  and reports what it refused to thicken.
- **Proof:** pytest asserts `thin_parts` falls and `hull_extras` does not grow by more than it
  did before.
- **Done when:** `thin 6` becomes `thin 0` on the rover without inventing more than the 39 voxels
  the hull already invented.
- **Rule:** never thicken a voxel the model does not support in all four views. That is a lie the
  strip will pay for later.

### B5. Ship the strip into a game

- **Goal:** the kit is only useful if a game can use it.
- **Builds:** a `SpriteStack` scene with the strip as an `@export`, a walk-and-turn character that
  plays a 3-frame idle by shifting the strip, and a controller/touch mapping in the Input Map.
- **Proof:** `godot --headless` loads the scene, prints the slice count and draws 120 frames with
  no error; a headless test asserts the idle shifts by exactly one slice and wraps.
- **Done when:** a sprite in a real scene turns under the left stick and the frame is under 16 ms
  in the headless frame-time report.
- **Watch out:** bake nothing per angle. One strip, any angle: if the viewer needs pre-rendered
  turns, the stack has stopped being a stack.

### B6. Export presets and the smoke test

- **Goal:** the kit runs where the games run.
- **Builds:** `export_presets.cfg` for Linux, Windows, macOS, Android, iOS and Web, plus a
  `tests/smoke.gd` that loads every scene in the game.
- **Proof:** `godot --headless --export-release "Linux" build/linux/kit.x86_64` exits 0 and the
  Web export loads in a browser with the strip visible.
- **Done when:** every preset exports, the Web build loads on a phone with no sideways scroll,
  and the smoke test is the first thing CI runs.
- **Note:** a texture filter of `nearest` is not optional — a linear filter turns 11 px slices
  into mush.

### B7. Turn it into a service

- **Goal:** a person with four pictures and no Python should get a strip.
- **Builds:** one small server: upload a four-view sheet, get back a zip with the strip PNG and
  its JSON. Same carver, same checks, same numbers in the answer.
- **Proof:** a test uploads `art/rover_views.png` and asserts the downloaded JSON says 16 slices
  of 11x14, and that a 4 MB upload is refused with a clear message.
- **Done when:** a bad sheet comes back as a readable sentence naming the problem, not a 500.
- **Watch out:** cap work per request, never requests per person — a burst of ordinary use must
  still succeed.

---

## Part C — The rules

1. **Numbers or it did not happen.** Every claim in this plan has a command beside it. If a
   command was not run, the step says "not checked".
2. **Never weaken a check.** A failing check means the code is wrong. `SMOKE: FAIL` is fixed in
   the game, never in the test.
3. **One number at a time.** Change a constant by 10-20%, re-run the checks, write the change in
   the log.
4. **The JSON is the contract.** Nothing downstream may guess the slice count, the slice size or
   the camera numbers.
5. **Ours only.** Our model, our names, our art, our code. Techniques can be learned; assets and
   code cannot be lifted. No upstream, no fork: every file in this repository was written here.
6. **Small files.** One concern per file, under about 250 lines. A file too long to read is a
   file that will hide its bugs.
7. **Free tools first.** The pipeline is Python and Godot, both free. A paid image model is used
   only for real art, only after the owner asks for it.

---

## Where things stand today

| Step | State | Proof it ran |
|---|---|---|
| A0 model | done | build prints `11x14x16, 804 solid voxels` |
| A1 carver | done | `missing 0`, `invented 39`, `thin 6`, `key pixels 0` |
| A2 exporter | done | `result PASS`, exit 0 |
| A3 carve tests | done | `15 passed` |
| A4 viewer | done | `SMOKE: PASS (15 checks, 0 failed)` |
| A5 viewer tests | done | same run, exit 0 |
| B1 view sheets | done | `view_sheet.py`; code-made sheets carved into strips in `tests/test_view_sheet.py` and `tests/test_sheet_build.py` (unconfirmed hero files removed before v1.0.0) |
| B2 view checks | done | `check_views.py`; `tests/test_check_views.py` (a side view 3 px too tall is refused with a sentence) |
| B3 one palette | done | `palette.py` (`one_palette(views, n)`), used by `build.py`; `tests/test_palette.py` (merged as PR #5) |
| B4 kill the blink | done | repair pass in `build.py`; `tests/test_repair.py`. The rover still builds with `thin 6`: the repair refuses voxels the four views do not all support, so `thin 0` was not reached |
| B5 in a game | done (PR #7, now PR #10) | `godot --headless --path . --script res://test_game.gd` -> `GAME: PASS (25 checks, 0 failed)`: 120 frames run, idle squeezes the body by one more slice each frame, never wraps, and slot 0 keeps the feet slice (feet stay below the head), a touch drag turns once. CI runs it since 2026-12-23 |
| B6 exports | done | all 6 presets exported (Godot 4.7.2): Linux/Windows/macOS/iOS/Web release exit 0, Android debug exit 0 (debug keystore); smoke run (`godot --headless . res://tests/smoke.tscn`) -> `SMOKE: PASS`, and fails on a deleted strip or a runtime script error (hostile-tested); web build at 390x844 and rotated 844x390: scrollWidth = innerWidth both ways, mouse drag turns the stack, 0 console errors; `exports.yml` runs the smoke test first and checks the web build at phone width in Chromium; Android is debug-signed by design (release needs the owner's keystore) |
| B7 as a service | done | `server.py` + `tests/test_server.py`: real HTTP tests upload `art/rover_views.png` and the zip's JSON says 16 slices of 11x14; a 4 MB upload is refused with a clear sentence (limit 2 MB); a picture over 4 million pixels is refused from its header before any pixel is decoded (`tests/test_server_pixels.py`, 5 tests); a misaligned sheet returns HTTP 400 with "the side view is 3 px too tall", never a 500; `tests/test_server.py` 6 passed |
| Step 12 release | done | MIT `LICENSE`, `start.py` (`--check` verified), `tools/release.py` (reproducible zip + `SHA256SUMS` + `LICENSE`/`ORIGIN.md` guards), `tests/test_release.py` (6 passed), and `checks.yml` addon unzip/load/render test on Godot 4.4.1 & 4.7.2 |

Every row above was re-run from a clean unzip of the delivered zip, not from the working folder:

```
python3 build.py        -> result PASS, exit 0   (model 11x14x16, 818 solid voxels;
                                                  strip 16 slices of 11x14 = 176x14;
                                                  thin 0, outside 492 of 526)
python3 -m pytest tests -> 144 passed, exit 0
godot --headless ... --script res://test_sprite_stack.gd
                        -> SMOKE: PASS (19 checks, 0 failed), exit 0
godot --headless ... --script res://test_game.gd
                        -> GAME: PASS (25 checks, 0 failed), exit 0
```

(Last run on 2026-12-23, in the sandbox with Godot 4.7.2. The older rows above were first
proved from a clean unzip.)

Installing the two Python packages is the only setup step: `python3 -m pip install numpy pillow`
(it was not present on the first run here, and the build stopped with
`ModuleNotFoundError: No module named 'numpy'` until it was installed).

Not checked, in any step: a real phone, a real gamepad, a real Steam or store build, and how the
stack looks in motion on a screen. The viewer has only been proved headless — nobody has opened
`main.tscn` in a window yet.
