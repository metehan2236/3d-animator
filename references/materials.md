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

Calling again with the same parameters returns the same material, at no extra cost. A different `seed` gives a different pattern: for two buildings side by side, change the brick `seed` value. If a new surface is needed, write it the same way with `bake` in `materials.js`: color, bump and roughness in a single function.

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
