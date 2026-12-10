---
name: 3d-animator
description: Gives Claude a real 3D animator's knowledge of camera, light, materials, motion and sound to make cinematic 3D films without Blender, each frame rendered by code (Three.js + HyperFrames, MP4 output). Covers walking and running people, furred animals and creatures, driven vehicles, physics objects, any subject modeled in code, real-scale materials, wet-ground reflections and sound from real recordings. Use when asked for a 3D video, 3D animation, short film, commercial, 3D explainer, cinematic scene, product film, car/person/animal/character animation, "3D without Blender", three.js video or social media 3D reel/short, or, without these words, a scene needing real depth, light and motion. Turkish triggers include 3D animasyon, kısa film, reklam filmi, ürün filmi, araba/insan/hayvan/karakter animasyonu. For realistic people, builds the scene in code as a reference for AI video tools. Not for reference-free AI clip generation or flat 2D motion graphics.
---

# 3D Animator

The prompt "make a cool 3D video" produces a gray, flat-lit scene with a camera that never moves, because the model falls back to defaults without making a single filmmaking decision. This skill has those decisions made before any code is written and provides the infrastructure that applies them.

**Goal:** A film with no technical errors at first delivery that can be finished in a few revisions. Not perfection, but a solid starting point that can be revised. What achieves this is not the infrastructure but the sequence below; do not skip steps.

The project format is HyperFrames. For composition rules, `hyperframes-core` applies.

## Which example to start from

| Request | Start from | Read |
|---|---|---|
| People, vehicle or object motion, action, story | `assets/example-street-film/` | `references/motion.md` |
| Voiceover narration, concept explanation, promo | `assets/example-chip-film/` | `references/film-grammar.md` |
| An animal, creature, mascot or any hero the kit does not ship | `assets/example-creature-film/` | `references/modeling.md`, `references/motion.md` |
| A landscape, weather, water, or a set and props built from scratch | `assets/example-lake-film/` | `references/extending.md` |
| A mix | Take the closest one and add what the others do | All that apply |

Always read: `references/materials.md`, `references/craft.md`, `references/sound.md`.

**Keep the structure; rewrite the content from scratch for the subject.** Do not carry the example's street, ball, chip, cat or lake into new work. If a reference video is provided, learn its technique; do not copy its script or its edit. Sections of `scene.js`: set, actors, choreography, camera, look.

**The subject is not in the kit? Model it.** The kit ships people, a cat, a dog, a fox, a car, a van and a bicycle. A whale, a robot, a dragon, a sneaker or a rocket is modeled for the film, in code: hard-edged things from Three.js primitives with `M.*` materials, soft and living things with `sculpt`, `createRig` and `fur`. `references/modeling.md` has the routes, a worked example and the turnaround check every new model gets before it is filmed. Do not tell the user a subject is unsupported, and do not swap it for one the kit has.

**The kit is a starting stock, not a boundary.** Do not shrink the user's idea to what ships here. A landscape, a machine, weather, moving water, an imported model, a new effect or a new look is built for the film from open blocks (`terrain`, `instances`, `waterSurface`, `film.stream`, `loadModel`, your own shaders and materials): read `references/extending.md`. Before modeling, look in `<skill-dir>/kits/` for pieces earlier films left; after the film, offer to save anything reusable there. Say up front only what truly cannot be built (the list is at the end of that file).

## What the film requires

If any one is missing, it looks like a "3D demo", not a film:

1. **Real scale:** 1 unit is 1 meter. Depth of field, shadows and textures come out right because of this.
2. **A full, deep location:** Foreground, midground, background and beyond. At least 25 objects. The hero is modeled part by part. A location that is empty by nature (space, open sea, sky) still needs layers: something near, the hero, something far, and a horizon or a planet.
3. **Natural light:** A motivated key light + `skyDome`. An object with no shadow floats.
4. **Correct materials:** Every surface uses `M.*` or something made with the same care. No surface is a single color.
5. **A story and a reason:** Every movement has a reason. A new event about every 3 seconds.
6. **Camera authorship:** Every shot has one job. Lens and movement follow from that job.
7. **Sound:** Real recordings, music, voiceover. Every sound is tied to a cause in the picture.

## Workflow

### 1. Plan (`shot-plan.md`)

Before writing code: a one-sentence message, the hero, the location list, the lighting idea, the palette, the material list and the shot table.

| Time | Event | Camera (lens, movement) | Sound | Caption |
|---|---|---|---|---|
| 9.1–10.2 | The ball slips out of the child's hand | 46mm, from below, f/3.2 | Short breath | Nobody's watching the ball. |

If no format is requested, use **16:9 1920×1080**. For a vertical Reel, set up 1080×1920 and replan the framing. If the user gave the subject, do not wait for approval; show the plan briefly and continue. If a decision changes the film fundamentally (format, language, a requirement for realistic people), ask up front.

### 2. Set up the project

```bash
npx hyperframes init <name> --resolution landscape --non-interactive
```

Copy all files under `assets/rig/` and the files of the chosen example into the project root. (`init` also writes `AGENTS.md` and `CLAUDE.md` that point at HyperFrames' own skills. Leave them; this workflow is the one to follow.) The example's `index.html`, `scene.js` and `script.json` are the starting point: keep the structure, rewrite the content.

The film's length is written in four places; change them together: `data-duration` on `#root` and on `<audio>` in `index.html`, `DURATION` in `scene.js`, and `"duration"` in `script.json`. `scene.js` imports `captions.generated.js`, which `build-audio.mjs` writes in the next step, so the page does not load until that step has run once.

### 3. Sound first, then picture

Durations come from the speech, and camera timings depend on them. Build the sound first.

```bash
node <skill-dir>/scripts/make-sfx.mjs assets/sfx <duration-sec>
```

```bash
node <skill-dir>/scripts/make-music.mjs .
```

```bash
node <skill-dir>/scripts/build-audio.mjs .
```

Run them in this order. `make-sfx.mjs` writes a small generated kit: `tick`, `pop`, `whoosh`, `whoosh-long`, `thud`, `click`, `blip`, `riser` and `room`, all `.wav`. `make-music.mjs` generates a music bed from the `"music"` block of `script.json`; skip it when `"music"` names a downloaded track or the film has no music. `build-audio.mjs` then makes the voiceover, the caption timings and the mix, and prints `voiceToMusicDb`, `overrun`, `voiceClash`, `overlap` and the mix level. If it exits with an error code, it says which file is missing or which timing to fix. Every key of `script.json`, and sourcing, licenses and the mix, are in `references/sound.md`.

A film with no voiceover needs no Python: set `"lines": []` in `script.json` (the creature example does this). The street film's recordings are not in the skill; the list is in `assets/example-street-film/SOURCES.md`. Until they are downloaded, `build-audio.mjs` names every missing file and stops; `--skip-missing` mixes without them.

Voiceover is generated locally with Kokoro. On first setup (Windows shown; on macOS and Linux use `python3.12 -m venv` and the `bin/python` inside it):

```bash
py -3.12 -m venv "%USERPROFILE%\.cache\3d-animator-venv"
```

```bash
"%USERPROFILE%\.cache\3d-animator-venv\Scripts\python" -m pip install kokoro-onnx soundfile faster-whisper "av<16"
```

Point the `HYPERFRAMES_PYTHON` environment variable at this `python` executable. Kokoro speaks English and a few other languages, not Turkish: for a language it lacks, generate the voice with another provider, with the user's permission, and place it as `voice/NN.wav` with the same text as `voice/NN.txt`. The script does not regenerate this pair.

### 4. Scene

A hero the kit does not ship is modeled first, in its own file, and checked in the turnaround studio (`assets/turnaround/`, `references/modeling.md`) before the set is built around it.

| Tool | Job |
|---|---|
| `createFilm({canvas, width, height, fps, samples, bloom, environment, background})` | Render chain |
| `film.setShots([...])` | Shot list; every `at` is a cut. A shot is `{at, pos: [p0, p1, ...], look: [p0, ...], lens, fstop, focus, roll, ease, shake}`: the camera travels through the `pos` points while aiming through the `look` points (one point each for a fixed shot). `lens` (mm), `focus` (m) and `roll` (degrees) take a number or `[from, to]`; `focus` defaults to the distance to the look point. `track: (t) => ({pos, look, lens, fstop, focus, roll})` replaces `pos` and `look` to follow a moving subject |
| `film.setKeys([...])` | A single camera with no cuts |
| `film.onUpdate(t => ...)` | Object and character motion. Called once per subframe. Every module may add its own; all of them run |
| `film.onFrame(T => ...)` | Light, `look` and mode decisions. Once per frame |
| `film.look` | `exposure`, `saturation`, `contrast`, `blackPoint`, `lift`, `shadowTint`, `midTint`, `highlightTint`, `flash`, `grain`, `vignette`, `aberration`, `fade`, `invert`, `bloom`, `stylize` |
| `film.overhead({center, height, lens})`, `film.turnaround({center, radius})` | Check views, removed before the render: straight down on the set; six views around a model. They keep the film's light and grade: for a night or dusk film raise the exposure while checking |
| `film.skyDome`, `film.softLight`, `film.skyBackdrop`, `film.bakeEnvironment` | Natural light and reflections. Options are in `references/craft.md`, under Light |
| `film.mirrorFloor(mesh, {height, strength, resolution})` | Real reflections for wet ground, ice and water (`references/craft.md`) |
| `film.sunThroughBlinds`, `film.shaft`, `film.dust`, `film.burst`, `film.sparks`, `film.screen`, `film.wire` | Effects and detail. Signatures are in `references/craft.md`, under Effects |
| `M.*`, `skinned`, `boxUV` | Materials (`references/materials.md`) |
| `createCharacter`, `walker`, `createCar`, `driver`, `createBicycle`, `rider`, `loadRigged` | People and vehicles (`references/motion.md`) |
| `createQuadruped`, `prowler`, `quadGaitForSpeed`, `SPECIES` | Cats, dogs, foxes and animals built like them, with fur (`references/motion.md`) |
| `sculpt`, `chain`, `createRig`, `fur` | Any soft or living subject: a skin from balls and limbs, a skeleton with IK, a coat (`references/modeling.md`) |
| `terrain`, `instances`, `waterSurface`, `fbm2`, `noise2` (`world.js`) | Ground with relief, coloured by height and slope; many copies of one thing; water that moves (`references/extending.md`) |
| `film.stream({origin, area, count, life, velocity, streak, ...})` | A steady flow of particles: rain, snow, embers, bubbles, a trail (`references/extending.md`) |
| `loadModel(url, {scale, clip})` | An imported `.glb` or `.gltf`, static or rigged |
| `rbox(w, h, d, radius, material)`, `canvasTexture(w, h, draw)`, `clamp01` (`film-rig.js`) | A box with rounded edges, as a mesh; a texture painted with the 2D canvas API (`draw(ctx, w, h)`); a clamp to 0–1 |
| `speedProfile`, `groundPath`, `bounces`, `springTrack`, `track`, `noise1`, `rng`, `EASE` | Motion helpers. `EASE` holds `linear`, `inOutSine`, `inCubic`, `outCubic`, `inOutCubic`, `inOutQuint`, `outExpo`, `inExpo` and `outBack`; a shot's `ease` takes the same names |
| `addCaptions(tl, el, LINES)` | Word-by-word captions |

The camera draws nothing farther than `film.camera.far`, 60 m by default. `skyBackdrop` raises it far enough to show the sky; for distant objects set it yourself (`film.camera.far = 900`).

**Hard rule:** Everything visible is a pure function of time. Do not write `rotation.y += 0.01`; write `rotation.y = t * 0.6`. Frames are requested in random order and more than once. Do not use `Date.now()`, `performance.now()`, `requestAnimationFrame` or unseeded `Math.random`.

### 5. Look test

A newly modeled hero gets a turnaround first, alone on a plain background. `assets/turnaround/` is a ready studio that shows it from six sides (`references/modeling.md`).

Set `SAMPLES = 4` and take a frame from every beat of the film. Take about one frame per second of film and at least two per shot: 15 or more for a 30 s film. `setTextureScale(SAMPLES < 16 ? 0.5 : 1)` shortens test times considerably, because every render worker generates all textures from scratch:

```bash
npx hyperframes check
```

```bash
npx hyperframes snapshot --at <t1>,<t2>,... --timeout 240000
```

Frames go to `.hyperframes/artifacts/snapshots/<id>/` with a contact sheet (`contact-sheet.jpg`, or `contact-sheet-1.jpg`, `contact-sheet-2.jpg` when there are many frames); `-o <dir>` picks the folder and `--no-end` leaves out the extra end frame. To check paths and collisions from above, add `film.overhead({ center: [x, 0, z], height: 25 })` as the last camera call in `scene.js`, snapshot, and remove it. (`snapshot --angle top` only tilts the finished picture; it is not a view from above.) On Windows, `check` may print `THREE.WebGLProgram: Program Info Log` with `warning X4122` or `X4008`: shader-compiler noise, not an error.

At `SAMPLES` 1–4, sky light and focus are misleading: shadows look hard and out-of-focus areas break into dots. Make material and lighting decisions at 16, and judge rain, embers and dust there too.

Open the frames and look at them. **Materials:** is the bump exaggerated, is there stretching, does every surface have texture? **Framing:** is the subject or a head cut off, does each shot's job read? **Light:** direction, contact shadow, blown-out highlights. **Motion:** foot sliding, objects passing through each other, objects hanging in the air. **Text:** are the captions legible on a light background?

If there is a reference video, put the same moments side by side (`scripts/look-stats.mjs` gives a numeric tone comparison); the method for breaking down the reference is in `references/film-grammar.md`.

### 6. Draft, scan, fix

Render the draft at `SAMPLES` 12–16: enough to judge light and focus, in a fraction of the final's time.

```bash
npx hyperframes render --quality draft --output draft.mp4
```

```bash
node <skill-dir>/scripts/qa-film.mjs draft.mp4 --script script.json --whisper <python> --earshot <python>
```

`--whisper` and `--earshot` are optional; without them the speech check and the audio scorecard are skipped. The scanner extracts frames as `qa/sheet-*.jpg` (4 frames per second) and reports black frames, freezes, single-frame flashes, audio level, inaudible words and the `earshot` scorecard. **Look at every sheet, one by one.** Errors show up there even when the machine says the film is clean. Then open every close-up at full size (`references/materials.md`, "Frame-by-frame close-up check"): a frame that looks clean on the small sheet is often not clean at full size. In the example films, most of the errors only became visible this way.

Close every finding before moving to full quality. Re-render only the broken section:

```bash
npx hyperframes render --quality draft --start 18 --end 21 --output part.mp4
```

### 7. Final

`SAMPLES` 24–32. A scene at the scale of the street film takes a few minutes on an RTX 4060; if the summary line shows `software gpu`, it takes much longer, so tell the user up front.

```bash
npx hyperframes render --quality delivery --output final.mp4
```

Repeat the scan on the final film, because low `SAMPLES` hides focus errors. If `earshot` is not installed, ask for permission to install it (about 1–3 GB). The `earshot` on PyPI is a different package; the correct source is `github.com/Leonxlnx/earshot`. On Windows, create the virtual environment at a short path; `torch` fails on a long path.

## Delivery

State the following: what you did, what you checked, what you could not check and what is still missing. List the sound and music sources used, with their licenses. Even when the scorecard is high, `launch-grade` does not mean the film looks good. Taste and the naturalness of the voiceover are for the user to judge.

## Revisions

When the user asks for a revision:

1. **Turn the note into a plan:** In which shot, what, and how it should look. If it is unclear, take the most likely interpretation and say so; do not ask a question for every note.
2. **Change the right place:** Materials in `M.*`, camera in `setShots`, timing in a single constant (`BRAKE_T`), tone in `film.look`, sound in `script.json`. Everything tied to the constant shifts together.
3. **Render only that section:** With `--start` and `--end`. If only the sound changed, do not render the picture (`references/sound.md`).
4. **Show the section side by side with its previous version,** then do the full render after approval.
5. **Write the lasting lesson into the skill:** If a type of error comes up a second time, add it to this file or to the relevant reference.

## Realistic people: reference + AI video

This film serves as a reference for an AI video tool, and that tool produces the final picture. The setup has not yet been tested end to end; on first use, test it with a single shot and show the result to the user.

1. **Build blocking only:** Framing, camera movement, who is where, and when. Do not spend time on character detail or fine materials.
2. **Hand over each shot separately:** AI tools are more consistent on short clips. Render shot by shot with `--start` and `--end`. Turn captions off; set grain, aberration and vignette to zero. The tool takes text and effects for real picture content.
3. **Lock the look:** First convert the shot's first frame into a realistic image. Keep the character and location references the same across all shots, and move on to video only after approval.
4. **State the cost in advance:** Say which tool you will use, for how many shots, and the estimated credits, and get approval. Check the connected tools at that moment; do not assume in advance that they exist.
5. **Check:** Full-size frames and cut points: faces, hands, license plate and sign text, clothing changes from shot to shot. If the motion drifts from the choreography, lower the transformation strength.
6. **Finish the sound here:** Sound and captions stay in this pipeline with `script.json`. Check the duration of the clips that come back; if it has shifted, adapt the sound timings to the new duration.

## Limits

State these at the start, not at the end:

- **People are stylized:** Animated-film quality. No photorealism, facial acting or talking mouths. It shows in close-ups. If realistic people are needed, use the "Realistic people" path above; in films without people, make the hero an object, a vehicle or an animal and keep people in the distance.
- **Animals and creatures are stylized too:** An animated short, not a nature documentary. Fur is short and dense; there is no long hair, mane, feather or cloth simulation. Four-legged animals walk and trot; there is no gallop, so keep runs short or cut away. Faces blink and look around but do not act or speak.
- **Anything modeled in code has a detail ceiling:** Shapes are built from primitives and soft parts, so a subject reads by its silhouette, proportions and materials, not by fine sculpted detail. For a specific real design or a likeness, ask the user for a rigged GLB (`loadRigged`).
- **Physics is art-directed:** It is written to fit the story; it is not a real simulation. No cloth, hair or fluid simulation. Water is a surface with moving waves (`waterSurface`) plus particles for spray: no foam, breaking surf or pouring liquid. Fire is its light, coals and embers; keep flames out of close-ups.
- **Synthetic sound generated in code sounds synthetic,** and it covers music and short effects only: rain, wind and water need recordings. Real recordings require permission.
- **Voiceover in a language Kokoro lacks** (Turkish among them) requires voice from an external source.
