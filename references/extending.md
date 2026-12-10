# Beyond the Kit

Read this when the idea needs something the skill does not ship: a kind of place, creature, machine, effect or look. The kit is a starting stock, not a boundary. The rule for every film: **do not shrink the idea to fit the kit; build the missing piece.** Everything in `assets/rig/` was made this way, and the same tools are open to you.

`assets/example-lake-film/` is a whole film made only from the blocks on this page: a lake in the mountains, a sailboat, rain, a campfire. Start from it for any landscape, weather or built-from-scratch subject, and read its `scene.js` next to this page.

## What every new piece must obey

1. **A pure function of time.** Position, rotation, color, a shader uniform: each is computed from `t`. No `+=`, no `Math.random()` (use `rng(seed)`), no clocks. Frames are rendered out of order and several times each.
2. **Real scale.** Meters. Look up the real size before modeling.
3. **A module of its own.** One file per piece, named for it (`boat.js`), exporting a build function (`buildBoat(options)`) that returns `{ root, update(t) }`. The film imports it; so does the turnaround studio, by changing one import line in `turnaround.js`: `import { buildBoat as buildHero } from "./boat.js";`.
4. **Checked alone first.** `assets/turnaround/` for a model, `film.overhead()` for a layout, snapshots for a material or effect (16 samples when judging light, materials or particles), before it goes into a shot.

Any number of modules can call `film.onUpdate(fn)` and `film.onFrame(fn)`; they all run, in the order they were added.

## What you want, and how to build it

| You need | Build it with | Where |
|---|---|---|
| A creature, character or soft object | `sculpt`, `createRig`, `fur` | `references/modeling.md` |
| A hard object, machine or vehicle | Three.js geometry, `rbox`, `M.*`, groups as hinges | below |
| A specific real design, a likeness | An imported model: `loadModel` | below |
| Hills, dunes, a valley, mountains, a sea floor | `terrain` with a height function | below |
| A forest, a field of rocks, a stadium of seats | `instances` | below |
| A lake, a sea, a river surface | `waterSurface` (moves) or `M.water` (still) | below |
| Rain, snow, embers, bubbles, a fountain, a trail | `film.stream` | below |
| A splash, an impact, a puff | `film.burst` | `references/motion.md` |
| Fire | Glowing coals, a flickering light, embers | below |
| A surface the library lacks | `field`, `bake`, `standard` | `references/materials.md` |
| A look the film pass lacks | Your own shader; uniforms set from `t` | below |
| Titles, UI, a lower third, a logo | HTML and GSAP on the same timeline, over the canvas | below |

### Ground and landscape

```js
import { fbm2, terrain, instances, waterSurface } from "./world.js";

const ground = (x, z) => (fbm2(x / 16, z / 16, { octaves: 4, seed: 3 }) - 0.42) * 9;   // meters
const land = terrain({ size: [90, 90], segments: 220, height: ground, material: M.grass() });
scene.add(land);
```

| Option | Meaning |
|---|---|
| `size`, `center` | Width and depth in meters, and the `[x, z]` of the middle |
| `segments` | Cells along the width. A cell (`size / segments`) should be under a third of the smallest bump you want to see |
| `height` | `(x, z) => y` in meters, for world positions. Also kept as `land.heightAt` |
| `material`, `tile` | Any material; `tile` overrides its meters per repeat |
| `tint` | `(x, z, y, up) => color`, multiplied into the material point by point |

`height(x, z)` is yours: add a basin for a lake, a flat pad for a house, a ridge with `fbm2(..., { ridged: true })`. Dividing `x` and `z` by a larger number makes broader hills. `fbm2` and `noise2` return 0 to 1. Call the same function to stand anything on the ground: `tree.position.set(x, ground(x, z), z)`. `land.normalAt(x, z)` is the way the ground faces there; `car.quaternion.setFromUnitVectors(car.up, land.normalAt(x, z)); car.rotateY(heading);` lays a car on the slope.

`tint` puts grass, rock and snow on one piece of ground. `up` is 1 on flat ground and falls toward 0 on a cliff. It multiplies the material, so give it a pale one:

```js
const range = terrain({
  size: [900, 900], segments: 220, height: peaks, material: M.snow({ tile: 30 }),
  tint: (x, z, y, up) => {
    const n = fbm2(x / 30, z / 30, { seed: 5 });
    if (y > 62 + n * 30 && up > 0.45) return 0xdfe6f2;        // snow where it can lie
    if (up < 0.72) return n > 0.5 ? 0x6a6660 : 0x57534f;      // bare rock where it is steep
    return n > 0.5 ? 0x2f4630 : 0x26392a;                     // forest below
  },
});
```

Use two terrains for a big place: a fine one for where the action is, a coarse one far out for mountains, with `castShadow = false`. The material is mapped from above, so near-vertical faces stretch: build cliffs and boulders as separate geometry.

An outdoor set still needs depth: near (grass tufts, a rock, a branch crossing the frame), the action, far (tree line, hills), and the sky. Raise `film.camera.far` for anything beyond 60 m, and pass `{ far }` to `film.bakeEnvironment` so reflections see it too (`references/craft.md`).

### Many copies of one thing

```js
const rocks = instances(boxUV(new THREE.IcosahedronGeometry(0.45, 1), 1.2), M.rock({ tile: 1.2 }), 70);
const r = rng(5);
rocks.each((i, o) => {
  const x = (r() - 0.5) * 60, z = (r() - 0.5) * 60;
  o.position.set(x, ground(x, z) + 0.05, z);
  o.rotation.set(r() * 3, r() * 3, r() * 3);
  o.scale.set(0.5 + r() * 1.3, 0.35 + r() * 0.7, 0.5 + r() * 1.1);   // scale 0 hides a copy
});
scene.add(rocks.mesh);
rocks.tint(3, 0x8a8078);                                             // one copy's own color
```

One call draws them all, so hundreds cost little. `each` gets a `THREE.Object3D` per copy; call it again from `film.onUpdate` with `t` to move them (a flock, falling leaves, a crowd of props). Vary size, turn and color, or the eye sees the repeat. Give the geometry real-scale mapping with `boxUV(geometry, tile)` and a material from `M.*`: a plain-color material makes paper cut-outs. To build one tree or one fence post from several parts, merge them first (`mergeGeometries` from `three/addons/utils/BufferGeometryUtils.js`); the lake example does this for its pines.

### Water that moves

```js
const lake = waterSurface({ size: [40, 40], center: [7, -5], level: 0, material: M.water(),
  waves: [{ dir: [1, 0.3], length: 5, height: 0.07 }, { dir: [0.3, 1], length: 1.9, height: 0.03 }] });
scene.add(lake.mesh);
film.mirrorFloor(lake.mesh, { height: 0 });
film.onUpdate((t) => {
  lake.update(t);
  boat.position.set(bx, lake.heightAt(bx, bz, t) + 0.06, bz);           // a boat riding it
  boat.quaternion.setFromUnitVectors(boat.up, lake.normalAt(bx, bz, t)); // lie on the surface
  boat.rotateY(heading);                                                // then face where it is going
});
```

| Option | Meaning |
|---|---|
| `size`, `center`, `level` | Width and depth in meters, the `[x, z]` of the middle, the y of still water |
| `waves` | Each `{ dir: [x, z], length, height, speed }`: where it travels, meters from crest to crest, meters from crest to trough, and m/s (left out, it moves as deep water does at that length) |
| `segments` | Cells along the width, 128 by default. A cell (`size / segments`) must be under a quarter of the shortest wave's `length`, or the waves crumble |
| `material`, `tile` | As for `terrain` |

A pond is one or two waves a few centimeters high; open sea is three or four, up to a meter, with lengths of 8–40 m. Height above about a seventh of the length looks like jelly. Every point of the surface is recomputed for every subframe: keep the moving surface to what the camera sees (up to about 200 × 200 cells) and put a flat `M.water` plane at the same level beyond it.

`film.mirrorFloor` reflects in one flat plane, so keep mirrored waves under about 10 cm, or a reflection slides away from the thing that casts it; for bigger waves leave the mirror out and let the water reflect the baked sky (`film.bakeEnvironment`). There is no foam, breaking surf or flow around objects: suggest them with `film.burst` at the bow.

### Streams of particles

```js
// Rain: thin streaks, dim, many, gone at the ground. It builds from a few drops to the body of it.
const RAIN = { origin: [2, 10, 6], area: [48, 0, 44], life: 1.0, velocity: [1.4, -10, 0], spread: 0.35, floor: 0, streak: true };
film.stream({ ...RAIN, count: 600, from: 4.2, color: [0.2, 0.23, 0.28], seed: 4 });
film.stream({ ...RAIN, count: 4200, from: 5.5, color: [0.17, 0.2, 0.25], seed: 5 });
// Where the drops land on a lake: short-lived specks just above the surface. Keep them small and dim; large ones read as beads.
film.stream({ origin: [0, 0.03, -10], area: [70, 0, 44], count: 700, life: 0.14, velocity: [0, 0.2, 0], spread: 0.12, gravity: 3, from: 5.5, color: [0.26, 0.3, 0.38], size: 0.012 });
// Embers rising from a fire.
film.stream({ origin: [x, y + 0.12, z], area: [0.2, 0.06, 0.2], count: 30, life: 2.8, velocity: [0.12, 0.9, 0], spread: 0.2, sway: 0.14, color: [4.5, 2.0, 0.5], size: 0.007 });
```

| Option | Meaning |
|---|---|
| `origin`, `area` | Where particles are born: a point `[x, y, z]` and the box around it. `origin` can be a function of `t`; particles then stay where they were born, which makes a trail behind a moving thing |
| `count`, `life` | How many exist at once, and how long each flies before it starts again |
| `velocity`, `spread` | Speed in m/s, and how much each particle differs from it |
| `gravity`, `sway` | Downward acceleration (negative rises faster and faster); a slow sideways wander in meters |
| `from`, `to` | When particles are born, in film seconds. One born just before `to` still flies out its `life` |
| `floor` | Particles below this height are hidden |
| `color`, `size` | Light, as `[r, g, b]` (above 1 glows through bloom), and size in meters |
| `streak` | `true` draws each particle as a thin line along what it travels while the shutter is open: rain, sparks off a grinder. `size` does not apply. Use it for anything faster than about 3 m/s, which as points breaks into a row of dots |
| `seed` | Another number, another arrangement. No two flights of a particle are alike, so a flow does not visibly loop |

It returns `{ points }` (or `{ lines }` with `streak`), a Three.js object: set its `visible` from `film.onFrame` to keep an effect out of a shot.

- **They add light.** Particles show against anything darker than themselves and vanish against a bright daytime sky, snow or sand: frame rain against trees, hills and a dusk or overcast sky, snow against a night sky. For dark or solid bits (ash, leaves, confetti, gravel) use `instances` with small meshes moved by `t`.
- **Cover what every shot sees.** A stream fills one box. Size it to the widest shot, or give each shot its own stream; a box that ends inside the frame shows as a patch.
- **Points go out of focus** like everything else, and dim as they blur: with a wide aperture, rain away from the focus distance fades out. Use `streak`, which stays sharp, or a higher `fstop`. A point never draws smaller than about a pixel, so thousands of points far away turn into glitter: keep them near the camera.
- **Reflections.** Points are mirrored by `film.mirrorFloor`; streaks are not.
- Falling snow is `velocity: [0.2, -0.8, 0]`, `sway: 0.15`, `life: 6`.

### Fire

In a wide or medium shot a fire is its light more than its flames: a low mound with an emissive material for the coals, dark logs leaning over it, a warm `PointLight` whose strength flickers (`fire.intensity = 6 + 3 * noise1(t * 9, 4)`), and embers as above. The lake example builds one. A close-up of flames themselves is not solved here; keep the fire at a distance or behind something.

### A beam of light that moves

```js
const pivot = new THREE.Group();                 // at the lamp
pivot.position.set(lx, ly, lz);
scene.add(pivot);
const beam = film.shaft({ from: [lx, ly, lz], to: [lx, ly, lz + 12], width: 1.2, color: 0xfff0c0, opacity: 0.35 });
pivot.attach(beam.group);                        // keeps its place, and now turns with the pivot
film.onUpdate((t) => { pivot.rotation.y = t * 0.5; });
```

`film.shaft` returns `{ group, material }`: a soft-edged glow between two points, which is how a lighthouse lamp, a searchlight, headlights in fog or a projector read. It lights nothing by itself; for the beam to light what it sweeps, add a `THREE.SpotLight` and its `target` to the same pivot, and keep it weak on anything near, or it flashes.

### Imported models and images

```js
import { loadModel } from "./actors.js";
const prop = loadModel("assets/crate.glb", { scale: 1 });   // .glb or .gltf, rigged or not
scene.add(prop.holder);                                     // place and turn the holder
film.onUpdate((t) => prop.setTime(t));                      // only if it has an animation clip: { clip: "Walk" }
```

The render waits for the file. Keep it inside the project (never a remote URL), check its license, and check its scale: many models are in centimeters, so `scale: 0.01`.

A photo or logo on a surface:

```js
const poster = await new THREE.TextureLoader().loadAsync("assets/poster.jpg");   // await: the film waits for the file
poster.colorSpace = THREE.SRGBColorSpace;
const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.9), new THREE.MeshStandardMaterial({ map: poster, roughness: 0.8 }));
```

### Machines, vehicles and props

Build from primitives, one `THREE.Group` per moving part with its origin at the hinge. Then every motion is one line: a wheel turns by `distance / radius`, a door is `group.rotation.y = angle(t)`, a piston is a position along its axis, a crane arm is a parent hinge with a child hinge. Use `speedProfile` and `springTrack` (`references/motion.md`) so parts start, stop and settle like things with weight.

- `rbox(w, h, d, radius, material)` from `film-rig.js` is a box with rounded edges, as a mesh that casts and receives shadows. Chamfer or round every edge that catches light; a perfectly sharp box is the mark of a demo.
- `skinned(geometry, material, { tile, offset, shadow })` from `materials.js` makes a mesh with the material at its real scale; `boxUV(geometry, tile, offset)` does the mapping alone and returns the geometry.
- A curved shell (a hull, a fender, a sail) is a `PlaneGeometry` whose points you move: the lake example's boat and sails are made this way. For a thin shell seen from both sides, clone the material and set `side = THREE.DoubleSide` (`M.*` materials are shared, so clone before changing one).
- A label, a dial or a painted sign is `canvasTexture(w, h, (ctx, w, h) => { ... })` from `film-rig.js`: draw with the 2D canvas API, use the result as a `map`.

### Your own shader or look

Any Three.js material works, including `ShaderMaterial` and `onBeforeCompile`. Give it a `time` uniform and set it in `film.onUpdate((t) => { material.uniforms.time.value = t; })`. The film pass (`film.look`) grades the whole frame afterwards.

### Flat graphics over the film

The project is a HyperFrames composition, so anything HTML can sit above the canvas and animate on the same timeline: a title card, a phone UI, a lower third. Add the element inside `#root` after the canvas, give it `opacity: 0` in its style, and animate it on the `gsap` timeline that `scene.js` registers: `tl.fromTo("#title", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4 }, 6.2)`. The examples do this for captions.

## Keep what you build

A piece that would serve another film is worth keeping. Ask the user, then save it as a kit:

```
<skill-dir>/kits/<name>/
  <name>.js      the module: export function build<Name>(options) -> { root, update(t) }
  README.md      what it is, its options, its real size, what it cannot do, how it was checked
  sheet.jpg      its turnaround sheet
```

Before starting a film, look in `<skill-dir>/kits/` and reuse what fits. A kit is copied into the project next to the rig files, like everything else. To offer a kit to everyone, see `CONTRIBUTING.md` in the repository.

## When something cannot be built here

Say so before starting, and offer the nearest thing that can. The known walls: photoreal humans and faces (use the AI-video reference path in `SKILL.md`), cloth and long hair that simulate, breaking waves and pouring liquid, smoke with real volume, flames in close-up, destruction with thousands of fragments.
