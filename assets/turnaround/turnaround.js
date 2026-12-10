// Turnaround studio: look at a new model alone, from six sides, before it goes into the film.
//
// 1. Keep the model in its own file, so the film and this studio build the same thing:
//      export function buildHero() { ...; return { root, update(t) {} }; }
//    `root` is an Object3D at real scale, facing +Z. `update` is optional. The studio floor is
//    put under the model's lowest point, wherever its origin is.
//    For a module with another name, change the import below:
//      import { buildBoat as buildHero } from "./boat.js";
// 2. Copy this file into the project (next to hero.js and the rig files).
// 3. In index.html, change "./scene.js" to "./turnaround.js" in the last <script> tag.
// 4. npx hyperframes snapshot --at 0.5,1.5,2.5,3.5,4.5,5.5 --no-end --timeout 240000
//    The views: front, front three-quarter, side, back three-quarter, back, top.
// 5. Open every frame at full size. Fix hero.js and repeat until all six hold up.
// 6. Put "./scene.js" back in index.html.
import * as THREE from "three";
import { createFilm } from "./film-rig.js";
import { M, skinned } from "./materials.js";
import { buildHero } from "./hero.js";

const POSE_AT = 0; // the film time whose pose is shown. Try the extremes of the motion too.

const hero = buildHero();
const bounds = new THREE.Box3().setFromObject(hero.root);
const mid = bounds.getCenter(new THREE.Vector3());
const extent = bounds.getSize(new THREE.Vector3());
const size = Math.max(extent.x, extent.y, extent.z);

const canvas = document.getElementById("film");
const film = createFilm({ canvas, width: canvas.width, height: canvas.height, fps: 30, samples: 16, background: 0x9a9da3, environment: 0.5 });
const { scene } = film;
scene.add(hero.root);

// A neutral studio scaled to the model: one sun, sky light, a plain floor to catch the contact shadow.
const floor = skinned(new THREE.CircleGeometry(size * 8, 64).rotateX(-Math.PI / 2), M.concrete({ tint: 0xb4b6ba, tile: Math.max(3, size * 2) }), { shadow: false });
floor.position.y = bounds.min.y;
scene.add(floor);
const sun = new THREE.DirectionalLight(0xfff1dc, 3);
sun.position.set(mid.x - size * 3, mid.y + size * 5, mid.z + size * 4);
sun.target.position.copy(mid);
scene.add(sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -size * 2, right: size * 2, top: size * 2, bottom: -size * 2, near: size * 0.1, far: size * 16 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = size * 0.01;
scene.add(sun);
film.softLight(sun, size * 0.3);
film.skyDome({ zenith: 0xbfd0e6, horizon: 0xe6e2da, intensity: 1.4, radius: size * 6, center: [mid.x, mid.y, mid.z] });

film.onUpdate(() => hero.update?.(POSE_AT));
film.turnaround({ center: [mid.x, mid.y, mid.z], radius: size * 2.8 });
film.look.grain = 0;
film.look.vignette = 0;
film.look.aberration = 0;
film.bakeEnvironment([mid.x, mid.y + size, mid.z + size * 2], 0.5);

const tl = gsap.timeline({ paused: true });
window.__timelines["main"] = tl;
film.start();
