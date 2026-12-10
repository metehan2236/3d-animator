// Lake film: a sailboat crosses a mountain lake at dusk as the rain starts.
// Nothing here is a ready-made actor. It shows the open blocks of world.js and film.stream:
// terrain from a height function, mountains coloured by height and slope, trees and rocks as
// instances, water that moves with a boat riding it, rain, embers, and a boat built from primitives.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createFilm, rng, noise1, rbox, clamp01 } from "./film-rig.js";
import { M, boxUV, skinned, setTextureScale } from "./materials.js";
import { smoothstep } from "./motion.js";
import { fbm2, terrain, instances, waterSurface } from "./world.js";
import { addCaptions } from "./captions.js";
import { LINES } from "./captions.generated.js";

const SAMPLES = 24;
setTextureScale(SAMPLES < 16 ? 0.5 : 1);
const DURATION = 10;
const T_RAIN = 4.2; // the first drops

const film = createFilm({
  canvas: document.getElementById("film"),
  width: 1920,
  height: 1080,
  fps: 30,
  samples: SAMPLES,
  background: 0x1a2233,
  environment: 0.3,
  bloom: { strength: 0.4, radius: 0.7, threshold: 1.0 },
});
const { scene, camera, look } = film;
camera.far = 1200;

// ---------- set: sky and light ----------
const SUN_DIR = [-0.55, 0.13, -0.82]; // low, behind the mountains
film.skyBackdrop({ zenith: 0x243a66, horizon: 0xf2a25e, low: 0x39343f, sunDir: SUN_DIR, sunColor: 0xffd9a0, clouds: 0.55, radius: 900 });
const sun = new THREE.DirectionalLight(0xffa868, 3.2);
sun.position.set(SUN_DIR[0] * 60, SUN_DIR[1] * 60, SUN_DIR[2] * 60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 160 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
scene.add(sun);
film.softLight(sun, 0.8);
film.skyDome({ zenith: 0x4c6cab, horizon: 0xe79a6e, intensity: 2.2, radius: 40, center: [0, 0, 4] });
// The sun is behind everything the camera looks at: a cool fill from the camera side keeps
// the near sides of the boat and the trees from going black.
const fill = new THREE.DirectionalLight(0x7f96c8, 0.9);
fill.position.set(10, 14, 30);
scene.add(fill);

// ---------- set: ground ----------
const LAKE = [0, -10];
const ground = (x, z) => {
  const d = Math.hypot(x - LAKE[0], (z - LAKE[1]) * 1.3);
  const shore = smoothstep(26, 40, d); // 0 in the lake, 1 on land
  const hills = (fbm2(x / 22, z / 22, { octaves: 4, seed: 3 }) - 0.36) * 6;
  return -1.8 + shore * (2.5 + hills * shore * shore);
};
const land = terrain({ size: [150, 150], segments: 240, height: ground, material: M.grass({ dry: 0.25 }) });
scene.add(land);

// The mountains: a second, coarse terrain far out, coloured by height and slope.
const peaks = (x, z) => {
  const d = Math.hypot(x, z);
  const rise = smoothstep(110, 380, d);
  return -4 + rise * (14 + fbm2(x / 120, z / 120, { octaves: 5, seed: 8, ridged: true }) ** 1.8 * 150);
};
const range = terrain({
  size: [900, 900],
  segments: 220,
  height: peaks,
  material: M.snow({ tile: 30 }),
  tint: (x, z, y, up) => {
    const n = fbm2(x / 30, z / 30, { seed: 5 });
    if (y > 62 + n * 30 && up > 0.45) return 0xdfe6f2; // snow where it can lie
    if (up < 0.72) return n > 0.5 ? 0x6a6660 : 0x57534f; // bare rock where it is steep
    return n > 0.5 ? 0x2f4630 : 0x26392a; // forest below
  },
});
range.castShadow = false;
scene.add(range);

// ---------- set: water ----------
const lake = waterSurface({
  size: [96, 76],
  center: LAKE,
  level: 0,
  segments: 200,
  material: M.water({ tint: 0x0d2f42 }),
  waves: [{ dir: [1, 0.35], length: 4.2, height: 0.07 }, { dir: [0.3, 1], length: 1.7, height: 0.03 }, { dir: [-0.6, 0.8], length: 2.6, height: 0.025 }],
});
scene.add(lake.mesh);
film.mirrorFloor(lake.mesh, { height: 0 });

// ---------- set: trees and rocks ----------
// One tree, drawn many times: a trunk and three tiers of needles.
const tier = (r, h, y) => new THREE.ConeGeometry(r, h, 10).translate(0, y, 0);
const crownGeo = boxUV(mergeGeometries([tier(1.05, 2.0, 2.0), tier(0.82, 1.8, 3.1), tier(0.55, 1.6, 4.1)]), 1.1);
const trunkGeo = boxUV(new THREE.CylinderGeometry(0.09, 0.15, 1.3, 8).translate(0, 0.65, 0), 0.6);
const r = rng(11);
const trees = [];
while (trees.length < 240) {
  const x = (r() - 0.5) * 140;
  const z = (r() - 0.5) * 140;
  const y = ground(x, z);
  const clump = fbm2(x / 14, z / 14, { seed: 21 });
  const inView = Math.abs(x - 1) < 9 && z > 14 && z < 34; // keep the camera's lane clear
  if (y > 0.5 && clump > 0.45 && !inView) trees.push({ x, y, z, s: 0.75 + r() * 0.9, turn: r() * 6.28, shade: r() });
}
const crowns = instances(crownGeo, M.grass({ tint: 0x51704a, dry: 0, tile: 1.1, seed: 9 }), trees.length);
const trunks = instances(trunkGeo, M.wood({ tint: 0x4a3524, planks: 1, gloss: 0.1 }), trees.length);
for (const set of [crowns, trunks]) {
  set.each((i, o) => {
    const t = trees[i];
    o.position.set(t.x, t.y - 0.08, t.z);
    o.rotation.y = t.turn;
    o.scale.set(t.s, t.s * (0.9 + t.shade * 0.3), t.s);
  });
}
trees.forEach((t, i) => crowns.tint(i, new THREE.Color().setHSL(0.31 + t.shade * 0.05, 0.4, 0.34 + t.shade * 0.22)));
scene.add(crowns.mesh, trunks.mesh);

const rocks = instances(boxUV(new THREE.IcosahedronGeometry(0.45, 1), 1.2), M.rock({ tile: 1.2 }), 70);
const rr = rng(5);
rocks.each((i, o) => {
  const a = rr() * 6.28;
  const d = 30 + rr() * 7;
  const x = LAKE[0] + Math.cos(a) * d;
  const z = LAKE[1] + (Math.sin(a) * d) / 1.3;
  o.position.set(x, ground(x, z) + 0.05, z);
  o.rotation.set(rr() * 3, rr() * 3, rr() * 3);
  o.scale.set(0.5 + rr() * 1.3, 0.35 + rr() * 0.7, 0.5 + rr() * 1.1);
  if (z > 19 && Math.abs(x - 1) < 9) o.scale.setScalar(0); // none in the camera's lane
});
scene.add(rocks.mesh);

// ---------- hero: the boat ----------
// Built from primitives: a hull lofted from a few numbers, thwarts, a mast, two sails, a lantern.
function buildBoat() {
  const root = new THREE.Group();
  const L = 2.1; // half length, m
  const hullGeo = new THREE.PlaneGeometry(1, 1, 28, 14);
  const p = hullGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5; // stern to bow
    const v = p.getY(i) + 0.5; // port gunwale, keel, starboard gunwale
    const x = -L + u * 2 * L;
    const beam = 0.78 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.84)), 0.55) * (u > 0.97 ? (1 - u) / 0.03 : 1);
    const depth = 0.52 * (0.72 + 0.28 * Math.sin(Math.PI * u)) ;
    const a = Math.PI * v;
    p.setXYZ(i, x, 0.3 - depth * Math.pow(Math.sin(a), 0.7) + u * u * 0.16, beam * Math.cos(a));
  }
  const wood = M.wood({ tint: 0x7a4a26, planks: 5, gloss: 0.35 }).clone();
  wood.side = THREE.DoubleSide;
  const hull = new THREE.Mesh(boxUV(hullGeo, 0.9), wood);
  hull.castShadow = hull.receiveShadow = true;
  root.add(hull);
  // The stern is closed by a flat transom cut to the hull's last section.
  const stern = new THREE.Shape();
  for (let k = 0; k <= 16; k++) {
    const a = (Math.PI * k) / 16;
    const z = 0.78 * Math.pow(Math.sin(Math.PI * 0.16), 0.55) * Math.cos(a);
    const y = 0.3 - 0.52 * 0.72 * Math.pow(Math.sin(a), 0.7);
    if (k === 0) stern.moveTo(z, y);
    else stern.lineTo(z, y);
  }
  const transom = new THREE.Mesh(boxUV(new THREE.ShapeGeometry(stern).rotateY(-Math.PI / 2).translate(-L, 0, 0), 0.9), wood);
  transom.castShadow = true;
  root.add(transom);
  for (const x of [-0.9, 0.35]) {
    const thwart = rbox(0.22, 0.04, 1.3, 0.015, M.wood({ tint: 0x8a5a32, planks: 1 }));
    thwart.position.set(x, 0.2, 0);
    root.add(thwart);
  }
  const mast = skinned(new THREE.CylinderGeometry(0.035, 0.05, 4.4, 10), M.wood({ tint: 0x9a6b3c, planks: 1 }));
  mast.position.set(0.45, 2.3, 0);
  root.add(mast);
  const boom = skinned(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 8).rotateZ(Math.PI / 2), M.wood({ tint: 0x9a6b3c, planks: 1 }));
  boom.position.set(-0.62, 0.85, 0.0);
  root.add(boom);
  // A sail is a triangle with a belly: wind fills it to leeward.
  const sail = (foot, luff, belly, dir) => {
    const g = new THREE.PlaneGeometry(1, 1, 12, 12);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const u = q.getY(i) + 0.5; // up the mast
      const v = q.getX(i) + 0.5; // away from the mast
      q.setXYZ(i, dir * v * foot * (1 - u), u * luff, belly * Math.sin(Math.PI * v) * (1 - u) * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.4))));
      g.attributes.uv.setXY(i, (v * foot) / 0.06, (u * luff) / 0.06); // the weave at its real size
    }
    g.computeVertexNormals();
    const cloth = M.cotton({ tint: 0xe9e2d2 }).clone();
    cloth.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, cloth);
    mesh.castShadow = true;
    return mesh;
  };
  const main = sail(2.0, 3.5, 0.32, -1);
  main.position.set(0.43, 0.9, 0);
  const jib = sail(1.35, 3.1, 0.24, 1);
  jib.position.set(0.5, 0.75, 0);
  root.add(main, jib);
  // The lantern at the stern is the boat's own light.
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa040, emissiveIntensity: 6 }));
  lamp.position.set(-1.75, 0.62, 0);
  const post = skinned(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), M.brushedMetal({ tint: 0x3a3a3a }));
  post.position.set(-1.75, 0.44, 0);
  const glow = new THREE.PointLight(0xff9a48, 1.3, 5, 2);
  glow.position.copy(lamp.position);
  root.add(lamp, post, glow);
  return { root, glow };
}
const boat = buildBoat();
scene.add(boat.root);
const BOAT_Z = -7;
const boatX = (t) => -9 + t * 1.5; // 1.5 m/s, a light evening breeze

// ---------- the camp on the near shore ----------
const CAMP = [-2.4, 0, 20.6];
CAMP[1] = ground(CAMP[0], CAMP[2]);
const coals = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 8).scale(1, 0.3, 1), new THREE.MeshStandardMaterial({ color: 0x120805, emissive: 0xff5a14, emissiveIntensity: 2.2, roughness: 1 }));
coals.position.set(CAMP[0], CAMP[1] + 0.05, CAMP[2]);
scene.add(coals);
const logRand = rng(8);
for (let i = 0; i < 6; i++) {
  // Logs leaning together: each is turned around the fire, then tipped inward from a foot on the
  // ground. Length and lean differ, so the tips cross past each other instead of meeting in a ring.
  const spoke = new THREE.Group();
  spoke.position.set(CAMP[0], CAMP[1], CAMP[2]);
  spoke.rotation.y = i * 1.047 + 0.3 + (logRand() - 0.5) * 0.35;
  const length = 0.44 + logRand() * 0.2, lean = 0.62 + logRand() * 0.24, foot = 0.25 + logRand() * 0.05;
  const log = skinned(new THREE.CylinderGeometry(0.026 + logRand() * 0.012, 0.042, length, 8), M.wood({ tint: 0x33221a, planks: 1, gloss: 0 }));
  log.position.set(foot - (length / 2) * Math.sin(lean), (length / 2) * Math.cos(lean) - 0.02, 0);
  log.rotation.z = lean;
  spoke.add(log);
  scene.add(spoke);
}
const fire = new THREE.PointLight(0xff8a3a, 7, 11, 2);
fire.position.set(CAMP[0], CAMP[1] + 0.3, CAMP[2]);
scene.add(fire);
film.stream({ origin: [CAMP[0], CAMP[1] + 0.12, CAMP[2]], area: [0.2, 0.06, 0.2], count: 30, life: 2.8, velocity: [0.12, 0.9, 0], spread: 0.2, sway: 0.14, color: [4.5, 2.0, 0.5], size: 0.007, seed: 3 });

// ---------- weather ----------
// The rain builds: a few drops, then the body of it. Each stream covers what the camera sees.
const RAIN = { origin: [2, 10, 6], area: [48, 0, 44], life: 1.0, velocity: [1.4, -10, 0], spread: 0.35, floor: 0, streak: true };
film.stream({ ...RAIN, count: 600, from: T_RAIN, color: [0.2, 0.23, 0.28], seed: 4 });
film.stream({ ...RAIN, count: 4200, from: T_RAIN + 1.3, color: [0.17, 0.2, 0.25], seed: 5 });
// Where the drops land on the lake: short-lived points just above the surface.
film.stream({ origin: [LAKE[0], 0.03, LAKE[1]], area: [70, 0, 44], count: 700, life: 0.14, velocity: [0, 0.2, 0], spread: 0.12, gravity: 3, from: T_RAIN + 1.3, color: [0.26, 0.3, 0.38], size: 0.012, seed: 6 });

// ---------- choreography ----------
film.onUpdate((t) => {
  lake.update(t);
  const x = boatX(t);
  boat.root.position.set(x, lake.heightAt(x, BOAT_Z, t) + 0.02, BOAT_Z);
  boat.root.quaternion.setFromUnitVectors(boat.root.up, lake.normalAt(x, BOAT_Z, t));
  boat.root.rotateX(0.07 + 0.02 * Math.sin(t * 1.1)); // heel under sail
});
film.onUpdate((t) => {
  fire.intensity = 6 + 3 * noise1(t * 9, 4);
  boat.glow.intensity = 1.2 + 0.3 * noise1(t * 6, 9);
});

// ---------- camera ----------
film.setShots([
  // 1. The place: lake, mountains, a sail, a fire on the near shore.
  { at: 0, pos: [[4.5, 3.3, 30], [3.2, 2.9, 26.5]], look: [[-1, 2.2, -8]], lens: 28, fstop: 11, ease: "inOutSine", shake: 0.002 },
  // 2. With the boat as the first drops fall.
  { at: 3.6, track: (t) => { const x = boatX(t); return { pos: [x + 4.4 + (t - 3.6) * 0.25, 1.2, BOAT_Z + 9.6], look: [x + 0.1, 2.25, BOAT_Z], lens: 35, fstop: 9 }; }, shake: 0.004 },
  // 3. From the camp: the fire near, the boat passing in the rain.
  { at: 7, pos: [[-5.6, CAMP[1] + 0.8, 24.6], [-5.2, CAMP[1] + 0.85, 24.9]], look: [[2.5, 1.6, -7]], lens: 34, fstop: 11, ease: "inOutSine", shake: 0.002 },
]);

film.onFrame((T) => {
  look.exposure = 1.12;
  look.contrast = 1.05;
  look.saturation = 1.06;
  look.shadowTint = [0.9, 0.97, 1.12];
  look.highlightTint = [1.07, 1.0, 0.92];
  look.vignette = 0.36;
  look.grain = 0.016;
  look.aberration = 0.001;
  look.fade = clamp01(1 - T / 0.5) + clamp01((T - (DURATION - 0.6)) / 0.5);
});
film.bakeEnvironment([0, 2, 8], 0.4, { far: 1000 });

const tl = gsap.timeline({ paused: true });
addCaptions(tl, document.getElementById("captions"), LINES);
window.__timelines["main"] = tl;

film.start();
