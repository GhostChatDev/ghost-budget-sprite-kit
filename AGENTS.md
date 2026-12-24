# AGENTS.md

Rules and commands for working in Ghost Budget Sprite Kit.

## Rules
- Python uses `numpy` and `pillow` only. The web page has no build step and no `package.json`.
- New files stay small (under ~250 lines), one job each. Our own art, names and code only.
- Never weaken a check or test. If a test fails, fix the code.
- The JSON beside each strip is the contract. New fields are optional; old strips must load.
- One strip for any angle. Never store pre-turned pictures.
- Every number in docs comes from a command you ran. After changing `art/`, run `godot --headless --path . --import --quit`.
- Never build a public upload server, user accounts, a gallery, tracking, or commit a signing key.

## File map
- `voxel_rover.py` — demo voxel model (11×14×16) and its four views
- `carve.py` — visual-hull carve, paint, pack, checks
- `faces.py` — per-face painting from the view that sees each outside voxel
- `blink.py` — blink measurement for thin parts as the strip turns
- `view_sheet.py` — cut a 4-view sheet into top, side, front, back
- `check_views.py` — validate view agreement before carving
- `palette.py` — shared n-colour palette reduction before carving
- `build.py` — CLI exporter writing strip PNG + JSON
- `server.py` — local upload server (4-view sheet -> zip)
- `sprite_stack.gd` — Godot 4 viewer (`draw_plan()`, `_draw()`, idle shift)
- `character.gd`, `game.gd`, `game.tscn` — walk-and-turn character scene
- `main.gd`, `main.tscn` — demo viewer scene
- `test_sprite_stack.gd`, `test_game.gd`, `tests/` — Godot and pytest suites
- `tools/get_godot.sh` — download Godot 4 with SHA-512 verification
- `.github/workflows/` — `checks.yml` (matrix 4.4.1 & 4.7.2) and `exports.yml` (4.7.2)

## Commands
```bash
python3 -m pip install -r requirements-dev.txt
python3 build.py --scale 3
python3 build.py --sheet art/courier_bot_f1_views.png
python3 -m pytest tests -q
tools/get_godot.sh 4.4.1
tools/get_godot.sh 4.7.2 --templates
godot --headless --path . --script res://test_sprite_stack.gd
godot --headless --path . --script res://tests/stack_scale.gd
godot --headless --path . --script res://test_game.gd
godot --headless --path . res://tests/smoke.tscn
xvfb-run -a godot --path . --audio-driver Dummy --rendering-driver opengl3 --script res://tests/picture.gd
```
