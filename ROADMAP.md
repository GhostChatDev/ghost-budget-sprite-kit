# Comet Kit Studio: the road map

**The goal:** say what you want in one sentence and get a character that is ready for a game: it has bones, it moves, its parts come apart, and it opens in Godot.

**How we win:** the big 3D generators give you a statue. We give you a character you can play. So we go for game-ready characters first, and for realistic faces and photos last.

State on 1 January 2027, checked against the pages in `site/`. "Live" is on the site. "Built" is finished on a branch and not on the site yet. "Tried" worked once, by hand.

| Step | What you get | State |
|---|---|---|
| 1. Block and cube heroes | Eight heroes in two looks, with all eight moves, as ready models | Live |
| 2. Three hero pages | Make (say it, see it), Moves, Workshop: one hero travels between them | Live (`make.html`, `character.html`, `workshop.html`) |
| 3. A studio that makes things by itself | A ready thing, sound or hero from your words, without an AI | Being built |
| 4. Round heroes: text to CAD | Smooth cartoon heroes, animals and monsters from one sentence | Tried |
| 5. Download for Godot | One file with the model, its colours, bones and moves, and a small scene to walk in | Live |
| 6. More moves | Seventeen more for block heroes (jog, sneak, kick, wave, dance ...) from a free library | Live ("More moves" on `character.html`) |
| 6c. Clay heroes | Soft clay heroes with one skin on bones and a cape that swings, on Make and Moves and for Godot | Live (the Clay look on `make.html` and `character.html`) |
| 6b. Moves for every look | Fly, and the same moves on smooth heroes | Partly being built |
| 7. Elements | Fire, water, wind, ice and more, on weapons and hits | Planned |
| 8. Rooms and a small game | A place for your hero, with sounds: one small game to play | Planned |
| 9. Your own 3D file | Open a GLB, STL or OBJ, cut it into parts, close the holes | Planned |
| 10. Realistic people | Faces, hair and cloth | Last |
| 11. A photo to 3D | A model from a picture | Live (`photo3d.html`, linked from the home page): best with three views, one picture is only a try |
| 12. Text to speech | 25 voices that read your words aloud, several in one dialogue, with nine feelings, as MP3, WAV, OGG and subtitles | Built (`voice.html`; 19 use the free model Kokoro, 6 are our own math) |
| 13. Speech to text | What is said in a sound or a video, as text and subtitles | Built (`transcript.html`; uses the free models Whisper tiny and Silero VAD) |
| 14. Sound cleaner | Noise and long pauses away, even loudness, another voice | Built (`clean.html`; our own math) |

## Step 4: text to CAD

You write a sentence. An AI (your own, or Ghost Code) writes the shapes as a short recipe. Our CAD engine melts them into one smooth body, in the browser, with no 3D service.

**Tried on 30 December 2026:** a small dragon, written by hand as shape code. The fine one has 214,000 triangles. The light one for games has 27,000, is 1.1 MB, has 12 bones and 3 moves, and walked and flew in Godot 4.7.

What is still to do:
1. A set of smooth parts to choose from: heads, bodies, arms, legs, wings, tails, horns, eyes.
2. A recipe that an AI can write and that code checks, so that a wrong one says what is wrong.
3. Pictures from four sides, so that the AI sees its result and mends it.
4. Joints that bend without stretching the skin.
5. Fine detail (scales, cloth) kept as a picture on the light model.

**It is done when** 20 sentences from people who did not build it give 20 characters that open in Godot, stand, walk and strike with no stretched skin, each with at most 20,000 triangles. A person scores them, and at least 15 get 7 out of 10 or more.

## Why faces and photos come last

A face has to be right to a millimetre or it looks wrong, and shape code gets stiff there. A photo shows one side only, so the rest has to be guessed by an AI that was trained on very many models. We have no such AI. When steps 1 to 9 are good we look at it again: a trained model that we may use, or a paid service with its price shown before.

## Rules for every step

- Nothing new goes on the site before the owner has seen pictures of it.
- The making itself needs no paid service. Where an AI costs something, its price stands there first.
- Our own shapes, names and looks. Never those of an existing toy or game.
- A state in the table changes only with proof: a test, a picture or a file that opened.
