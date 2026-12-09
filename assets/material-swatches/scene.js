// Material swatch sheet: every surface in the library under the same light, at true scale.
// Render it after any change to materials.js, and use it to pick surfaces with the user.
import * as THREE from "three";
import { createFilm } from "./film-rig.js";
import { M, skinned } from "./materials.js";

const film = createFilm({
  canvas: document.getElementById("film"),
  width: 1920,
  height: 1080,
  fps: 30,
  samples: 24,
  background: 0x8fa8c8,
  environment: 0.5,
  bloom: { strength: 0.1, radius: 0.5, threshold: 1.2 },
});
const { scene } = film;
film.skyBackdrop({ clouds: 0.3, zenith: 0x5f8fd0, horizon: 0xb9cde6, low: 0x8fa3bd });
const ground = skinned(new THREE.PlaneGeometry(14, 10).rotateX(-Math.PI / 2), M.asphalt({ wet: 0.6, puddles: 0.8 }), { shadow: false });
scene.add(ground);
film.mirrorFloor(ground);
const sun = new THREE.DirectionalLight(0xffdcb0, 3.2);
sun.position.set(-6, 5, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 24 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
film.softLight(sun, 0.25);
film.skyDome({ intensity: 1.5, radius: 9, center: [0, 0.5, 0] });

const swatches = [
  M.brick(), M.plaster(), M.concrete(), M.pavers(), M.wood(), M.paintedMetal(), M.brushedMetal(),
  M.carPaint({ color: 0xd9a400 }), M.carPaint({ color: 0x8a1420, flake: 0.8 }), M.chrome(), M.glass({ opacity: 1 }), M.plastic(),
  M.tyre(), M.denim(), M.knit(), M.cotton(), M.nylon(), M.leather(), M.skin(), M.hair(), M.rubberBall(),
  M.snow(), M.ice(), M.water(), M.sand(), M.grass(), M.rock(), M.soil(),
];
const cols = 7;
swatches.forEach((mat, i) => {
  const x = ((i % cols) - (cols - 1) / 2) * 1.02;
  const z = (Math.floor(i / cols) - 1.5) * -0.95;
  const big = mat.userData.tile >= 0.3;
  // Surfaces with a large tile sit on a slab, fine ones on a ball, so each reads at a useful scale.
  const geo = big ? new THREE.BoxGeometry(0.72, 0.72, 0.72) : new THREE.SphereGeometry(0.36, 64, 48);
  const mesh = big ? skinned(geo, mat) : new THREE.Mesh(geo, mat);
  if (!big) {
    const uv = geo.attributes.uv;
    const scale = (Math.PI * 0.72) / (mat.userData.tile ?? 1);
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * scale * 2, uv.getY(k) * scale);
    mesh.castShadow = mesh.receiveShadow = true;
  }
  mesh.position.set(x, 0.36, z);
  scene.add(mesh);
});

film.setShots([{ at: 0, pos: [[0, 4.3, 7.9]], look: [[0, 0.3, 0.1]], lens: 35, fstop: 22, shake: 0 }]);
film.look.exposure = 0.9;
film.look.vignette = 0.12;
film.look.grain = 0.004;
film.look.aberration = 0;
film.bakeEnvironment([0, 1.5, 3], 0.5);
const tl = gsap.timeline({ paused: true });
window.__timelines["main"] = tl;
film.start();
