# Repository description — ghost-budget-sprite-kit

## Name

`ghost-budget-sprite-kit`

## About text (short, one line, fits GitHub's About box)

> Turn four flat views of a voxel model into a sprite stack: a spin-able strip of slices, carved, weighed and drawn by our own code.

## GitHub topics

`sprite-stacking` · `pixel-art` · `godot` · `godot4` · `gamedev` · `2d-graphics` ·
`voxel` · `python` · `numpy` · `visual-hull`

## Longer description (for a store page, a post, or the top of a README elsewhere)

A tiny, dependency-light pipeline that turns four orthographic views of a small voxel model into a
sprite stack — a strip of thin slices a 2D game draws bottom to top and spins, so a flat sprite
becomes a solid object you can turn.

It is not a 3D engine and it does not want to be. Fourteen slices of 11x14 pixels is enough for a
rover with a roof, a hull and four wheels, and the whole viewer is one draw loop that runs on a
phone, a desktop or a Steam Deck. The pipeline writes a strip PNG plus a JSON sidecar that holds
the exact numbers the viewer needs, and it measures itself on every build: voxels the views
dropped (must be zero), voxels the hull invented (the honest limit of four look directions),
one-voxel-wide parts that blink as the stack turns, and any pixels still showing the flat cut-out
colour (must be zero).

Built from scratch: the model, the carver, the strip format and the renderer are ours. No
upstream, no fork, no copied assets.

## Elevator version (for a chat message or a forum post)

> A sprite stack is the cheapest 3D object you can put in a 2D game. This kit takes four flat
> views of a voxel model, carves them back into a solid, packs it into one strip of slices, and
> spins it in Godot or a 2D canvas — with a one-command launcher (`start.py`), reproducible release
> zips (`tools/release.py`), and checks that say how much it made up.

## Licence

MIT License (`LICENSE`). Art provenance is tracked in `art/ORIGIN.md`.

## Quick start

```bash
python3 start.py
```

## How to set the repository up

Create the repository **empty**: no README, no `.gitignore`, no licence, no template. Then:

```bash
git init ghost-budget-sprite-kit
cd ghost-budget-sprite-kit
# copy the files from this folder into it
git add -A
git commit -m "Ghost Budget Sprite Kit: voxel model, visual-hull carver, strip packer and a Godot 4 viewer"
git branch -M main
git remote add origin git@github.com:<your-account>/ghost-budget-sprite-kit.git
git push -u origin main
```

`git remote -v` should show only `origin`. No `upstream` is ever added: this repository is not a
fork of anything.

Then paste the About text above into **Settings → About**, and the topics into the same box.
