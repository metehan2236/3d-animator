# 3D Animator

A skill for Claude. It makes cinematic 3D films in which every frame is rendered by code, without opening Blender: Three.js + HyperFrames, MP4 output.

The skill has the model make a 3D animator's decisions: camera, light, materials, motion and sound. It then provides the infrastructure that applies them and the scan that catches errors.

You describe the film in plain words. Claude plans the shots, models the subject, lights it, animates it, builds the sound, renders it, and checks the result frame by frame.

## What's included

- **Film infrastructure:** Motion blur, depth of field, soft sky light, wet-ground reflections, color grade.
- **Materials:** Real-scale, code-generated asphalt, concrete, brick, wood, paint, chrome, fabric, snow, ice, water, sand, grass, rock and more, and the helpers to write a surface of your own. No image files needed.
- **People and vehicles:** Walking and running characters whose feet do not slide; cars with suspension, a bicycle, objects that bounce and roll, water splashes.
- **Animals:** A cat, a dog and a fox with fur, planted feet, a walk and a trot, a floating pose, blinks and ear flicks. Other four-legged animals come from the same body with different proportions.
- **Any other subject:** A small sculpting kit (`sculpt`, `createRig`, `fur`) builds soft and living things from balls and limbs: a whale, a dragon, a mascot, a plush toy. Hard-edged things (a rocket, a robot, a product) are modeled from Three.js primitives with the material library. Nothing has to be in a catalog first. A ready turnaround studio (`assets/turnaround`) shows a new model from six sides before it goes into the film.
- **Open building blocks:** Ground with relief, forests and crowds of props from one draw, water that moves, streams of particles (rain, snow, embers), imported `.glb` models, your own shaders. `references/extending.md` shows how to build what the kit lacks, and `kits/` is where reusable pieces are kept.
- **Sound:** Voiceover, a mix of recordings and music, caption timing. Generated effects and music when there is nothing to download.
- **Quality scan:** Checks for black frames, freezes, flashes, audio level and inaudible words, plus frame sheets for review.
- **Examples:**
  - `assets/example-street-film`: a street scene with people, a taxi, a bicycle and a ball.
  - `assets/example-chip-film`: a narrated film, "Inside an AI chip".
  - `assets/example-creature-film`: a cat on a spacewalk. No voiceover, no downloads, no Python; the quickest one to render.
  - `assets/example-lake-film`: a sailboat on a mountain lake at dusk as the rain starts. Built only from the open blocks: terrain, instanced trees, moving water, rain. No voiceover, no downloads, no Python.
  - `assets/material-swatches`: every material on one sheet.

## Installation

The folder must be named `3d-animator`.

Windows:

```bash
git clone https://github.com/metehan2236/3d-animator "%USERPROFILE%\.claude\skills\3d-animator"
```

macOS and Linux:

```bash
git clone https://github.com/metehan2236/3d-animator ~/.claude/skills/3d-animator
```

Then restart Claude Code and ask for a film:

- "Make a 15-second 3D film of a cat floating in space."
- "Make a 20-second 3D short film set on a rainy street."
- "Make a 3D product film for a pair of headphones, vertical, 12 seconds."

## Requirements

- Node.js 22.19 or newer and ffmpeg. HyperFrames is downloaded by `npx`.
- Internet access. Three.js and GSAP are loaded from a CDN during rendering.
- A hardware GPU is recommended. On an RTX 4060 the 13-second creature example renders in about a minute and the 30-second street film in about 18 minutes. Without a GPU it takes much longer.
- Optional: Python 3.12 (`kokoro-onnx`, `soundfile`, `faster-whisper`) for voiceover and the speech check. [earshot](https://github.com/Leonxlnx/earshot) for the audio scorecard. Setup is in `SKILL.md`. Films without voiceover need neither.

## Limits

- The look is a stylized animated short, for people, animals and everything else. There is no photorealism and no facial acting or lip sync.
- For realistic people, the film is handed to an AI video tool as a reference. This path has not yet been tested end to end.
- Fur is short and dense. There is no long hair, mane, feather or cloth simulation. Four-legged animals walk and trot; there is no gallop.
- A subject modeled in code reads by its silhouette, proportions and materials, not by fine sculpted detail. For a specific real design or a likeness, supply a rigged GLB model.
- Physics is art-directed, not a real simulation. Water is a surface with moving waves, not a fluid: there is no foam, breaking surf or pouring liquid. Fire is its light, coals and embers; flames in close-up are not solved.
- Generated sound covers music and short effects. There is no generated rain, wind or water sound; those need recordings.
- The built-in voiceover speaks English and a few other languages. Other languages (Turkish among them) need a voice from an external source.
- Developed and tested on Windows 11 with Claude Code. The scripts are plain Node.js and ffmpeg and should run on macOS and Linux, but that has not been tested.
- The street example's sound recordings are not in the repository (see below). It builds with `--skip-missing` until you download them.

## License

The code and documentation in this repository are licensed under [MIT](LICENSE). The sound, music and models you use in a film are subject to their own licenses.

## File notes

The repository contains no sound, music or film files. The sound sources and licenses for the street example are listed in `assets/example-street-film/SOURCES.md`; download each file from its own page and check its license again. Three.js and GSAP are not bundled; their own licenses apply.
