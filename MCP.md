# Comet Kit MCP: let your AI make 3D things, sprites and sounds on your computer

`comet-kit` is a small local server that connects an AI app (Claude Desktop, Claude Code, Cursor, VS Code) to Comet Kit's own makers. You type a sentence, the AI writes a recipe, and our code checks it and makes the file on your computer.

What it can make:
- Moving 3D heroes from plain words ("red ninja"), for Godot or Remi's 3D adventure, or as a 2D sheet of every move.
- Machine parts in millimetres (brackets, spacers, gears, boxes) as `.step` for CAD programs and machine shops, plus `.stl` and `.glb`, with size, weight and print warnings.
- 2D pixel art: items, icons, ground tiles and characters with walk frames, and 4 or 8 direction sprite sheets of any 3D thing.
- Printable 3D models as `.stl` (one solid in millimetres) and `.glb` (with colours), plus a preview picture.
- Sprite strips as `.png` with the matching `.json` metadata our sprite viewer reads.
- Game sound effects, synthwave and chiptune songs as 44.1 kHz stereo 16-bit `.wav` files.

Your files stay on your computer. Nothing is uploaded. There are no accounts. Two tools use the network, once each, to fetch a free model and check it: `make_voice` (110 MB) and `make_transcript` (64 MB, or 49 MB after the voices). Your words and sounds are never sent. You only need Node 22 installed; you do not run `npm install`.

## 1. Set up once (2 minutes)

1. Check Node is 22. Open a terminal and run `node -v`. It should print `v22` and two more numbers. Newer Node versions such as 24 may run the server, but the repository's tests are checked on Node 22 only: on Node 24 the GLB golden-hash check fails. If not, install the LTS version from https://nodejs.org.
2. Find the full path to this repository folder on your computer. For example `/Users/paul/Comet-Kit` (macOS/Linux) or `C:\Users\Paul\Comet-Kit` (Windows). Use the full path, never `~`.
3. Pick the ONE folder where generated files should go, for example `/Users/paul/comet-kit-files`. The server creates it if it does not exist. If you leave `--out` off, files go to a `comet-kit-output` folder next to where the AI app was started.

In the examples below, replace `/FULL/PATH/TO/Comet-Kit` and `/PATH/TO/comet-kit-files` with your two real paths. Keep forward slashes `/` in the JSON blocks, even on Windows (`C:/Users/Paul/...` works).

## 2. Add it to your AI app

### Claude Code

One command in the terminal:

```bash
claude mcp add comet-kit -- node /FULL/PATH/TO/Comet-Kit/mcp/server.mjs --out /PATH/TO/comet-kit-files
```

Or save this as `.mcp.json` in your project folder:

```json
{
  "mcpServers": {
    "comet-kit": {
      "command": "node",
      "args": ["/FULL/PATH/TO/Comet-Kit/mcp/server.mjs", "--out", "/PATH/TO/comet-kit-files"]
    }
  }
}
```

### Claude Desktop

Open Claude Desktop, then Settings -> Developer -> Edit Config. That opens the config file:
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Add `comet-kit` inside `mcpServers` (keep any other servers already there):

```json
{
  "mcpServers": {
    "comet-kit": {
      "command": "node",
      "args": ["/FULL/PATH/TO/Comet-Kit/mcp/server.mjs", "--out", "/PATH/TO/comet-kit-files"]
    }
  }
}
```

Save the file and quit Claude Desktop fully (Cmd+Q on Mac, right-click tray icon -> Quit on Windows), then open it again.

### Cursor

Open Settings -> Cursor Settings -> Tools & MCP -> New MCP Server, or edit `~/.cursor/mcp.json` (project override: `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "comet-kit": {
      "command": "node",
      "args": ["/FULL/PATH/TO/Comet-Kit/mcp/server.mjs", "--out", "/PATH/TO/comet-kit-files"]
    }
  }
}
```

Make sure the switch next to `comet-kit` is on.

### VS Code

Create a file called `.vscode/mcp.json` in your project folder (or run the command `MCP: Open User Configuration` from the Command Palette for all projects):

```json
{
  "servers": {
    "comet-kit": {
      "type": "stdio",
      "command": "node",
      "args": ["/FULL/PATH/TO/Comet-Kit/mcp/server.mjs", "--out", "/PATH/TO/comet-kit-files"]
    }
  }
}
```

Save, then click Start above the server in the file (or run `MCP: List Servers` from the Command Palette and start `comet-kit`). Open Copilot Chat in Agent mode and check that the 29 tools are ticked.

## 3. What the 29 tools do

| Tool | What it makes | Files saved |
|---|---|---|
| `make_hero` | A moving block or voxel hero from plain words; says first, in `note`, each word that is not on the hero | `.glb` or a sheet, `_hero.json` (the picture comes back in the answer) |
| `list_heroes` | The ready heroes, the parts that can be swapped, the colours | none |
| `change_hero` | Swaps parts or colours of a hero, or its look, game or height, and makes it again | as `make_hero` |
| `list_tools` | Everything Comet Kit can make and where it runs; with one tool named, how to write its plan and recipe | none |
| `check_plan` | Builds a recipe and measures every line of the plan against the finished thing | none |
| `make_game` | A small 3D game from one recipe that holds every thing in it: somebody who walks, things, animals, a sky, a song; says what was measured | `.zip`, a Godot project |
| `list_templates` | Shows the 14 3D, 50 made-from-words, 24 sound and 8 song templates, one short line each | none |
| `get_template` | Gives one template's recipe and full prompt (works with 3D, sound and song ids) | none |
| `check_recipe` | Checks a recipe before making it; returns one sentence on mistakes | none |
| `get_guide` | The recipe rules and how to make a thing look good | none |
| `look` | Shows the AI its thing from all sides, lit, by day or night | none |
| `change_part` | Changes one named part of a 3D or pixel recipe and leaves the rest | none |
| `make_3d` | Smooth printable model from a 3D recipe | `.stl`, `.glb`, preview `.png` |
| `make_sprite` | Sprite strip from a 3D/sprite recipe, with every frame and its light | strip `.png`, light `.png`, `.json` (the AI is shown a preview, no file) |
| `make_part` | Exact machine part in millimetres from a part recipe, with its measured size, volume and holes | `.step`, `.stl`, `.glb`, preview `.png` |
| `inspect` | Every hole, post, round edge, face and edge of a machine part, by name, with its size and place | none |
| `measure` | Size, volume, weight and thinnest wall of a machine part, or the distance and angle between two named things | none |
| `change_feature` | Changes one thing of a machine part, such as "make hole 2 6 mm", and shows that the rest stayed | none |
| `compare` | What changed between two versions of a machine part, also in added and removed material | none |
| `fit` | Two machine parts together: touching, overlapping or apart, and the play of each pin in its hole | none |
| `library` | Screws, nuts, washers and ball bearings by standard size, with the source named | none |
| `can_it_be_made` | Whether a machine part can be 3D printed, milled or cut from sheet metal, and what was not checked | none |
| `open_step` | Opens a STEP file from the output folder, names its holes, and lets your AI go on working with it | none |
| `make_person` | A low poly person in clothes, on bones, with idle, walk, strike and the fighting moves guard, jab, cross, kick, block and hit | `.glb`, `_person.json` (the AI is shown a preview, no file) |
| `make_pixel` | 2D pixel art from a pixel recipe | sheet `.png`, `.json` |
| `make_sheet` | A 3D thing seen from 4 or 8 directions | sheet `.png`, `.json` |
| `make_pack` | Several of any kind in one ZIP that opens as a Godot project | `.zip` |
| `make_sound` | Sound effect from a sound recipe | `.wav` |
| `make_voice` | English words spoken by one of 25 voices with nine feelings, also several in one dialogue | `.wav` or `.mp3`, `.srt` |
| `make_transcript` | What is said in a recording (a WAV in the output folder), in 99 languages | `.txt`, `.srt`, `.vtt` |
| `make_clean_sound` | A recording without noise and long pauses, evenly loud, or in another voice | `.wav` or `.mp3` |
| `make_song` | Synthwave or chiptune song or seamless loop (4-45 seconds) | `.wav` |

`list_templates` gives `id | name | group` for each template. `get_template` gives one with `id`, `name`, `group`, `prompt` and `recipe`; for a 3D one (`group` is `"3d"`) you can pass the recipe straight to `make_3d` or `make_sprite`.

A good AI works in a loop: it writes a recipe, checks it, looks at the picture, changes the weak part and looks again. If yours stops after the first try, say: "look at it from all sides and make it better".

Your own tools: a folder outside Comet Kit with a `door.mjs` (see the head of `mcp/own_tools.mjs`) is taken in when `COMET_OWN_TOOLS` names it. Its code runs on your computer, so name only a folder you trust. With `off`, or without the name, there are none.

Safety rules built in: the AI can never pick a file path (everything lands inside your chosen folder, or with `--project` in a folder of your game), input size is capped at 64 KB, and every call runs in a separate worker that is stopped after 30 seconds, or later for the tools that need longer. A program that sends a `progressToken` gets a sign of life every 10 seconds.

## From a terminal (Ghost Code)

An agent with a terminal and no MCP uses the same tools, one command at a time. Nothing to set up.

```bash
node /FULL/PATH/TO/Comet-Kit/studio.mjs                     # the tools, one line each
node /FULL/PATH/TO/Comet-Kit/studio.mjs help make_sound     # its inputs, and an example that runs when pasted
node /FULL/PATH/TO/Comet-Kit/studio.mjs make_sound '{"recipe":{"kind":"coin"}}' --out art
node /FULL/PATH/TO/Comet-Kit/studio.mjs make_3d @args.json  # a long input from a file
```

- Files go to `--out FOLDER`, else to `comet-kit-output` in the folder you are in.
- Pictures are saved and their path is printed.
- An answer over about 5,500 letters is cut at a line end; the whole of it goes to a file in the same folder, and its path is said.
- Exit code 0 is good. Exit code 1 comes with one plain sentence on what was wrong.

## Straight into your game

Point Comet Kit at the game's Godot project (the folder with `project.godot`), then every `make_*` tool can write into it:

```bash
node /FULL/PATH/TO/Comet-Kit/studio.mjs make_pixel @frog.json --project /PATH/TO/game
```

For an MCP app, add `"--project", "/PATH/TO/game"` to the server's `args`.

- `into` is a folder in the game, such as `art` or `sound`. `as` is the plain file name, such as `frog`. Give both. Use English letters, numbers, `-` and `_`; names Windows keeps for itself, such as `con`, are refused.
- The answer names the `res://` path of each file.
- A remake with the same name replaces the file, but only one Comet Kit wrote itself and nobody changed since. Your own or changed file is kept, nothing is written, and the answer says so. The record is in `.comet-kit/` in the game; keep it with the game.
- Nothing is written outside the project.
- A pixel sheet (`make_pixel`, `make_sheet`) also gets `NAME.tres`, a Godot SpriteFrames: one animation for each view and clip. `idle`, `walk` and `run` loop, the others play once; the answer lists the looping ones in `loops`. For a part that should keep turning, such as a windmill's sails, turn loop on for its animation in Godot. For pixel art set `texture_filter` to Nearest.
- `make_sprite` writes its strip for `sprite_stack.gd`, and also `NAME_views.png` and `NAME.tres` with the thing seen from four sides.
- A preview picture stays in the `--out` folder.

## Heroes

```bash
node /FULL/PATH/TO/Comet-Kit/studio.mjs make_hero '{"words":"red ninja","for":"remi-adventure","into":"art","as":"ninja"}' --project /PATH/TO/game
node /FULL/PATH/TO/Comet-Kit/studio.mjs change_hero '{"into":"art","as":"ninja","colours":{"main":"green"},"swap":{"headwear":"wizard"}}' --project /PATH/TO/game
```

- `words`: plain English. The answer says what was understood and names each word that was not used. A thing can be another hero's, such as `knight with a wizard hat`.
- `look`: `blocks` (the default) or `voxels`.
- `for`: `godot` (a GLB with idle, walk, run, jump, strike, dash, hurt, win; it looks to +z), `remi-adventure` (also the moves Remi's 3D adventure asks for; it looks to +x, 1.6 m) or `2d` (a sheet of every move seen from the side, with its `.tres`).
- `look`: `blocks`, `voxels` or `clay` (for `godot`): soft pressed clay in one skin on bones, with a cape or scarf that swings by itself. It takes about ten seconds and the file is about 3 MB. How it is made: `clay/GUIDE.md`.
- `moves`: `all` puts seventeen more moves in a `godot` GLB: calm, stroll, jog, sprint, sneak (these go round), slash, slash_back, heavy, block, punch, kick, throw, hit, wave, cheer, dance, pick_up. The answer says in `metresASecond` how fast to move the hero with the walks so its feet do not slide. They come from the free [mesh2motion](https://github.com/Mesh2Motion/mesh2motion-app) library (CC0), fitted to our heroes.
- `height`: metres for 3D, pixels for 2d.
- In Godot `idle`, `walk` and `run` go round and the others play once. In the GLB those three are named `idle-loop` and so on; Godot reads that and drops the ending. Other programs show the whole name.
- In a Remi adventure game, the starter's own `art/hero.glb` is never written over. Give another name, such as `ninja`, and set `BODY` in `game/data.gd` as the answer says.
- `change_hero` reads `NAME_hero.json` that `make_hero` wrote beside the hero. Without a game, pass the `recipe` from the answer. It also takes `look`, `for` and `height` alone; the height is kept except between metres and pixels. A hero put where another is (`into` and `as`) keeps that one's look, game and height unless you say otherwise. Changing between 3D and 2D leaves the older files there.

## 4. Ten example sentences to try

1. "Using comet-kit, make a small red wooden barn 3D model at 8 cm tall and give me the STL and GLB paths."
2. "Use comet-kit to list the 3D templates, then make the lighthouse at 10 cm height."
3. "Make a sprite strip of a round grey stone well with blue water using comet-kit."
4. "Give me a rusty heavy sword sound using comet-kit."
5. "Make a laser gun zap with comet-kit, medium pitch, and save the WAV."
6. "Use comet-kit's footstep template with surface wood to make a wooden footstep WAV."
7. "Make me a night drive synthwave song, 24 seconds, dark mood, 110 BPM with comet-kit."
8. "Use comet-kit to make a seamless synthwave loop, 16 seconds, neon mood, 100 BPM."
9. "Make a boss fight synthwave song at 116 BPM for 30 seconds with comet-kit."
10. "Make a magic heal sound and a win fanfare with comet-kit, using two different seeds."

## 5. If it doesn't work

- **Red or disconnected in your AI app:** check that `node -v` prints v22 or higher. Some desktop apps on macOS do not see Homebrew's `node`; use the full path to node in `"command"` (find it with `which node`, e.g. `/opt/homebrew/bin/node`).
- **You edited the config and nothing changed:** fully quit and reopen Claude Desktop. Closing only the window is not enough.
- **"Cannot find module" or path errors:** you left `/FULL/PATH/TO/...` in the config, or used `~`. Paste the full real folder path. In JSON strings on Windows, use `/` or double backslashes `\\`.
- **You cannot find the files:** they are in the `--out` folder you chose, not on your Desktop. Ask your AI: "what exact file path did comet-kit return?"
- **You ran `node mcp/server.mjs` yourself and see nothing on screen:** that is normal. MCP servers speak over stdio (invisible messages), so they sit quietly until an AI app talks to them. Press Ctrl+C to stop.
- **Want to see it work live with buttons?** Run `npx @modelcontextprotocol/inspector node mcp/server.mjs` in the repository folder, open the local URL it prints, connect, and try the tools by hand.
- **An AI recipe failed:** the server answers with one plain sentence saying what is wrong (for example a colour or length limit). It does not crash, so you can just say "fix it and try again" or paste that sentence back to the AI.
