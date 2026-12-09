# Motion of People, Vehicles and Objects

Read this when making a film with motion. The code is in `assets/rig/actors.js`, `assets/rig/creatures.js` and `assets/rig/motion.js`. The full examples are `assets/example-street-film/scene.js` (people, vehicles, objects) and `assets/example-creature-film/scene.js` (an animal).

## Choreography first

Before camera and materials, settle the question of who, where and when. Only then can you prevent collisions.

1. **Pin the main event in time:** Fix the moment that is the heart of the film (`BRAKE_T`, `STOP_T`). Compute everything else backward from it. The taxi's start point comes out of the brake moment and the place where it stops; it is not guessed by hand.
2. **Check the paths:** Pedestrians must not pass through the stairs, the runner through the car, or the camera through an object. Look from above: add `film.overhead({ center: [x, 0, z], height: 25 })` as the last camera call in `scene.js`, snapshot the key moments, then remove it.
3. **Give every event a cause:** The ball drops, the courier swerves, the taxi brakes, the birds take off. Random motion is noise; motion with a cause is story.
4. **Keep the background alive:** People walking, cars passing, trees swaying. But slow and small enough not to distract in the wide shot.

## The invariant rule

Everything is a pure function of time. A frame is requested in any order, several times. Anything that needs accumulation (phase, spring) is turned into a table at setup: `speedProfile`, `springTrack` and `walker` do this themselves.

## People

```js
const person = createCharacter({
  height: 1.7, build: 0.92, head: 1,
  skinTone: 0xa66b45, hairStyle: "bun", hairColor: 0x15100c,   // short bob long bun curly bald
  top: M.nylon({ tint: 0x128a86 }), bottom: M.denim(), shoes: 0xf04e30,
  sleeves: "short", legs: "long", hat: "cap", backpack: M.leather(),
});
scene.add(person.root);
const w = walker(person, groundPath([[-30, 0, 5], [30, 0, 5]]), [[0, 1.4], [40, 1.4]]);
film.onUpdate((t) => w.update(t));
```

- **Speed determines everything:** `gaitForSpeed(v)` derives stride length, arm swing, forward lean and bounce from the speed. 1.2–1.6 m/s is a walk, 3.5–5 m/s is a run. Changing the speed keys turns the walk into a run.
- **No foot sliding:** Phase comes from the distance traveled. Do not set `phase` by hand; the feet will slide.
- **Story poses:** Override with `person.pose({...})` or `w.update(t, {...})`: `crouch` (meters), `lean` (radians), `twist`, `headYaw`, `headPitch`, `footL`, `footR`.
- **Holding something:** `handR: { pos: [x, y, z], w: 0..1, pitch }`. The position is in body space (root between the feet, +Z forward). If `w` goes smoothly from 0 to 1, the hand reaches there. Convert a world position with `toBody` (it is in the example).
- **Carrying an object:** The object tells its own story in a single function such as `ballPos(t)`: it drops, rolls, goes into the hand, is thrown. The hand position is computed first.
- **Seated and driving or riding person:** `hipsOffset`, `footL/R` and `handL/R` give all of it. `rider` and `createCar({ driver })` use this. A seated person's head must not go past the roof: hips at about 0.5 m.

### Pitfalls

All of these actually happened while making the example film. If you see one, look here first.

| Symptom | Cause | Fix |
|---|---|---|
| Person faces the wrong way, their shoe sticks out through the vehicle door | `pose()` also sets `yaw` on every call; its default is 0 | Pass `pose({ yaw })`. For a seated driver, `yaw: Math.PI / 2` |
| Hat or head sticks out through the roof | Hips are high, or the seat is where the roof drops | Hips at 0.5 m; move the driver to the highest point of the roof |
| Foot sticks out under the vehicle | Foot target is below the vehicle floor | `footL/R` at least above the bottom of the body |
| Pedestrian passes through the stairs or an object | Straight path, obstacle not accounted for | Add a waypoint to the path that goes around the obstacle |
| Person is not holding the object, their hand is in mid-air | Hand target is not in body space | Convert the world position with `toBody`, ease it with `w` |
| Jagged edge at waist level | Top and bottom garments have the same radius | Keep the hem on the outside |
| Skull shows through the hair | Cap is smaller than the skull | Increase the radius, move it up |
| Head is cut off in the frame | Lens is long, subject is close | Body height at 70% of the frame: about 4.5 m with a 35mm lens |
| Something dark passes in front in a close-up | A parked vehicle is in the path of the tracking camera | Clear the camera path |
| A variable with the same name gets overwritten | A function parameter shadows the outer constant | Give constants uppercase and distinct names |
| Driver is not visible while the caption describes them | Steering wheel is in front of the face, phone is below the door line | Move the steering wheel below the chin and the held object up to window level |
| Odd hole or extra part on a new vehicle body | Loft end is open, part is outside the body surface | Add a nose cap; position the part according to the body width at that height |

### The quality limit, plainly

These bodies are at stylized animated film quality: a toy and short-film look, without overstating it. They do not give photorealistic humans; do not expect acting in a facial close-up. Tell the user this up front.

If a realistic character or a specific costume is needed, load a rigged model:

```js
const hero = loadRigged("assets/person.glb", { clip: "Walk" });
scene.add(hero.holder);
film.onUpdate((t) => { hero.setTime(t); hero.holder.position.set(...w.at(t).pos); });
```

The user supplies the model file, or you download it after verifying its license. Put the file in the project; do not load it from a remote URL at render time. This path was tested with a small test model with bones: bone bending, time-driven clip playback, shadows and reflections work. On first use with a real human model, check the scale, the orientation axis and the clip names (`state.clips`). If thin parts such as a belt or hair produce shadow noise, turn off `castShadow`.

Frame for the camera: motion in wide and medium shots; hands, feet and objects in close-ups. A facial close-up is the weak link on a stylized body.

## Animals

```js
import { createQuadruped, prowler } from "./creatures.js";

const cat = createQuadruped({ species: "cat", coat: { pattern: "tabby" }, eyes: 0x9fb53a });
scene.add(cat.root);
const stroll = prowler(cat, groundPath([[-3, 0, 1], [3, 0, 1]]), [[0, 0.5], [6, 0.5], [7, 1.3]]);
film.onUpdate((t) => stroll.update(t, { head: cat.aim([0, 0.3, 4]) }));
```

- **Species:** `"cat"`, `"dog"`, `"fox"`, or your own proportions (import `SPECIES` too): `createQuadruped({ species: { ...SPECIES.fox, size: 1.9, tailGirth: 1.4, snout: 2.3 }, coat: { pattern: "solid", base: 0x6f737b, light: 0xd8d8d8 } })` is the start of a wolf. Own proportions always need a turnaround check. `size` scales the whole animal (cat 1, about 0.5 m long); the rest reshape it: `leg`, `body`, `girth`, `neck`, `head`, `snout`, `ear` (`"point"` or `"flop"`), `earSize`, `tail`, `tailGirth`, `eye`, `fur` (coat length in meters), `pupil` (`"slit"` or `"round"`), `whiskers`.
- **Coat:** `pattern` is `"tabby"`, `"tuxedo"`, `"solid"`, `"points"`, `"fox"` or `"patch"`; `base`, `dark` and `light` override its three colors. A gray solid coat with a pale belly: `{ pattern: "solid", base: 0x6f737b, light: 0xd8d8d8 }`.
- **`detail`:** 1 for the hero; 0.6 for a background animal (coarser skin, fewer fur shells, much cheaper).
- **Speed determines the gait:** `quadGaitForSpeed(v, size)` goes from a four-beat walk to a trot as the speed rises (around 1 m/s for a cat, 1.4 m/s for a dog). There is no gallop: for a chase, keep the run short, cut away, or follow the head and shoulders.
- **No foot sliding:** As with people, phase comes from the distance traveled and each paw is planted by IK. Measured on all three species at walk and trot: a planted paw moves less than 4 mm/s.
- **Story poses:** `cat.pose({...})` or `stroll.update(t, {...})`:

| Key | Meaning |
|---|---|
| `pos`, `yaw` | Place and heading of the animal |
| `head` | `[yaw, pitch, tilt]`. `cat.aim(worldPoint)` returns the values that look at a point |
| `gaze`, `blink`, `ears` | Eyes `[yaw, pitch]`, lids 0..1, ears `[left, right]` from 0 pricked to 1 flat |
| `tail` | `{ lift, curl, sway, swayAmp }`; `sway` is a phase in cycles, so pass `t * 0.4` |
| `crouch`, `arch`, `bend`, `roll` | Lower the body (meters); arch or hollow the back; bend into a turn; roll |
| `feet` | `{ FL, FR, HL, HR }`: a paw target `[x, y, z]` in body space, or `{ pos, pitch, w }` to blend it in. A paw that bats, digs, steps onto something or is offered |
| `float`, `swim` | `float: 1` lets the legs go loose (zero gravity, a fall, being carried); `swim` is the phase of a slow paddle |
| `life` | Pass `t`: breathing, blinks, ear flicks and tail drift on their own. `prowler.update` sets it for you |

- **Sitting, lying, jumping:** not built in. Build them from `crouch`, `arch`, `feet` and `pos`, check the pose in a turnaround, and cut around what does not hold up. A jump is `bounces` for the body's arc with `float` rising in the air.
- **Things it wears or holds:** attach rigid objects to a bone with `cat.rig.attach("head", helmet, at)`, where `at` is a position in the rest pose (`cat.rig.joints.head.at` is the joint itself). The creature example does this for the helmet, the collar and the pack.
- **Cost:** one hero animal at `detail: 1` draws its skin about 27 times (26 fur shells). Two or three heroes are fine; a herd needs `detail: 0.5–0.6` and distance.
- **Another kind of animal** (bird, fish, insect, dinosaur, biped creature): model it with `sculpt` and `createRig`; see `references/modeling.md`.

## Vehicles

```js
const taxi = createCar({ color: 0xe0a400, taxi: true, driver: person, plate: "TAXI 28" }); // type: sedan | van
const drive = driver(taxi, path, [[13, 12], [18.7, 12], [20.2, 0]], { from: 12, to: 31, lockBelow: { at: 18.8 } });
film.onUpdate((t) => drive.update(t));
```

- **Speed keys are the physics:** The shorter the interval between two keys, the more abrupt it is. Nose dive, squat and sway are computed from this speed by a spring; they are not animated by hand.
- **Brake lights** come on automatically from the acceleration. **Wheels** turn from the distance; `lockBelow` locks them. **Steering** comes from the curvature of the path.
- **The path** is in meters, via `groundPath`. Use `z` for traffic direction and lane.
- **Bicycle:** `rider(createBicycle(), person, path, speedKeys)`. Pedals, feet, hands and cornering lean are automatic.
- For other vehicles such as a motorcycle, bus or boat, take the structure of `createCar` as the example: body inside `bodyPivot`, wheels outside, motion in a `driver` function.

## Objects

| Tool | Job |
|---|---|
| `bounces([[t, [x,y,z]], ...])` | Write only the contact moments; gravity fills in the arcs. `.impact(t)` for squash and sound |
| `film.burst({ at, origin, count, speed, up, dir, spread, life, stagger, gravity, floor, color, size, seed })` | Water, sparks, dust. Each particle is a ballistic curve. `origin` is `[x, y, z]` or a function of `t` (the cloud then travels with it); `speed` and `up` are `[min, max]` in m/s, sideways and upward; `dir` is an `[x, z]` velocity added to every particle; `stagger` spreads the launch over that many seconds; particles vanish after `life` seconds or below `floor` |
| `film.sparks({ count })` | Small moving bright points |
| `springTrack(input, opts)` | Overshoot and oscillation: suspension, a bouncing sign, a swinging lamp |
| `speedProfile(keys)` | Speed, distance and acceleration |

Keep water and dust particles dull (`color` 0.3–0.5). If they are bright they look like white dots.

Particles add light to what is behind them, so they show against a dark or mid-toned background and disappear against snow, sand or a bright sky. On a bright ground, frame the spray against something darker (the subject, a shadow, the water), or build it from a few small meshes whose positions are a function of `t`.

## Camera on a moving subject

- `track: (t) => ({ pos, look, lens, fstop, focus, roll })` is computed from the subject's position and does not drift off the subject.
- Follow a fast subject side by side: the background streaks past, the subject stays sharp. This is where the sense of speed comes from.
- Use cuts in action. A single camera with no cuts is good in narrated films; in action the eye reads the cause from the cut. `setShots` cuts at every `at` value.
- With a telephoto lens (85mm+), a distant object grows fast and gives a sense of danger.
- A brief close-up before the collision, then silence. Cut the sound and the music together.
