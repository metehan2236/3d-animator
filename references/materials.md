# Materials

The code is in `assets/rig/materials.js`. It needs no image files and no licenses; everything is generated in code. To see them all, render the `assets/material-swatches/` project.

## Three rules

1. **Real scale:** Texel density is given in meters (`tile`), not per object. A brick is the same size on every wall. Use `skinned(geometry, material)` or `boxUV(geometry, tile)`; raw `BoxGeometry` UVs stretch the texture.
2. **The maps must agree:** Color, roughness and bump describe the same thing. Mortar is dark, rough and recessed all at once. A single color and a single roughness look like plastic.
3. **Keep the bump low:** `normalScale` is usually 0.3–1. A high value looks like a relief carving. This is the most common mistake in the first test.

## Library

| Surface | Function | Key settings |
|---|---|---|
| Asphalt | `M.asphalt` | `wet` 0–1 wetness, `puddles` 0–1 puddles |
| Concrete | `M.concrete` | `tint`, `wet` |
| Sidewalk | `M.pavers` | `slabs`, `tile`, `wet` |
| Brick | `M.brick` | `palette`, `mortar`, `soot` |
| Plaster | `M.plaster` | `tint`, `grime` |
| Wood | `M.wood` | `planks`, `gloss` |
| Painted metal | `M.paintedMetal` | `wear` scratches and peeling |
| Brushed metal | `M.brushedMetal` | |
| Chrome | `M.chrome` | `roughness` |
| Car paint | `M.carPaint` | `color`, `flake` |
| Glass | `M.glass` | `tint`, `opacity` |
| Plastic | `M.plastic` | `roughness` |
| Tire | `M.tyre` | |
| Denim | `M.denim` | `tint` |
| Knit | `M.knit` | `tint` |
| Cotton | `M.cotton` | `tint` |
| Nylon | `M.nylon` | `tint` |
| Leather | `M.leather` | `tint` |
| Skin | `M.skin` | `tint` |
| Hair | `M.hair` | `tint` |
| Rubber ball | `M.rubberBall` | `tint` |
| Leaf | `M.leafy`, geometry `leafGeometry()` | `tint` |
| Snow | `M.snow` | `tint` |
| Ice | `M.ice` | `snow` 0 bare ice to 1 mostly covered, `tint` |
| Water | `M.water` | `tint`, `chop` 0.5 calm lake to 2 rough sea |
| Sand | `M.sand` | `ripples` 0 smooth beach to 1 dune, `tint` |
| Grass | `M.grass` | `dry` 0 lush to 1 straw, `tint` |
| Rock | `M.rock` | `strata` 0 boulder to 1 layered cliff, `tint` |
| Soil | `M.soil` | `wet` 0 dry to 1 mud, `tint` |

Calling again with the same parameters returns the same material, at no extra cost. A different `seed` gives a different pattern: for two buildings side by side, change the brick `seed` value. Every function also takes `tile` (meters per repeat) and `seed`, and nearly all take `tint`, the base color. The materials are shared: to change one for a single object (`side`, `transparent`), `clone()` it first.

`skinned(geometry, material, { tile, offset, shadow })` returns a mesh with the material at its real scale, casting and receiving shadows unless `shadow: false`. `boxUV(geometry, tile, offset)` does the mapping alone and returns the geometry, for `instances` or your own mesh.

Nature surfaces are ground cover seen from standing height. Grass has no blades and water does not move: for a shot at ground level add real geometry on top (tufts, pebbles, drifts), and for waves or a wake move a plane's vertices as a function of `t`. Water and bare ice get most of their look from the sky they reflect, so set the sky first and give them `film.mirrorFloor`.

## A surface of your own

If the library lacks a surface (moss, bark, rust, lava, carpet), write it the way the library's own are written: noise fields in, one function that sets color, height and roughness together, a material out. The helpers are exported from `materials.js`:

```js
import { field, speckle, bake, standard, hex } from "./materials.js";

function moss({ tint = 0x4a6a2a, tile = 1.5, size = 512 } = {}) {
  const lump = field(size, 8, 4, 1);          // tileable noise 0..1: (size, cells across the tile, octaves, seed)
  const fuzz = field(size, 90, 2, 2);
  const c = hex(tint);                        // the color as [r, g, b]
  const maps = bake(size, (x, y, p) => {      // called once per pixel; fill in p
    const i = y * size + x;
    const tone = 0.6 + lump[i] * 0.5 + fuzz[i] * 0.15;
    p.r = c[0] * tone;
    p.g = c[1] * tone;
    p.b = c[2] * tone;
    p.h = lump[i] * 0.7 + fuzz[i] * 0.3;      // height: the bump comes from this
    p.rough = 0.85 + fuzz[i] * 0.1;           // p.metal = 1 for bare metal
  });
  return standard(maps, { tile, normalScale: 0.6 });
}
const MOSS = moss();                          // build once, at the top of scene.js, never per frame
```

`field(size, period, octaves, seed, persistence, periodY)` gives broad shapes at a small `period` and grain at a large one; a `periodY` different from `period` stretches it into fibers or streaks. `speckle(size, cells, chance, minRadius, maxRadius, seed)` scatters round spots (pits, pebbles, flakes). Do not threshold noise to draw cracks or veins: it gives worm shapes. `size` is the texture size in pixels: 512 for small things, 1024 for ground and walls.

## Light reveals the material

- **Light the scene first:** `skyDome` gives contact shadows and softness; `softLight` gives a real sun edge. Without the two, even the best texture looks flat. With fewer than 16 subframes the result stays harsh.
- **Reflections must be real:** Once the scene is built, call `film.bakeEnvironment(position, strength)`. Paint, glass and chrome reflect that scene. A studio environment is noticed immediately in an exterior shot.
- **Wet ground:** `film.mirrorFloor(mesh)` adds real reflection. Smooth areas reflect sharply, rough ones reflect blurred. Do not leave the hero puddle to chance; place it as a separate shape.
- **Glass:** A car window is reflection first, and shows the interior second. Glass that is too transparent looks as if it is not there.
- **Shop window:** A flat color looks like a wall. Draw the interior and light it from inside: shelf, lamp, depth. `shopInterior` in the example.

## Common material mistakes

| Symptom | Cause | Fix |
|---|---|---|
| Surface looks embossed | `normalScale` or `normalStrength` is high | Lower it |
| Texture is stretched | Raw UVs | `skinned` or `boxUV` |
| Camouflage pattern | Large blotches, tiling with a small `tile` | Reduce the blotches or increase `tile` |
| Everything looks the same | One `seed`, one color | Vary `seed`, `tint` and grime |
| Dotted reflections on a glossy surface | Light samples are producing glints | `skyDome` and `softLight` prevent this; mark your own light with `DIFFUSE_ONLY` |
| Puddle has a sharp shoreline | Transition is too narrow | Lower `puddles` |
| Head pokes out through the hair | Hair cap is smaller than the skull | Increase the radius |
| Car looks as if it has no glass | Glass is too transparent | Increase the opacity |
| Bulge around the wheel | Normals computed after the shape was deformed | Compute the normals before deforming |
| Grain or texture is blocky, pixelated | Noise sampled in steps | For directional texture, `field(size, periodX, oct, seed, pers, periodY)` |
| Concrete pores look like worms | Noise was thresholded | `speckle` for round holes |
| Giant texture on the seat | Raw box UVs | Tie the texel density to meters (`part` inside `createCar` is an example) |
| Tree looks like confetti | Square leaf cards | `leafGeometry()`, more and smaller leaves, darken the ones inside the crown |
| Tire is a flat black mass | Tone is too dark; below 0.1 in sRGB looks black | Rubber 0.15–0.2, rings on the sidewall |
| Black block looks like a hole | The part has no light or reflection of its own | Chrome, a mid-tone material, a small fill light if needed |
| Splash looks like scratches on the asphalt | Bright droplets turn into streaks with motion blur | Bring `color` below 0.2, reduce the count |

## Frame-by-frame close-up check

Machine scans and small sheets do not show these. In the street film, the floating mirrors, the paint sagging onto the wheel, the stripe running across the top of the wheel arch and the door handles hanging in mid-air were only seen at full resolution. Open every moment that contains a close-up at full size:

```bash
ffmpeg -ss <seconds> -i final.mp4 -frames:v 1 frame.jpg
```

If an object is going to be in close-up in the film, first look at that object with a close camera: underside, back, corners, the places where it joins another part.
