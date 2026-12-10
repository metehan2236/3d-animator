# Cinematic Decisions

Refer to this file when writing the plan and when fixing the image. The values are starting points. Make the call by looking at the frame.

## Camera

The lens sets the relationship between the viewer and the object.

| Lens | Feel | Use |
|---|---|---|
| 24–32mm | Space, closeness, slight exaggeration | Opening wide shot, finale, room introduction |
| 35–40mm | Natural view | Narrative shots, slider moves |
| 50–65mm | Focused, calm | Object introduction, product |
| 70–100mm | Compressed, intimate, detailed | Macro feel, close-ups of screens and keys |

Choose the camera move by its purpose:

- **Push-in:** Adds importance. Raises emotion or attention.
- **Pull-out:** Shows context. Suits the finale and the "big picture" moment.
- **Lateral slide (slider):** Proves depth as a foreground object passes by. Always put something in the foreground.
- **Crane arc:** Heroic opening. Give 3 points and keep the look-at point on the object.
- **Whip pan (whip):** Transition. Motion blur hides the cut; use `ease: "inOutQuint"`.

Rules:

- A camera at a complete stop looks dead. Even in the calmest shot, use 1–2 cm of travel and `shake: 0.001`.
- `shake` is in meters. 0.0005–0.002 gives a shoulder-held camera feel; above that it looks drunk.
- A small `roll` (±1–3°) adds energy to close-ups.
- Lower the camera to the hero's height. A top-down view looks like a CAD screen.

## Focus and aperture

Depth of field tells the eye where to look.

- Close-up (20–40 cm): f/5.6–f/11. At this distance even a small aperture blurs a lot.
- Medium shot (50–100 cm): f/2.8–f/4.
- Wide shot (1 m+): f/2–f/4.
- **Rack focus:** Use `focus: [near, far]` to move from the foreground to the hero. Measure the distance from camera to object in meters.

## Light

Light is story first, illumination second. A scene has a single key light, and it has a source.

Ratio: the key light dominates, the fill is roughly 1/8–1/4 of it, and the environment light (`environment`) is 0.1–0.2.

Recipes:

| Name | Key light | Fill | When |
|---|---|---|---|
| Sunset blinds | Orange `sunThroughBlinds`, from the side and low | Cool blue, from the opposite side | Warm, nostalgic, technology + human |
| Monitor light | The screen itself (`film.screen`, high `glow`) and a weak `PointLight` nearby | Very weak purple/blue | Night, focus, code |
| Studio product | Soft white from above, wide penumbra | Thin rim light from behind | Clean product presentation |
| Single spot | Narrow angle, from above, dark background | None or very little | Dramatic, single message |

The helpers that make natural light, with their options:

| Helper | Options | Notes |
|---|---|---|
| The sun | A `THREE.DirectionalLight` with `castShadow`; set `shadow.camera` `left/right/top/bottom/near/far` to cover the set, `shadow.mapSize` 2048, `shadow.bias` about −0.0005 | The examples show the full setup |
| `film.softLight(light, size)` | `size` in meters: the width of the source | Gives the sun or a lamp a real edge: shadows soften with distance from the caster |
| `film.skyDome({ zenith, horizon, intensity, center, radius, mapSize, minElevation })` | Two colors, `intensity` 1.4–2.6, `center` and `radius` (meters) of the area it lights | Sky light with contact shadows. Set `radius` to just cover the action: 1 for a tabletop, 50 for a street |
| `film.skyBackdrop({ zenith, horizon, low, sunDir, sunColor, clouds, radius })` | Three colors from top to below the horizon, the sun's direction as `[x, y, z]` pointing at the sun, `radius` in meters (400; put it beyond the farthest hill), `clouds` 0–1 | The visible sky, and what reflections see |
| `film.bakeEnvironment(position, intensity, { far })` | Where to capture from, strength 0.25–0.5, and how far it sees (30 m) | Call it once, after the set is built. Paint, glass, chrome and water then reflect the set | It sees `far` meters: for an open landscape pass a `far` beyond the sky backdrop (`{ far: 1000 }`), or reflections show neither sky nor hills.
| `film.mirrorFloor(mesh, { height, strength, resolution })` | `height`: the y of the surface | Real reflections on a flat surface. Only smooth areas mirror (roughness below about 0.6): puddles, bare ice, water, polished floors. One height per film: the first call sets it, so the reflecting surfaces must share one level |

**Outdoors at dusk or dawn.** The sun is low and usually behind what the camera looks at, so the near sides of things face away from it. Three lights carry the shot: the low warm sun for rims and long shadows, `skyDome` at 2–2.4 for everything else, and a weak cool `DirectionalLight` (0.6–0.9) from the camera side, or sails, faces and tree fronts go black. `assets/example-lake-film/` is lit this way.

### Effects

| Helper | Options | Notes |
|---|---|---|
| `film.sunThroughBlinds({ from, to, color, intensity, angle, penumbra, slats, slatFill })` | `from` and `to` as `[x, y, z]`; `slats` is how many | A spotlight that throws the stripes of a window blind |
| `film.shaft({ from, to, width, color, opacity })` | Two points, width in meters | A soft glowing beam in the air. Returns `{ group, material }`; it lights nothing by itself. To make it turn, see `references/extending.md` |
| `film.dust({ count, center, size, seed, pointSize, color })` | `size` is the `[x, y, z]` box around `center` | Motes hanging in the light |
| `film.sparks({ count, color, size })` | | Raw glowing points you place yourself: returns `{ points, set(i, x, y, z), commit() }`. `film.burst` and `film.stream` are built on it |
| `film.burst({ at, origin, ... })` | `references/motion.md` | One splash, impact or puff at a moment |
| `film.stream({ origin, area, ... })` | `references/extending.md` | A steady flow: rain, snow, embers |
| `film.screen(w, h, draw, { glow })` | `draw(ctx, T, w, h)` paints a 2D canvas every frame | A screen that plays: returns `{ material, texture }` for the display's mesh |
| `film.wire` | `active`, `x`, `band` set from `film.onFrame` | A wireframe band sweeping along +x, as in the chip example |

A scene comes alive when the light changes over time. Raise the exposure on a beat, slide the blinds, or light the room when the screen turns on. Every light change must be tied to an event.

A warm key light looks real with cool shadows. `shadowTint: [0.86, 0.94, 1.12]` and `highlightTint: [1.05, 1.0, 0.94]` are a good starting point.

## Materials and set

The CG feel comes mostly from flawlessness.

- **Bevel:** Use `rbox`. A sharp corner does not catch light.
- **Roughness:** Use `speckleMap` instead of a constant value. Reflections break up and the surface becomes real.
- **Color:** Do not use pure gray, pure white or pure black. Cream, charcoal, plum and earth tones carry light better.
- **Clutter:** Place small objects that give scale: a mug, a cable, a note, a cassette. Three are enough. Place them so they balance the composition; do not align everything.
- **Build only what is seen:** Model only what the camera sees. The back of the wall, unseen surfaces and unseen detail are wasted time.

## Motion

An object moves the way it does because it has weight. Nothing starts instantly or stops instantly.

- **Anticipation:** A small move in the opposite direction before a big move (2–4 frames).
- **Settle:** A small overshoot (`outBack`) or bounce after the stop.
- **Delay:** Parts should not move together. The heavy one starts first, the light one settles late.
- **Beat:** The important event should be on the same frame as the cut and the sound. The viewer must not see the event first and hear it afterward.

Timing (30 fps):

| Event | Duration |
|---|---|
| Key press, click | 2–4 frames |
| Small object settling | 8–15 frames |
| Text entrance | 8–12 frames |
| Fast camera transition | 8–14 frames |
| Calm camera move | The whole shot |

If the speed of a rotating part changes, compute the angle in closed form. Example: `r < RAMP ? r*r/(2*RAMP) : r - RAMP/2`. Computing it by accumulating speed breaks the invariant rule.

## Rhythm

- Short film (15–30 s): 2–4 s per beat. The first 1 s should have motion and a question. For the full structure, see `film-grammar.md`.
- Every 3 s the viewer should see something new: a new angle, new light or new information.
- Save the pull-back wide shot for the finale. If you spend it at the start, the finale is weak.

## Sound

The viewer also judges image quality by the sound. A silent 3D scene looks cheap.

Layers, bottom to top:

1. **Room tone (`room`):** From start to finish, at a level of 15–20%. It is not heard, but its absence is felt.
2. **Movement sound (`whoosh`):** On the camera whip. Its peak should land on the cut, so it should start about 0.4 s before the cut.
3. **Contact sound (`click`, `thud`):** On the same frame as the event in the image.
4. **Rising tension (`riser`):** Before the reveal. It ends exactly at the reveal, and a `thud` follows immediately.
5. **Music and voiceover:** If present, duck them so they stay under the effects. For the mix, see the `hyperframes-audio` skill.

Do not add a sound that has no cause in the image. A shot should have at most one dominant sound.

## Text

Text is also an element inside the scene.

- **Short and rhythmic:** 2–5 words per line, in sync with the audio.
- **Placement:** In 9:16 the top 15% and the bottom 20% belong to the app interface; do not put important text there.
- **Contrast:** Do not put the text in a box; darken the shot behind it or give it a soft shadow.
- **Entrance:** 8–12 frames blur → sharp, with a small `y` shift.
- **Text in the scene:** For screens and labels, use `film.screen` or `canvasTexture`. The text is affected by the light and becomes part of the scene.

## Color and finishing touch

All through `film.look`, without overdoing it:

- `contrast` 1.1–1.25, `saturation` 1.0–1.15, `blackPoint` 0.01–0.02
- `vignette` 0.4–0.6
- `grain` 0.02–0.05. If it is too high, the codec breaks down.
- `aberration` 0.001–0.0025. It should be felt only in the corners.
- `bloom` 0.2–0.35, with the threshold at 0.95+, so that only what is really bright glows. Higher makes screens unreadable.
- `flash` and `invert` only on beats, 2–4 frames.
