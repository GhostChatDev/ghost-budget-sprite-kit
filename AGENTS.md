# AGENTS.md

Rules and commands for working in Comet Kit.

## Rules
- Python uses `numpy` and `pillow` only. The web page has no build step and no `package.json`.
- New files stay small (under ~250 lines), one job each. Our own art, names and code only. One exception the owner chose (2026-12-31): the human body, head, hair and clothes are made from MakeHuman's CC0 assets (the People studio and the New face page). A second exception of the owner (2026-12-31): the engine in `mech/engine/` for exact machine parts. A third exception of the owner (2027-01-02): a free voice model made by others (Kokoro, Apache 2.0) for the natural voices of Text to speech; its files lie on the branch `voice-1`, which must never be deleted. The same for Speech to text (asked for by the owner on 2027-01-02): the free models Whisper tiny and Silero VAD (MIT), on the branch `listener-1` of Ghost Auto Edit, never to be deleted.
- The makers of the characters (the woman of the People page, the wanderer, the sculpted people, the 2D pixel people), their guides and their tests live in the owner's private repository (the owner's choice, 2027-01-01). Never put a maker or a guide on how they are made in here: only the finished files. To change such a character, make it there and bring the finished file.
- Never weaken a check or test. If a test fails, fix the code.
- The JSON beside each strip is the contract. New fields are optional; old strips must load.
- One strip for any angle. Never store pre-turned pictures.
- Every number in docs comes from a command you ran. After changing `art/`, run `godot --headless --path . --import --quit`.
- Never build a public upload server, user accounts or tracking, and never commit a signing key.
- Never build a place where strangers upload. The gallery shows only our own templates.
- Free in this repository: the farm set and the 50 templates made from words (`templates/wishes/`, the owner made them free on 2026-12-27). Any other template pack never goes into this repository: packs are for members.

## File map
- `ROADMAP.md` — where the studio goes, step by step, and what is live, built or only tried
- `site/tools-list.js` — the one list of everything that makes something; the create page, the MCP server and `studio.mjs` read it, and `tests/tools_list.test.mjs` goes red when a maker is missing
- `site/create.html`, `create.js`, `create.css`, `create-comet.css`, `site/create/` — one box for every tool: `comet.js` the flying logo and its 0 to 100, `agent.js` the steps (plan, make, measure, look, correct), `facts.js` the plan judged by code, `make-*.js` the door to each maker and what it measures, `openrouter.js` the person's own key and limit, `closed-code.js` and `closed.html` JavaScript shut in, `examples.js` ready ideas; `make-song.js` listens to a song, `make-sheet.js` and `make-sprites.js` with `cast-wears.js` (what each pixel person wears), `indexed.js`, `sheet-show.js`, `sheet-pack.js` the sheets, `make-background.js` with `layers.js` (the seam), `layers-show.js`, `background-pack.js`, `unzip.js` the backgrounds, `python-worker.js` Python inside the page for them; `make-house.js` houses, things and places: `retint.js` new colours in a ready file, `palette.js` colours as a small picture (Godot ignores those on points), `solid-facts.js` what floats, `model-pack.js` a still model for Godot (tests: `tests/create_house.test.mjs`, `create_house_browser.test.mjs`, `create_python_browser.test.mjs`; the others: `tests/create_song_sheet.test.mjs`, `create_background.test.mjs`, `create_media_browser.test.mjs`); the people: `make-hero.js`, `make-people.js`, `make-painted.js`, `make-person.js` with `person-more.js` (jump, hurt, fall, cheer), `moving-file.js` and `moving-facts.js` measure a finished GLB with its moves, `wears.js` what each hero wears and holds, `tuned.js` changes pace and size in it, `moving-view.js` and `painted-show.js` show it (tests: `tests/create_hero.test.mjs`, `create_people.test.mjs`, `create_people_browser.test.mjs`); the small game from one sentence: `several.js` the list and each thing by its own tool, `make-game.js` the door, `game-rules.js` styles, roles and colours, `game-world.js` where everything stands, the light and the sky, `game-pack.js` with `game-gd.js` and `game-gd-scene.js` the Godot project, `game-show.js` the same world on the page, `godot-run.js` opens it in Godot on a computer, `game-guide.js`, `games/` the ready one (tests: `tests/create_game.test.mjs`, `create_game_browser.test.mjs`); `mcp/tools_create.mjs` the same steps for an AI app
- `docs/CREATE-PLAN.md` — the plan for `site/create.html`, one box for every tool: the owner's words, what is finished, open and learned
- `site/facet/`, `site/library.html` — the main look for 3D people: low poly, flat planes, brush paint (`facet/brush.js`); `facet/cast.js` lists the character library; `cast-martial.js` with `martial-street.js`, `martial-school.js` and `martial-kit.js` (collars, sashes, fan, staff) the eight martial artists (`tests/facet_cast_martial.test.mjs`)
- `site/facet/person-*.js`, `cast-made.js` — any low poly person from one JSON recipe (`kind: person`): `person-words.js` every word there is, `person-recipe.js` reads, `person-body.js` the measures of woman, man and child, `person-clothes.js`, `person-things.js`, `person-make.js` builds, `person-guide.js` the instruction for an AI; `mcp/tools_person.mjs` the tool `make_person`. Tests: `tests/facet_person.test.mjs`, `tests/facet_boots.test.mjs` (trousers stay inside the boots), `tests/person_godot.test.mjs` (the whole library in Godot, with `low_poly_check.gd`)
- `site/ai-box.js` — "Design with your AI": the same box in every studio, no key and no server; `ai-guides.js` what an AI may design in Sprite Studio, Painted people and the hero pages, `ai-hero.js` the box of Make, Moves and Workshop (`tests/ai_box.test.mjs`)
- `site/facet/cast-painted.js`, `site/assets/painted/` — the painted fighters of the character library: finished GLB files (bones, nine moves, painted picture) with a little picture each, and for some a lighter `<id>-phone.glb` that the library page saves on request; their makers are in the owner's private repository (`tests/painted_library.test.mjs`, with `painted_check.gd`)
- `site/world.html`, `world.js`, `world.css`, `world-view.js`, `site/assets/world/` — Scenes and items: painted scenes, their pieces and things to hold, listed in `assets/world/index.json`; look round, evening light, put a fighter in, save (the same test)
- `site/facet/moves-fight.js` — six fighting moves for every low poly person: guard (goes round), jab, cross, kick, block, hit; feet and hands are set to places, so standing feet do not slide (`tests/facet_fight.test.mjs`)
- `site/smooth/` — the moves and the GLB writer that `site/facet/` borrows
- `site/smooth-people.js`, `site/assets/smooth-people/` — the second look of the character library, Smooth, hidden from visitors (the owner, 2027-01-01) and kept as a model for better low poly people; only `library.html?look=smooth` opens it: one finished GLB (bones, moves, paint and relief inside) and one little picture for each id in `facet/cast.js`; `tests/smooth_people.test.mjs`
- `site/wanderer.html`, `wanderer.js`, `glb-read.js` (reads a GLB of our own writer), `assets/likeness/wanderer.glb` — the page of the wanderer, on the stage of the library (`library-view.js`).
- `painted/people/` — painted people, stroke by stroke in the browser: `brush.js` the ink-and-paint brush, `stack.js` pieces with a fixed seed each and the picture, `walker*.js` the first figure, `recipe.js` a short text, `bones.js` the joints, `person.js` the text becomes a figure from `limbs`, `clothes`, `face`, `hair`, `hats`, `items` and `tones` (three tones from one colour), `five.js` five ready recipes. `node tools/paint_people.cjs OUT_FOLDER baker ninja` or a recipe `.txt` saves the pictures to judge them by; `tests/painted_people.test.mjs` needs Playwright `moves.js` stand, walk and the list of moves, `actions.js` run, strike, hit and wave, `pose.js` the limbs and their limits, `warp.js` carries the strokes along with a moving form (tests: `tests/painted_moves.test.mjs`). `shoes.js` shoes and boots, `more.js` five more people, `pixels.js` a painting becomes pixel art, `sheet.js` all moves on one sheet with its JSON for `sheet_sprite.gd`, `painter.js` the same in a worker. `touch.js` paint put on by hand: `paint:` lines of the recipe, kept per form and carried through every move; `hand.js` the standing picture while painting (only the touched piece is painted anew)
- `site/painted.html`, `painted.js`, `painted-words.js` (a sentence changes the recipe), `painted-panel.js` (the same by tapping), `painted-crew.js` (the workers), `painted-stage.js`, `painted-colours.js`, `painted-brush.js` (painting by hand: brush, fill, both sides; `tests/painted_hand.test.mjs`) — the page Painted people; on the site (`tests/painted_page.test.mjs`, which also walks the sheet in Godot with `tests/test_painted_sheet.gd`)
- `voxel_rover.py` — demo voxel model (11×14×16) and its four views
- `carve.py` — visual-hull carve, paint, pack, checks
- `align.py` — keep animation frames on one anchor; find how much a sheet was enlarged
- `faces.py` — per-face painting from the view that sees each outside voxel
- `blink.py` — blink measurement for thin parts as the strip turns
- `view_sheet.py` — cut a 4-view sheet into top, side, front, back
- `check_views.py` — validate view agreement before carving
- `palette.py` — shared n-colour palette reduction before carving
- `build.py` — CLI exporter writing strip PNG + JSON
- `recipe.py`, `recipe_rules.py`, `recipe_shapes.py` — recipe JSON -> voxels -> strip, no carving; guide in `RECIPES.md`
- `light.py` — the light strip beside a recipe strip: open sides and footprint
- `lit_stack.gd`, `lit_stack.gdshader`, `site/lit.js`, `site/lit-pixels.js` — draw a lit strip; Godot and web do the same sums
- `site/index.html`, `home.css` — the home page: a game scene made of our own things, each a door, then every tool in three groups. The box sends its words to Make (`make.html?say=...`); `home.js` only remembers them on this device. Its pictures in `site/assets/home/` are finished files. Tests: `tests/home-page.test.mjs` (the last one needs Playwright)
- `site/gallery.html`, `gallery.js`, `gallery.json` — pictures of all things; a tap shows one turning
- `templates/` — the farm things: recipe, prompt, changes, pictures; `index.json` lists them. `templates/wishes/` — 50 templates made from words
- `farm.gd`, `farm.tscn`, `site/farm.html`, `site/farm.js` — the farm scene, both from `art/farm.json`; `site/farm-walk.js` — where the robot can walk and the way there
- `site/recipe-voxels.js`, `recipe-frames.js`, `recipe-light.js`, `recipe-export.js` — `recipe.py` and `light.py` in JavaScript, for pages and the AI tools. Change both or neither: `tests/same_answers.*` holds them together
- `cad/` — smooth 3D solids, STL, GLB and print checks from a recipe
- `audio/` — sound and music made by math
- `voice/` — text to speech: `voices.mjs` every voice, `talk.mjs` a long text to one sound (pieces, pauses, several voices, WAV, subtitles), `math/` our own voice made by math, `natural/` the free model (`files.mjs` its files and checksums, `reader.mjs` words to its sounds, `model.mjs` lets it speak), `worker.mjs` beside the page, `node.mjs` in Node, `natural/moods.mjs` the nine feelings of the natural voices and which words call them (auto), `pitch.mjs` and `shape.mjs` bend the melody, `mp3.mjs` with `mp3-tables.mjs` our MP3 maker, `formats.mjs` MP3, WAV and OGG, `fetch.mjs` and `keep.mjs` get the model files, `LICENCES.md`. Page `site/voice.html` (`voice.js`, `voice.css`, samples in `assets/voices/`), AI tool `mcp/tools_voice.mjs`. Tests: `tests/voice.test.mjs`, `tests/voice_feelings.test.mjs`, `tests/voice_browser.test.mjs`
- `listen/` — speech to text: `whisper.mjs` with `mel`, `speech`, `tokens`, `align` (from Ghost Auto Edit; change both or neither), `captions.mjs` words to lines, SRT, VTT and text, `wav.mjs` reads a WAV and changes its rate, `files.mjs`, `open.mjs`, `worker.mjs`, `node.mjs`. Page `site/transcript.html`
- `clean/` — the sound cleaner, our own math: `noise.mjs`, `pauses.mjs`, `loud.mjs`, `change.mjs` (another voice), `clean.mjs` all in order. Page `site/clean.html`. Both pages take a sound in with `site/sound-in.js`; both AI tools are in `mcp/tools_sound_in.mjs`. Tests: `tests/sound_in.test.mjs`, `tests/sound_in_browser.test.mjs`
- `mcp/` — local tools for an AI (no network)
- `mcp/own_tools.mjs` — the socket for tools outside this repository: `COMET_OWN_TOOLS` names a folder with a `door.mjs`. The crusher, the picture maker (`make_from_picture`), the detailed bust and the Blender makers of things live in the owner's private repository and come in this way; never bring them back in here (`tests/own_tools.test.mjs`)
- `studio.mjs` — the same tools from a terminal, one command each
- `site/lit-still.js`, `recipe-change.js` — still pictures and direction sheets without a canvas; change one part
- `tools/measure_wishes.mjs`, `wishes.txt` — 50 wishes through your own AI, pictures for a person to score
- `mech/words.mjs`, `words-parts.mjs`, `tools/make_part.mjs` — a machine part from a sentence: reads the words, draws the kind, writes STEP, STL, GLB
- `mech/` — machine parts in millimetres: part recipe -> STEP, STL, GLB, report; guide in `mech/GUIDE.md`; page `site/parts.html`. `exact-*.mjs` is the exact maker: `exact-shapes`, `exact-more` (loft, sweep, text), `exact-thread`, `exact-gear` (true involutes), `exact-edges` (edges by name), `exact-build`, `exact-files` (net, STEP, measures); `engine.mjs` loads it, `letters.mjs` our letters. `shapes.mjs`, `build.mjs` and `step.mjs` hold the old maker of small flats, the fallback (`tests/mech_exact.test.mjs`). Measuring (`mcp/tools_measure.mjs`, `tests/mech_measure.test.mjs`): `features` names every hole, face and edge, `measure` and `wall` the numbers, `change` one thing, `compare` two versions, `fit` two parts
- `mech/library.mjs` standard screws, nuts, washers, bearings; `mech/made.mjs` can it be printed, milled, cut; `mech/import.mjs` a STEP file as the beginning of a part
- `mech/engine/` — replicad and OpenCascade, not ours, LGPL-2.1 and MIT, kept unchanged with their licences; 23 MB, loaded only when a part is made
- `site/photo3d.html`, `photo3d.js` — the page Photo to 3D: `photo3d-cut.js` cuts the figure out (white clothes on white, gaps, floor shadow, torn or whole), `photo3d-depth.js` how deep each place is (round, without steps; arms beside the body), `photo3d-thin.js` a sword gets two blocks or is left out and said, `photo3d-build.js` makes the blocks, the model and the GLB, `photo3d-skin.js` the texture (the picture itself, calm colours where nobody looked), `photo3d-sheets.js` lays the model flat for it. Test pictures from `tools/photo_figure.cjs`
- `mcp/read_picture.mjs`, `jpeg.mjs` — a PNG or JPEG becomes dots, in Node without any library
- `site/clay-*.mjs`, `fill.mjs` — the clay look of a hero, the same code on the page and in Node: soft form, light net, marks of hands, pictures, one skin on bones, hands with fingers, cloth and robes that swing, GLB. `clay-worker.js` kneads beside the page, `clay-stage.js` and `clay-mesh.mjs` show it on Make and Moves. `clay/` holds the guide (`clay/GUIDE.md`) and the maker for `make_hero` with `look: clay`; tests: `tests/clay*.test.mjs`
- `pixel/` — 2D pixel art: pixel recipe -> sheet PNG and JSON; guide in `pixel/GUIDE.md`; page `site/pixel.html`
- `tools/paint_to_pixel.py` — painted pictures of a figure to pixel art with one set of colours
- `pixel/people/sprites-new/` — the finished sheets of our 2D pixel people, 192 dots tall; `tests/test_people_sheets.gd` plays them in Godot, `tests/test_people_sheets.py` reads their colours
- `site/sprite-studio.html`, `sprite-studio.js`, `sprite-colours.js` (new colours for a sheet), `sprite-pack.js` (a small Godot game) — the Sprite Studio (`tests/sprite_studio.test.mjs`)
- `site/turn-sheet.js` — a 3D recipe -> 4 or 8 direction sheet; `sheet_sprite.gd` plays either sheet in Godot
- `site/recipe-rules.js` — the recipe rules in JavaScript (`mcp/validate.mjs` passes them on)
- `site/studio.html`, `studio.js`, `pack.js`, `zip.js`, `png.js`, `pack/` — the studio and its packs: one ZIP that opens in Godot
- `site/studio-find.js` — plain words to the closest ready thing (no AI); `studio-hero.js` — the Studio's walking hero and its pack files
- `site/workshop.html`, `workshop*.js`, `part-groups.js`, `explode*.js`, `part-swap.js`, `viewer-fit.mjs` — a hero split into parts, pulled apart, swapped, coloured and saved (`tests/workshop_check.cjs`)
- `site/hero-stage.css`, `stage-touch.js`, `hero-store.js`, `hero-engine.js` — the header and 3D stage of the hero pages, their gestures, and the one saved hero (`tests/hero_browser.test.mjs` needs Playwright)
- `site/plain-name.js` — every name a person types that becomes a file, folder or Godot name goes through it: whole letters, no names Windows keeps for itself
- `tests/break_*.test.mjs`, `tests/test_server_guard.py`, `tests/test_sheet_frames.py` — rude input that once broke something: odd names, torn pictures, broken plans and recipes, an AI that fails half way, fast hands on the pages, parts asked in odd words. A new fault found by breaking gets its test there
- `site/hero-words.js` — what typed words mean on every hero page: spelling slips, colours on the thing they name, no and without, and which words were left out; `hero-borrow.js` puts another hero's thing on ("pirate hat")
- `site/make.html`, `make.js`, `hero-history.js`, `hero-save.js` — Make: words or pictures change the hero; Save gives GLB, picture, sheet, Godot project (`hero-game-gd.js` is its main.gd; `hero-scene-gd.js` the main.gd of the 3D walk scene); `assets/heroes/` holds the little pictures
- `site/looks.js`, `block-*.js`, `look-build.js`, `voxels.js` — a workshop hero drawn as blocks or voxels; `block-grip.js` closes the hand round what it holds (`tests/block_grip.test.mjs`); `cast.js` — the eight ready heroes; `rig.js`, `workshop-moves.js` — idle, walk, strike; `moves-more.js` — the table of all eight moves; `hero-sheet.js` — any move drawn to a PNG and JSON sheet; `character.html`, `moves.js` — the Moves page; `workshop-pictures.js`, `workspace.js` — the workshop swap pictures and tool bar
- `site/figure.js`, `figure-*.js` — the styles beside Clay with a body of their own (Pixelated, Round, Low poly, 3D, Anime): `figure-builds.js` the joints and sizes of each, `figure-mesh.js` rings, sheets, tubes and plates, then `face`, `hair`, `hats`, `clothes` (with `tailor`) and `held`; `look-paint.js` draws pixels and anime ink; `brick-look.js` — Bricks; `block-more.js` — the ten further heroes (viking to grandma), numbered in `block-kinds.js`
- `site/brush-paint.mjs`, `brush-cut.mjs`, `brush-view.mjs`, `brush-panel.js` — the paintbrush of Make and Moves: what is kept with the hero, the paint cut into the shape (so pictures, sheets and game files have it), the 3D window, the buttons
- `site/moves-borrowed.js` (its data `moves-borrowed-data.js`, `turns.js`) — seventeen more moves from the free mesh2motion library (CC0), for the Moves page and `make_hero` with `moves: all`. `tools/borrow_moves.mjs` writes the data from a clone of that library: `clear_arms.mjs` keeps the arms out of a stocky body, `plant_feet.mjs` puts the feet where they belong
- `site/hero-model.mjs`, `model-glb.mjs`, `flat-faces.mjs`, `held-up.mjs` — built hero parts to a GLB with every move, the same code on the page and in Node
- `mcp/tools_hero.mjs`, `hero_make.mjs` — make_hero, list_heroes, change_hero; a new kind of hero is one more maker in `tools_hero.mjs`
- `tools/make_models.mjs` (with `model_glb.mjs` — the Node door to `site/model-glb.mjs` — `model_picture.mjs`, `remi_moves.mjs` for Remi's adventure) — writes `models/`, the ready game models shown on `site/models.html`. Run it after changing how a hero is drawn
- `backdrop/` — 2D game backgrounds in layers that repeat sideways, with moving particles (numpy and pillow only); guide in `backdrop/GUIDE.md`; `things/sky.py` holds the moods and skies; page `site/backgrounds.html`, its pictures written by `backdrop/web_page.py` (test: `tests/test_backdrop.py`)
- `things/` — the recipes of our furniture, houses, trees and places, and `sky.py`; the create page reads their names and colours, `backdrop/` the skies. Page `site/things.html` (`things.js`, `things-view.js`) with finished pictures and models in `site/things/`. They are built in the owner's private repository: never bring the makers back in here
- `server.py` — local upload server (4-view sheet -> zip)
- `sprite_stack.gd` — Godot 4 viewer (`draw_plan()`, `_draw()`, idle shift)
- `character.gd`, `game.gd`, `game.tscn` — walk-and-turn character scene
- `main.gd`, `main.tscn` — demo viewer scene
- `test_sprite_stack.gd`, `test_game.gd`, `tests/` — Godot and pytest suites
- `tools/get_godot.sh` — download Godot 4 with SHA-512 verification
- `tools/make_site.py`, `tools/release.py` — the web pages in `dist/site`, and the release zip
- `vercel.json` — the same pages for Vercel (`docs/vercel.md`, `tests/test_vercel.py`)
- `.github/workflows/` — `checks.yml` (matrix 4.4.1 & 4.7.2), `exports.yml` (4.7.2), `pages.yml` (builds and publishes the site on pushes to main) and `ghost-screenshots.yml` (screenshots of the pages).

## Requirements
- Python 3.12 or newer, and Godot 4.4.1 or newer. CI runs Godot 4.4.1 and 4.7.2.
- Node 22, as CI does. On Node 24 the makers still run, but the GLB golden hashes in `tests/golden.json` no longer match.
- The full checks (`checks.yml`, `exports.yml`) run for a pull request that is no longer a draft, once a week on main, and by hand with "Run workflow", not for every push. Keep a pull request a draft until it is finished. A pull request that only changes notes starts only "shots". Never merge on red.

## Commands
```bash
python3 -m pip install -r requirements-dev.txt
python3 build.py --scale 3
python3 recipe.py my_barn.json --out art/my_barn_strip.png
python3 build.py --sheet art/courier_bot_f1_views.png
python3 -m pytest tests -q
node --test tests/*.test.mjs
tools/get_godot.sh 4.4.1
tools/get_godot.sh 4.7.2 --templates
godot --headless --path . --script res://test_sprite_stack.gd
godot --headless --path . --script res://tests/stack_scale.gd
godot --headless --path . --script res://test_game.gd
godot --headless --path . --script res://tests/test_lit.gd
godot --headless --path . res://tests/smoke.tscn
GODOT=$(which godot) node tests/same_look.cjs
xvfb-run -a godot --path . --audio-driver Dummy --rendering-driver opengl3 --script res://tests/picture.gd
python3 tools/make_site.py && node tests/web_pages_check.cjs
```
