// Example hero for the turnaround studio: a toy pear with eyes. Replace it with your own model.
// The contract: buildHero() returns { root, update(t) }. The film's scene.js imports the same function.
import * as THREE from "three";
import { M } from "./materials.js";
import { sculpt } from "./sculpt.js";

export function buildHero() {
  const root = new THREE.Group();
  const body = sculpt([
    { at: [0, 0.045, 0], r: 0.045 },
    { at: [0, 0.1, 0], r: [0.028, 0.035, 0.028] },
    { from: [0, 0.13, 0], to: [0.008, 0.16, 0], r: [0.006, 0.004] },
  ], { voxel: 0.002, blend: 0.02, material: M.plastic({ tint: 0x9fb53a }) });
  root.add(body);
  const gloss = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.15 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 24, 16), gloss);
    eye.position.set(side * 0.013, 0.108, 0.0245);
    eye.castShadow = true;
    root.add(eye);
  }
  return {
    root,
    update(t) {
      root.rotation.z = 0.06 * Math.sin(t * 2.2); // a pure function of time, like everything in a film
    },
  };
}
