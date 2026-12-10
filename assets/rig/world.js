// world.js: open building blocks for sets the kit does not ship: ground with relief, many copies
// of one thing, water that moves. Everything here is a pure function of position, seed and time.
import * as THREE from "three";

const hash2 = (x, z, seed) => {
  let n = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed + 1, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

// Smooth noise in [0, 1] over a plane. One unit of x or z is one bump.
export function noise2(x, z, seed = 0) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = (x - xi) ** 2 * (3 - 2 * (x - xi));
  const v = (z - zi) ** 2 * (3 - 2 * (z - zi));
  const a = hash2(xi, zi, seed) * (1 - u) + hash2(xi + 1, zi, seed) * u;
  const b = hash2(xi, zi + 1, seed) * (1 - u) + hash2(xi + 1, zi + 1, seed) * u;
  return a * (1 - v) + b * v;
}

// Layered noise in [0, 1]: hills with smaller hills on them. `ridged` turns bumps into sharp crests.
export function fbm2(x, z, { octaves = 4, gain = 0.5, lacunarity = 2, seed = 0, ridged = false } = {}) {
  let sum = 0;
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = noise2(x, z, seed + o * 17);
    sum += amp * (ridged ? 1 - Math.abs(n * 2 - 1) : n);
    total += amp;
    amp *= gain;
    x *= lacunarity;
    z *= lacunarity;
  }
  return sum / total;
}

// Ground with relief. `height(x, z)` returns y in meters for a world position; keep the function
// and call it again to stand things on the ground: `mesh.heightAt(x, z)`.
// The material is mapped from above at its real scale, so very steep faces stretch: build cliffs
// and boulders as separate geometry with `skinned`.
// `tint(x, z, y, up)` returns a color for each point that multiplies the material: grass low down,
// rock where it is steep, snow up high. `up` is 1 on flat ground and falls toward 0 on a cliff.
// It multiplies, so give it a pale material to work on.
export function terrain({ size = [40, 40], center = [0, 0], segments = 160, height = () => 0, material = null, tile = null, tint = null } = {}) {
  const [w, d] = size;
  const sx = Math.max(2, Math.round(segments));
  const sz = Math.max(2, Math.round((segments * d) / w));
  const geometry = new THREE.PlaneGeometry(w, d, sx, sz).rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const scale = tile ?? material?.userData?.tile ?? 1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + center[0];
    const z = pos.getZ(i) + center[1];
    pos.setXYZ(i, x, height(x, z), z);
    uv.setXY(i, x / scale, z / scale);
  }
  geometry.computeVertexNormals();
  let surface = material ?? new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.9 });
  if (tint) {
    const normal = geometry.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      color.set(tint(pos.getX(i), pos.getZ(i), pos.getY(i), normal.getY(i)));
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    surface = surface.clone(); // the library hands out shared materials
    surface.vertexColors = true;
  }
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.heightAt = height;
  // The way the ground faces at a point: lean a tree less, a rock more, a car fully.
  mesh.normalAt = (x, z, step = 0.25) => new THREE.Vector3(height(x - step, z) - height(x + step, z), 2 * step, height(x, z - step) - height(x, z + step)).normalize();
  return mesh;
}

// Many copies of one geometry in a single draw: trees, rocks, grass tufts, bricks, a crowd of props.
// `each((i, o) => ...)` receives a THREE.Object3D to place: set o.position, o.rotation, o.scale
// (scale 0 hides a copy). Call it once for a static scatter, or from film.onUpdate with `t` for
// things that move. `tint(i, color)` gives a copy its own color (the material color then multiplies it).
export function instances(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const o = new THREE.Object3D();
  const color = new THREE.Color();
  return {
    mesh,
    count,
    each(place) {
      for (let i = 0; i < count; i++) {
        o.position.set(0, 0, 0);
        o.rotation.set(0, 0, 0);
        o.scale.set(1, 1, 1);
        place(i, o);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    tint(i, value) {
      mesh.setColorAt(i, color.set(value));
      mesh.instanceColor.needsUpdate = true;
    },
  };
}

// A water surface that moves: a sum of travelling waves. Call `update(t)` from film.onUpdate.
// `heightAt(x, z, t)` and `normalAt(x, z, t)` give the surface under a boat, a buoy or a duck.
// waves: [{ dir: [x, z], length: m, height: m (crest to trough), speed?: m/s }]. Speed defaults
// to what deep water does at that length. Keep total height small against length or it looks like jelly.
export function waterSurface({ size = [40, 40], center = [0, 0], level = 0, segments = 128, material = null, tile = null, waves = [{ dir: [1, 0.3], length: 6, height: 0.12 }, { dir: [0.4, 1], length: 2.3, height: 0.05 }] } = {}) {
  const [w, d] = size;
  const sx = Math.max(2, Math.round(segments));
  const sz = Math.max(2, Math.round((segments * d) / w));
  const geometry = new THREE.PlaneGeometry(w, d, sx, sz).rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  const scale = tile ?? material?.userData?.tile ?? 1;
  const base = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + center[0];
    const z = pos.getZ(i) + center[1];
    base[i * 2] = x;
    base[i * 2 + 1] = z;
    pos.setXYZ(i, x, level, z);
    uv.setXY(i, x / scale, z / scale);
  }
  const train = waves.map((wave) => {
    const len = Math.hypot(wave.dir[0], wave.dir[1]) || 1;
    const k = (Math.PI * 2) / wave.length;
    return { kx: (wave.dir[0] / len) * k, kz: (wave.dir[1] / len) * k, amp: wave.height / 2, omega: k * (wave.speed ?? Math.sqrt((9.8 * wave.length) / (Math.PI * 2))) };
  });
  const sample = (x, z, t, out) => {
    let y = level;
    let dx = 0;
    let dz = 0;
    for (const wave of train) {
      const phase = wave.kx * x + wave.kz * z - wave.omega * t;
      y += wave.amp * Math.sin(phase);
      const slope = wave.amp * Math.cos(phase);
      dx += slope * wave.kx;
      dz += slope * wave.kz;
    }
    out.y = y;
    out.dx = dx;
    out.dz = dz;
    return out;
  };
  const s = { y: 0, dx: 0, dz: 0 };
  const mesh = new THREE.Mesh(geometry, material ?? new THREE.MeshStandardMaterial({ color: 0x0e3a4c, roughness: 0.06 }));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const update = (t) => {
    for (let i = 0; i < pos.count; i++) {
      sample(base[i * 2], base[i * 2 + 1], t, s);
      pos.setY(i, s.y);
      const inv = 1 / Math.hypot(s.dx, 1, s.dz);
      nor.setXYZ(i, -s.dx * inv, inv, -s.dz * inv);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  };
  update(0);
  return {
    mesh,
    update,
    heightAt: (x, z, t) => sample(x, z, t, { y: 0, dx: 0, dz: 0 }).y,
    // The way the surface faces at a point, like terrain's normalAt. To lay an object on it:
    // object.quaternion.setFromUnitVectors(object.up, lake.normalAt(x, z, t)); object.rotateY(heading);
    normalAt: (x, z, t) => {
      const q = sample(x, z, t, { y: 0, dx: 0, dz: 0 });
      return new THREE.Vector3(-q.dx, 1, -q.dz).normalize();
    },
  };
}
