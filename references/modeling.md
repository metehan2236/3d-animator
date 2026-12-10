# Modeling Any Subject

Read this when the hero is not something the kit already ships. The kit has people, a cat, a dog, a fox, a car, a van and a bicycle. Everything else (a whale, a robot, a dragon, a sneaker, a rocket, a mushroom) is modeled for the film, in code, with the tools below. A request for a subject the kit does not have is normal work, not a limit.

The code is in `assets/rig/sculpt.js` and `assets/rig/creatures.js`. The full example is `assets/example-creature-film/scene.js`: a cat on a spacewalk, with a capsule built from hard parts and a fish treat sculpted in three lines.

## Choose the route

| Subject | Route | Start from |
|---|---|---|
| Hard edges: vehicle, machine, product, furniture, building, spacecraft, robot | Three.js primitives, `rbox`, lathes and lofts, with `M.*` materials | `createCar` in `actors.js`, the capsule in the creature example, the set of the street example |
| Soft and organic: animal, creature, mascot, plush toy, fruit, cloud, rock, cartoon character | `sculpt` (+ `createRig` to move it, `fur` for a coat) | This file |
| A cat, dog, fox, or an animal built like them (wolf, lion cub, tiger cub, raccoon) | `createQuadruped`, with your own proportions and coat | `references/motion.md` |
| A specific real design, a likeness, or photorealism | A rigged GLB the user supplies: `loadRigged` | `references/motion.md` |
| Realistic humans | Blocking in code, final picture from an AI video tool | "Realistic people" in `SKILL.md` |

Most heroes mix routes: a robot is hard parts on a `createRig` skeleton; an astronaut cat is a sculpted body with a hard helmet attached to the head bone.

## Before you film it: the turnaround

A new model is checked alone before it goes into the film: six frames around it from close up, plus one of each part that will be in close-up (face, hands, the join between two parts). `assets/turnaround/` is the studio for this:

1. Write the model in its own file, `hero.js`, exporting `buildHero()` that returns `{ root, update(t) }`. The film's `scene.js` imports the same function, so the studio and the film show the same model. `assets/turnaround/hero.js` is a small working example. A module with another name works by changing the studio's one import: `import { buildBoat as buildHero } from "./boat.js";`. The studio puts its floor under the model's lowest point, wherever its origin is.
2. Copy `assets/turnaround/turnaround.js` into the project and point the last `<script>` of `index.html` at it instead of `scene.js`.
3. `npx hyperframes snapshot --at 0.5,1.5,2.5,3.5,4.5,5.5 --no-end --timeout 240000` gives front, front three-quarter, side, back three-quarter, back and top. The studio sizes its light, floor and camera to the model.
4. Fix and repeat until every view holds up, then point `index.html` back at `scene.js`.

For a model that already sits in a finished set, `film.turnaround({ center: [x, y, z], radius })` as the last camera call in `scene.js` gives the same six views in the film's own light. This catches most problems in two minutes, while they are still cheap: a part that floats, a hole, a flat side, a color seam, eyes buried in fur, a leg that bends the wrong way. Pose it at its extremes too: the widest stride, the full turn of the head, the open mouth.

Model at real scale, in meters, +Y up, +Z forward. Build the rest pose in whatever stance the film mostly shows (a penguin that slides on its belly can be modeled lying down); the rig only needs the joints of that pose. Look at reference: write down the real size and the three or four proportions that make the subject recognizable (a fox is its tail, ears and snout; a whale is its head and flukes) before any code.

## Sculpt: soft shapes from balls and limbs

`sculpt` takes a list of parts and returns one smooth skin. The parts melt into each other, the way clay does.

```js
import { sculpt, createRig, chain, fur } from "./sculpt.js";

const pear = sculpt([
  { at: [0, 0.045, 0], r: 0.045 },                       // a ball: center and radius
  { at: [0, 0.1, 0], r: [0.028, 0.035, 0.028] },         // an ellipsoid: three radii
  { from: [0, 0.13, 0], to: [0.008, 0.16, 0], r: [0.006, 0.004] }, // a limb: a capsule that can taper
], { voxel: 0.002, blend: 0.02, material: M.plastic({ tint: 0x9fb53a }) });
scene.add(pear);
```

Parts:

| Field | Meaning |
|---|---|
| `at`, `r` | A ball. `r` is one radius or `[rx, ry, rz]`. `rot: [x, y, z]` turns an ellipsoid (radians, applied in x, y, z order) |
| `from`, `to`, `r` | A limb. `r` is one radius or `[r0, r1]` to taper |
| `blend` | How far this part melts into its neighbors, in meters. Small is a crease, large is a smooth flow |
| `cut: true` | Carves the shape out of everything listed before it: an eye socket, a mouth, a nostril |
| `bone` | The rig bone this part follows |
| `reach` | How far this part's bone still pulls on neighboring skin, in meters. Raise it when a joint creases sharply, lower it when a limb drags the body with it. Also an option for the whole sculpt |
| `tag` | Any label of yours. It comes back in `colorAt` and `furAt` as `info.part.tag` |

`chain(points, radii, extra)` returns a run of limbs through a list of points: a tail, a neck, a tentacle, a horn. `extra.bone` can be an array with one bone per segment.

Options:

| Option | Meaning |
|---|---|
| `voxel` | Detail size in meters. About 1/60 of the subject's length is plenty. Halve it for a hero close-up. The cost grows with the cube: a 0.5 m cat at 0.005 builds in a fraction of a second; an error tells you if the value is too fine for the size |
| `blend` | The default melt between parts |
| `rig` | A skeleton from `createRig`. The result is then a `SkinnedMesh`, already added to `rig.root` |
| `colorAt(p, info)` | Returns a color (hex or `THREE.Color`) for the surface point `p` (a `Vector3` in the rest pose). Use it with `vertexColors: true` on the material |
| `furAt(p, info)` | Returns 0..1: how long the fur is there. 0 on a nose, eyelids and paw pads |
| `info` | `info.part` is the nearest part (so `info.part.tag` is your label) and `info.normal` the surface direction there, a `Vector3`: `info.normal.y < -0.3` is an underside |
| `material` | Any material. An `M.*` material is mapped at its true scale |

Color changes look jagged if they switch at a hard threshold, because color is stored per vertex. Blend across a few voxels: `tint.copy(belly).lerp(back, smoothstep(0.95, 1.1, p.y))` (`smoothstep` is in `motion.js`).

## A skeleton, and motion as a function of time

`createRig` takes the joints of the rest pose. Every bone rests unrotated, so a rotation you set is always relative to the rest pose.

```js
const rig = createRig({
  body:  { at: [0, 1.2, 0] },
  head:  { at: [0, 1.25, 1.1], parent: "body" },
  tail1: { at: [0, 1.2, -1.0], parent: "body" },
  tail2: { at: [0, 1.2, -1.9], parent: "tail1" },
  tail3: { at: [0, 1.2, -2.6], parent: "tail2" },
  finL:  { at: [0.55, 0.95, 0.5], parent: "body" },
  finR:  { at: [-0.55, 0.95, 0.5], parent: "body" },
});

const belly = new THREE.Color(0xd9dde0);
const back = new THREE.Color(0x2f4f6b);
const tint = new THREE.Color();
const whale = sculpt([
  { at: [0, 1.2, 0.1], r: [0.62, 0.6, 1.25], bone: "body" },
  { at: [0, 1.22, 1.15], r: [0.52, 0.5, 0.75], bone: "head", blend: 0.3 },
  ...chain([[0, 1.2, -0.9], [0, 1.2, -1.9], [0, 1.2, -2.6]], [0.42, 0.22, 0.1], { bone: ["tail1", "tail2"], blend: 0.2 }),
  { at: [0, 1.2, -2.75], r: [0.55, 0.05, 0.22], bone: "tail3", blend: 0.08 },   // flukes
  { from: [0.5, 0.95, 0.5], to: [1.05, 0.7, 0.2], r: [0.16, 0.07], bone: "finL", blend: 0.1 },
  { from: [-0.5, 0.95, 0.5], to: [-1.05, 0.7, 0.2], r: [0.16, 0.07], bone: "finR", blend: 0.1 },
], {
  voxel: 0.04,
  blend: 0.15,
  rig,
  colorAt: (p) => tint.copy(belly).lerp(back, Math.min(1, Math.max(0, (p.y - 0.95) / 0.15))),
  material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }),
});
scene.add(rig.root);

// Rigid extras ride on a bone: eyes, teeth, claws, a collar, a hat, a helmet.
const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.1 }));
rig.attach("head", eye, [0.47, 1.2, 1.35]);

// Motion is a pure function of time, set on the bones.
film.onUpdate((t) => {
  rig.root.position.set(0, 0.25 * Math.sin(t * 0.5), t * 0.8);
  const beat = t * 2.2;
  rig.bones.tail1.rotation.x = 0.22 * Math.sin(beat);
  rig.bones.tail2.rotation.x = 0.3 * Math.sin(beat - 0.8);      // each joint a little later: the wave travels
  rig.bones.tail3.rotation.x = 0.35 * Math.sin(beat - 1.6);
  rig.bones.head.rotation.x = -0.05 * Math.sin(beat + 0.6);
  rig.bones.finL.rotation.z = 0.25 * Math.sin(t * 0.9);
  rig.bones.finR.rotation.z = -0.25 * Math.sin(t * 0.9);
});
```

This block was rendered as written: it gives a blue whale with a pale belly whose tail beats.

The rig:

| Member | Job |
|---|---|
| `rig.root` | Add this to the scene. Move and turn the whole subject with it |
| `rig.bones.<name>` | A `THREE.Bone`. Set `rotation` from `t` |
| `rig.attach(bone, object, at)` | Fixes a rigid mesh to a bone at a rest-pose position |
| `rig.ik(upper, lower, end, target, pole)` | Two-bone reach: bends `upper` and `lower` so that `end` lands on `target` (`[x, y, z]` in the rig's space), with the middle joint pushed toward `pole` (a direction, `[x, y, z]`). For planted feet and hands that hold something. `createQuadruped` in `creatures.js` shows the whole pattern |
| `rig.posOf(rig.bones.head)`, `rig.quatOf(...)` | Where a bone is now, in the rig's space (they take the bone, not its name) |

Which way a rotation turns, for a subject facing +Z: `rotation.x` positive pitches a bone's forward end down (a nod, a tail dipping); `rotation.y` positive turns it toward the subject's left (+X); `rotation.z` positive rolls its left side up. Paired limbs on the two sides need opposite signs for `y` and `z` to move as mirror images: the whale's fins above use `+0.25` and `−0.25`.

How things move, briefly:

- **Swimmers and snakes:** a wave down the spine, each joint a little later than the one before.
- **Flyers:** wings on two bones each side, flapping with the tip late; the body rises on the downstroke.
- **Walkers with feet on the ground:** the feet must stay where they land, so use `rig.ik` and take the step phase from the distance traveled, never from time alone. Read `prowler` and `pose` in `creatures.js` before writing your own.
- **Hoppers and bouncers:** `bounces` from `motion.js` gives the arcs; squash on contact with `.impact(t)`.
- **Everything alive:** breathes, blinks and shifts. A hero that holds perfectly still looks like a prop.

## Fur

```js
fur(mesh, { length: 0.012, layers: 24, density: 600 });
```

`fur` grows a short coat on any mesh that has normals, skinned or not. It draws the mesh again in thin shells, so it costs `layers` extra draws of that mesh.

| Option | Meaning |
|---|---|
| `length` | Meters at full length. 0.008–0.02 for a cat or dog. Longer than about 0.04 the shells start to show as layers |
| `layers` | 16 reads at a distance, 26–28 holds a close-up |
| `density` | Strands per meter. 380 is plush, 700–950 is fine fur and needs a close camera |
| `thickness`, `rootShade` | Strand width, and how dark the coat is at the skin |
| `tip`, `tipMix` | A second color toward the tips |
| `comb` | Bends the tips, in the rest pose: `[0, -0.5, 0]` droops, `[0, 0, -0.6]` sweeps back |

Fur takes its color from the mesh's vertex colors, so the coat pattern is `colorAt`.

Limits, plainly: this is short, dense fur, good for cats, dogs, foxes, bears, plush toys and moss. It is not long hair, a mane, feathers or wool that hangs and swings. For those, model the mass as sculpted shapes (a mane as a soft collar, feathers as overlapping flat limbs) and put short fur on top if needed.

## Pitfalls

All of these happened while the kit was built.

| Symptom | Cause | Fix |
|---|---|---|
| Fur looks like sparse spikes | `density` too low for the camera distance, or strands too thin | Raise `density` (to 600–950 up close) and `thickness` |
| Dark skin shows between strands | Base color much darker than the fur | Keep the mesh's own color close to the coat color; raise `rootShade` |
| Eyes sit in a dark pit, or fur covers them | Socket cut too deep; fur at full length round the eye | Cut the socket barely smaller than the eyeball; return a low `furAt` near the eyes |
| White shows around the iris from the side | Eyeball painted with a white sclera | Animals show almost none: paint the eyeball dark outside the iris |
| Jagged color edge | Color switched at a hard threshold | Blend the two colors across a few voxels |
| Surface is lumpy or a thin part vanishes | `voxel` larger than the part | A part needs a radius of at least 1.5 voxels; lower `voxel` or thicken the part |
| Skin tears or collapses at a joint | The part crosses the joint but follows one bone | Split the part at the joint and give each half its bone |
| A pale part vanishes against a pale body | Same color on both | Give ears, paws or the tail tip the darker coat color |
| Small hard prop (pellets, screws, crumbs) reads as dirt in the wide shot | Too small for the frame | Remove it from the wide shot or make it larger and fewer |
| Stars or tiny lights turn into clusters of dots when out of focus | Plain `Points` or tiny meshes do not blur | Use `film.sparks`, which grows and dims like real bokeh |
