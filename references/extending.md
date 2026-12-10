# Beyond the Kit

Read this when the idea needs something the skill does not ship: a kind of place, creature, machine, effect or look. The kit is a starting stock, not a boundary. The rule for every film: **do not shrink the idea to fit the kit; build the missing piece.** Everything in `assets/rig/` was made this way, and the same tools are open to you.

## What every new piece must obey

1. **A pure function of time.** Position, rotation, color, a shader uniform: each is computed from `t`. No `+=`, no `Math.random()` (use `rng(seed)`), no clocks. Frames are rendered out of order and several times each.
2. **Real scale.** Meters. Look up the real size before modeling.
3. **A module of its own.** One file that exports a build function returning `{ root, update(t) }`. The film imports it; so does the turnaround studio.
4. **Checked alone first.** `assets/turnaround/` for a model, `film.overhead()` for a layout, a 16-sample snapshot for a material or effect, before it goes into a shot.

Any number of modules can call `film.onUpdate(fn)` and `film.onFrame(fn)`; they all run, in the order they were added.

## What you want, and how to build it

| You need | Build it with | Where |
|---|---|---|
| A creature, character or soft object | `sculpt`, `createRig`, `fur` | `references/modeling.md` |
| A hard object, machine or vehicle | Three.js geometry, `rbox`, `M.*`, groups as hinges | below |
| A specific real design, a likeness | An imported model: `loadModel` | below |
| Hills, dunes, a valley, a sea floor | `terrain` with a height function | below |
| A forest, a field of rocks, a stadium of seats | `instances` | below |
| A lake, a sea, a river surface | `waterSurface` (moves) or `M.water` (still) | below |
| Rain, snow, embers, bubbles, a fountain, a trail | `film.stream` | below |
| A splash, an impact, a puff | `film.burst` | `references/motion.md` |
| Fire | Embers with `film.stream`, a flickering light, glowing logs | below |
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

`height(x, z)` is yours: add a basin for a lake, a flat pad for a house, a ridge with `fbm2(..., { ridged: true })`. Call the same function to stand anything on the ground: `tree.position.set(x, ground(x, z), z)`. `land.normalAt(x, z)` is the way the ground faces there; `car.quaternion.setFromUnitVectors(car.up, land.normalAt(x, z)); car.rotateY(heading);` lays a car on the slope. Dividing `x` and `z` by a larger number makes broader hills. The material is mapped from above, so near-vertical faces stretch: build cliffs and boulders as separate geometry.

An outdoor set still needs depth: near (grass tufts, a rock, a branch crossing the frame), the action, far (tree line, hills), and the sky. Raise `film.camera.far` for anything beyond 60 m.

### Many copies of one thing

```js
const r = rng(11);
const spots = [];
while (spots.length < 150) {
  const x = (r() - 0.5) * 80, z = (r() - 0.5) * 80, y = ground(x, z);
  if (y > 0.4) spots.push([x, y, z, 0.7 + r() * 0.9, r() * 6.28]);      // skip the lake
}
const crowns = instances(new THREE.ConeGeometry(0.9, 3.2, 9).translate(0, 2.6, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), spots.length);
crowns.each((i, o) => { const s = spots[i]; o.position.set(s[0], s[1], s[2]); o.rotation.y = s[4]; o.scale.setScalar(s[3]); });
spots.forEach((s, i) => crowns.tint(i, new THREE.Color().setHSL(0.3, 0.45, 0.14 + s[3] * 0.06)));
scene.add(crowns.mesh);
```

One call draws them all, so hundreds cost little. `each` gets a `THREE.Object3D` per copy; call it again from `film.onUpdate` with `t` to move them (a flock, falling leaves, a crowd of props). Vary size, turn and color, or the eye sees the repeat. To use an `M.*` material, give the geometry real-scale mapping first: `boxUV(geometry, tile)`.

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

Wave `height` is crest to trough. A pond is one or two waves a few centimeters high; open sea is three or four, up to a meter, with lengths of 8–40 m. Height above about a seventh of the length looks like jelly. `film.mirrorFloor` reflects in one flat plane, so keep mirrored waves under about 10 cm, or a reflection slides away from the thing that casts it; for bigger waves leave the mirror out and let the water reflect the baked sky (`film.bakeEnvironment`). There is no foam, breaking surf or flow around objects: suggest them with `film.burst` at the bow and `film.stream` for spray.

### Streams of particles

```js
// Rain from 4 s on: many, fast, dim, drawn as streaks, gone at the ground.
film.stream({ origin: [0, 9, 4], area: [30, 0, 30], count: 5000, life: 0.9, velocity: [1.2, -10, 0], spread: 0.3, from: 4, floor: 0, color: [0.22, 0.25, 0.3], streak: true });
// Embers rising from a fire.
film.stream({ origin: [x, y + 0.35, z], area: [0.2, 0.1, 0.2], count: 26, life: 2.4, velocity: [0.15, 1.0, 0], spread: 0.25, sway: 0.12, color: [4.5, 2.0, 0.5], size: 0.006 });
```

| Option | Meaning |
|---|---|
| `origin`, `area` | Where particles are born: a point `[x, y, z]` and the box around it. `origin` can be a function of `t`; particles then stay where they were born, which makes a trail behind a moving thing |
| `count`, `life` | How many exist at once, and how long each flies before it starts again |
| `velocity`, `spread` | Speed in m/s, and how much each particle differs from it |
| `gravity`, `sway` | Downward acceleration (negative rises faster and faster); a slow sideways wander in meters |
| `from`, `to` | When the flow runs, in film seconds |
| `floor` | Particles below this height are hidden |
| `color`, `size` | Light, as `[r, g, b]` (above 1 glows through bloom), and size in meters |
| `streak` | `true` draws each particle as a thin line along what it travels while the shutter is open: rain, sparks off a grinder. `size` does not apply. Use it for anything faster than about 3 m/s, which as points breaks into a row of dots |
| `seed` | Another number, another arrangement. No two flights of a particle are alike, so a flow does not visibly loop |

A fire in a wide or medium shot is its light more than its flames: a warm `PointLight` whose strength flickers (`glow.intensity = 5 + 3 * noise1(t * 9, 4)`), embers as above, and logs with an emissive material. A close-up of flames themselves is not solved here; keep the fire at a distance or behind something.

Particles add light. They show against anything darker than themselves and vanish against a bright daytime sky, snow or sand: frame rain against trees, hills and a dusk or overcast sky, snow against a night sky. Rain reads from a few thousand streaks over the area the camera sees; raise `color` before raising `count`. Falling snow is `velocity: [0.2, -0.8, 0]`, `sway: 0.15`, `life: 6`. For dark or solid bits (ash, leaves, confetti, gravel) use `instances` with small meshes moved by `t`.

### Imported models and images

```js
import { loadModel } from "./actors.js";
const prop = loadModel("assets/crate.glb", { scale: 1 });   // .glb or .gltf, rigged or not
scene.add(prop.holder);                                     // place and turn the holder
film.onUpdate((t) => prop.setTime(t));                      // only if it has an animation clip: { clip: "Walk" }
```

The render waits for the file. Keep it inside the project (never a remote URL), check its license, and check its scale: many models are in centimeters, so `scale: 0.01`. A photo or logo on a surface is `new THREE.TextureLoader().load("assets/poster.jpg")` on a material's `map`, with `colorSpace = THREE.SRGBColorSpace`.

### Machines and mechanisms

Build from primitives (`rbox` for rounded boxes, cylinders, lathes, extrusions), one `THREE.Group` per moving part with its origin at the hinge. Then every motion is one line: a wheel turns by `distance / radius`, a door is `group.rotation.y = angle(t)`, a piston is a position along its axis, a crane arm is a parent hinge with a child hinge. Use `speedProfile` and `springTrack` (`references/motion.md`) so parts start, stop and settle like things with weight. Chamfer or round every edge that catches light; a perfectly sharp box is the mark of a demo.

### Your own shader or look

Any Three.js material works, including `ShaderMaterial` and `onBeforeCompile`. Give it a `time` uniform and set it in `film.onUpdate((t) => { material.uniforms.time.value = t; })`. The film pass (`film.look`) grades the whole frame afterwards.

### Flat graphics over the film

The project is a HyperFrames composition, so anything HTML can sit above the canvas and animate on the same timeline: a title card, a phone UI, a lower third. Add the element inside `#root` after the canvas and animate it on the `gsap` timeline that `scene.js` registers (`tl.fromTo("#title", { opacity: 0 }, { opacity: 1, duration: 0.4 }, 2.0)`). The examples do this for captions.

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
