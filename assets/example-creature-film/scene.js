// Creature film: a cat on a spacewalk. Shows createQuadruped floating, sculpt for a small prop,
// and a set that is mostly light: one hard sun, earthshine from below, stars.
import * as THREE from "three";
import { createFilm, rng, noise1, canvasTexture, EASE, clamp01 } from "./film-rig.js";
import { M, skinned, setTextureScale } from "./materials.js";
import { createQuadruped } from "./creatures.js";
import { sculpt } from "./sculpt.js";
import { addCaptions } from "./captions.js";
import { LINES } from "./captions.generated.js";

const SAMPLES = 24;
setTextureScale(SAMPLES < 16 ? 0.5 : 1);
const DURATION = 13;
const T_BAT = 7.7; // the paw meets the yarn

const film = createFilm({
  canvas: document.getElementById("film"),
  width: 1920,
  height: 1080,
  fps: 30,
  samples: SAMPLES,
  background: 0x000004,
  environment: 0.12,
  bloom: { strength: 0.42, radius: 0.75, threshold: 1.0 },
});
const { scene, camera, look } = film;
camera.far = 900;
const lerp = (a, b, t) => a + (b - a) * t;
const shadow = (m) => { m.castShadow = m.receiveShadow = true; return m; };

// ---------- set: Earth, sky, light ----------
const EARTH_R = 200;
const EARTH_AT = [30, -222, -70];
// Value noise sampled on the sphere itself, so the map has no seam and no pinched poles.
const cell = (x, y, z) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const noise3 = (x, y, z) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = (x - xi) ** 2 * (3 - 2 * (x - xi));
  const v = (y - yi) ** 2 * (3 - 2 * (y - yi));
  const w = (z - zi) ** 2 * (3 - 2 * (z - zi));
  const at = (dx, dy, dz) => cell(xi + dx, yi + dy, zi + dz);
  return lerp(lerp(lerp(at(0, 0, 0), at(1, 0, 0), u), lerp(at(0, 1, 0), at(1, 1, 0), u), v), lerp(lerp(at(0, 0, 1), at(1, 0, 1), u), lerp(at(0, 1, 1), at(1, 1, 1), u), v), w);
};
const fbm = (x, y, z, octaves) => {
  let sum = 0;
  let amp = 0.5;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise3(x, y, z);
    x *= 2.03;
    y *= 2.03;
    z *= 2.03;
    amp *= 0.5;
  }
  return sum;
};
const earthMap = canvasTexture(1536, 768, (g, w, h) => {
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - y / h) * Math.PI;
    const cy = Math.sin(lat);
    const cr = Math.cos(lat);
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2;
      const px = Math.cos(lon) * cr;
      const pz = Math.sin(lon) * cr;
      const land = fbm(px * 2.2 + 7, cy * 2.2 + 3, pz * 2.2 + 11, 5);
      const cloud = fbm(px * 3.4 + 31 + land, cy * 5.5 + 17, pz * 3.4 + 5, 4);
      const isLand = land > 0.5;
      const high = clamp01((land - 0.5) * 7);
      const dry = clamp01(1 - Math.abs(lat) * 1.1 + (land - 0.55) * 2);
      let R = isLand ? lerp(lerp(46, 128, dry), 112, high) : lerp(10, 22, clamp01((land - 0.3) * 5));
      let G = isLand ? lerp(lerp(84, 112, dry), 96, high) : lerp(40, 86, clamp01((land - 0.3) * 5));
      let B = isLand ? lerp(44, 66, dry) : lerp(96, 150, clamp01((land - 0.3) * 5));
      const ice = clamp01((Math.abs(lat) - 1.18) * 9 + (land - 0.5) * 2);
      const c = Math.max(clamp01((cloud - 0.46) * 4.5) * 0.95, ice);
      R = lerp(R, 240, c);
      G = lerp(G, 243, c);
      B = lerp(B, 247, c);
      const i = (y * w + x) * 4;
      img.data[i] = R;
      img.data[i + 1] = G;
      img.data[i + 2] = B;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
});
const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 160, 96), new THREE.MeshStandardMaterial({ map: earthMap, color: 0xc4c4c4, roughness: 0.9 }));
earth.position.set(...EARTH_AT);
earth.rotation.set(0.5, 2.6, 0.2);
scene.add(earth);
// The thin blue line: a shell that glows where you look along it.
const air = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.008, 160, 96), new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.BackSide,
  vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
  fragmentShader: "varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.2); gl_FragColor = vec4(vec3(0.22, 0.5, 1.5) * rim * 0.9, 1.0); }",
}));
air.position.copy(earth.position);
scene.add(air);

// Stars are film.sparks, not plain Points: out of focus they grow and dim like bokeh
// instead of showing every aperture sample as a separate dot.
const starRng = rng(4);
for (const [count, color] of [[2100, [0.7, 0.72, 0.8]], [420, [2.0, 1.9, 1.8]], [80, [6.5, 6.0, 5.4]]]) {
  const tier = film.sparks({ count, color, size: 0.001 });
  for (let i = 0; i < count; i++) {
    const u = starRng() * 2 - 1;
    const a = starRng() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    tier.set(i, Math.cos(a) * s * 700, u * 700, Math.sin(a) * s * 700);
  }
  tier.commit();
}

const sun = new THREE.DirectionalLight(0xfff1dc, 6.5);
sun.position.set(-6, 5.5, -3.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 24 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.006;
scene.add(sun);
film.softLight(sun, 0.05);
// Earthshine: a big soft blue source below. Without it the shadow side is a hole.
const shine = new THREE.DirectionalLight(0x7fb4ff, 2.1);
shine.position.set(1.5, -6, 2.5);
scene.add(shine);
const bounce = new THREE.DirectionalLight(0xffe6c8, 0.9);
bounce.position.set(4, 1.5, 5);
scene.add(bounce);

// ---------- set: the capsule it came out of ----------
const ship = new THREE.Group();
ship.position.set(-8.8, 2.0, -7.4);
ship.rotation.set(0.5, 0.6, -0.5);
scene.add(ship);
const hull = M.paintedMetal({ tint: 0xe9e6de, wear: 0.18, seed: 12 });
const dark = M.paintedMetal({ tint: 0x23272d, wear: 0.25, seed: 14 });
const steel = M.brushedMetal();
const foil = M.carPaint({ color: 0xc99a2e, flake: 0.9 });
const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.8) });
const body = skinned(new THREE.CylinderGeometry(1.0, 1.0, 2.4, 48, 1).rotateZ(Math.PI / 2), hull);
ship.add(body);
const nose = skinned(new THREE.CylinderGeometry(0.42, 1.0, 0.9, 48, 1).rotateZ(-Math.PI / 2), hull);
nose.position.x = 1.65;
ship.add(nose);
const skirt = skinned(new THREE.CylinderGeometry(1.06, 0.86, 0.5, 48, 1).rotateZ(Math.PI / 2), foil);
skirt.position.x = -1.45;
ship.add(skirt);
for (const x of [-0.6, 0.2, 1.0]) {
  const band = skinned(new THREE.TorusGeometry(1.005, 0.018, 8, 64).rotateY(Math.PI / 2), dark);
  band.position.x = x;
  ship.add(band);
}
// Hatch, open, with the cabin light behind it.
const hatchAt = new THREE.Vector3(0.1, 0.55, 0.86);
const hatchRing = skinned(new THREE.TorusGeometry(0.34, 0.045, 12, 40), steel);
hatchRing.position.copy(hatchAt);
hatchRing.rotation.x = -0.55;
ship.add(hatchRing);
const cabin = new THREE.Mesh(new THREE.CircleGeometry(0.32, 40), lit);
cabin.position.copy(hatchAt).addScaledVector(new THREE.Vector3(0, 0.52, 0.85).normalize(), -0.03);
cabin.rotation.x = -0.55;
ship.add(cabin);
const door = skinned(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 40).rotateX(Math.PI / 2), hull);
door.position.set(0.72, 0.6, 1.05);
door.rotation.set(-0.5, 1.1, 0);
ship.add(door);
for (const x of [-0.75, 0.85]) {
  const port = new THREE.Mesh(new THREE.CircleGeometry(0.13, 32), lit);
  port.position.set(x, 0.3, 0.957);
  port.rotation.x = -0.3;
  ship.add(port);
  const rim = skinned(new THREE.TorusGeometry(0.14, 0.022, 10, 32), steel);
  rim.position.copy(port.position);
  rim.rotation.x = -0.3;
  ship.add(rim);
}
// Solar wings: cells drawn once, lit by the sun.
const cells = canvasTexture(512, 256, (g, w, h) => {
  g.fillStyle = "#0b1638";
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 10; x++) {
    g.fillStyle = `rgb(${14 + ((x * 7 + y * 3) % 5) * 3},${30 + ((x + y) % 4) * 6},${92 + ((x * 3 + y) % 6) * 8})`;
    g.fillRect(x * 51.2 + 2, y * 64 + 2, 47, 60);
  }
});
for (const sgn of [1, -1]) {
  const arm = skinned(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 10), steel);
  arm.position.set(-0.3, 0, sgn * 1.6);
  arm.rotation.x = Math.PI / 2;
  ship.add(arm);
  const wing = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 2.6), [dark, dark, new THREE.MeshStandardMaterial({ map: cells, roughness: 0.25, metalness: 0.6 }), dark, dark, dark]));
  wing.position.set(-0.3, 0, sgn * 3.5);
  wing.rotation.z = 0.5;
  ship.add(wing);
}
const dish = skinned(new THREE.LatheGeometry([[0, 0], [0.12, 0.012], [0.24, 0.05], [0.34, 0.12], [0.4, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 40), hull);
dish.position.set(-0.9, 1.25, -0.2);
dish.rotation.set(0.5, 0, 0.4);
ship.add(dish);
const mast = skinned(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 8), steel);
mast.position.set(-0.9, 1.1, -0.2);
ship.add(mast);
for (let i = 0; i < 6; i++) {
  const rail = skinned(new THREE.TorusGeometry(0.09, 0.012, 8, 16, Math.PI), steel);
  const a = 0.2 + i * 0.22;
  rail.position.set(-0.9 + i * 0.36, Math.cos(a) * 1.0, Math.sin(a) * 1.0);
  rail.rotation.set(a - Math.PI / 2, 0, 0);
  ship.add(rail);
}
for (const [x, a] of [[1.1, 0.9], [1.1, 2.6], [-1.0, 1.7], [-1.0, 4.1]]) {
  const jet = skinned(new THREE.BoxGeometry(0.16, 0.1, 0.16), dark);
  jet.position.set(x, Math.cos(a) * 1.03, Math.sin(a) * 1.03);
  jet.rotation.x = a - Math.PI / 2;
  ship.add(jet);
}
ship.updateMatrixWorld(true);
const tetherFrom = hatchAt.clone().applyMatrix4(ship.matrixWorld);

// ---------- the cat ----------
const cat = createQuadruped({ species: "cat", coat: { pattern: "tabby" } });
scene.add(cat.root);
const B = cat.rig.joints;
// Bubble helmet and a collar ring on the neck.
const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.128, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, depthWrite: false }));
cat.rig.attach("head", helmet, [B.head.at[0], B.head.at[1] + 0.03, B.head.at[2] + 0.012]);
const collar = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.013, 12, 40), steel));
collar.rotation.x = Math.PI / 2 - 0.75;
cat.rig.attach("neck", collar, [0, B.neck.at[1] + 0.028, B.neck.at[2] + 0.03]);
// Life-support pack on the back, with two lamps.
const pack = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.045, 0.13, 3, 2, 4), hull));
cat.rig.attach("spine", pack, [0, B.spine.at[1] + 0.082, B.spine.at[2]]);
const lampA = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 4, 0.6) }));
lampA.position.set(0.028, 0.026, 0.04);
pack.add(lampA);
const lampB = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.5, 0.2) }));
lampB.position.set(-0.028, 0.026, 0.04);
pack.add(lampB);
for (const z of [-0.045, 0.045]) {
  const strap = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.073, 0.006, 8, 40), dark));
  strap.scale.set(0.95, 1.12, 1);
  cat.rig.attach("spine", strap, [0, B.spine.at[1] - 0.012, B.spine.at[2] + z]);
}

// Where the cat is at time t: a slow drift past camera, tumbling a little.
const catAt = (t) => ({
  pos: [-1.05 + 0.135 * t, 0.06 + 0.07 * Math.sin(t * 0.5), 0.1 * Math.sin(t * 0.35 + 1)],
  rot: [0.16 * Math.sin(t * 0.55), 0.85 + 0.22 * Math.sin(t * 0.4 + 0.6), 0.28 * Math.sin(t * 0.47 + 2)],
});
const place = (t) => {
  const c = catAt(t);
  cat.root.position.set(...c.pos);
  cat.root.rotation.set(c.rot[0], c.rot[1], c.rot[2], "YXZ");
};

// ---------- props: yarn, a fish treat ----------
const yarn = new THREE.Group();
const wool = M.knit({ tint: 0xc8323c });
yarn.add(shadow(new THREE.Mesh(new THREE.SphereGeometry(0.043, 32, 24), wool)));
const yr = rng(21);
for (let i = 0; i < 9; i++) {
  const wrap = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.0425, 0.0032, 6, 40), wool));
  wrap.rotation.set(yr() * 3.14, yr() * 3.14, yr() * 3.14);
  yarn.add(wrap);
}
const loose = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(0.04 + i * 0.045, Math.sin(i * 1.3) * 0.03, Math.cos(i * 0.9) * 0.035)));
yarn.add(shadow(new THREE.Mesh(new THREE.TubeGeometry(loose, 60, 0.0026, 6), wool)));
scene.add(yarn);
// The yarn drifts in, takes the paw at T_BAT and leaves faster, spinning the other way.
const REACH = [0.075, 0.2, 0.31];
place(T_BAT);
cat.root.updateMatrixWorld(true);
const meet = cat.root.localToWorld(new THREE.Vector3(REACH[0], REACH[1] + 0.03, REACH[2] + 0.05));
const yarnAt = (t) => {
  const d = t - T_BAT;
  return d < 0 ? [meet.x - 0.15 * d, meet.y - 0.035 * d, meet.z - 0.05 * d] : [meet.x + 0.2 * d, meet.y + 0.11 * d, meet.z + 0.08 * d];
};

// A fish treat, sculpted: three soft parts and it is a fish.
const fishTint = new THREE.Color();
const fish = sculpt([
  { at: [0, 0, 0], r: [0.012, 0.018, 0.036] },
  { from: [0, 0, -0.03], to: [0, 0, -0.05], r: [0.008, 0.003], blend: 0.01 },
  { at: [0, 0, -0.058], r: [0.003, 0.02, 0.009], blend: 0.006 },
], { voxel: 0.0016, blend: 0.008, colorAt: (p) => fishTint.set(p.y > 0.004 ? 0x4c86a8 : 0xd9dfe2), material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3 }) });
scene.add(fish);

// The tether from the hatch to the pack.
const tetherMat = M.nylon({ tint: 0xd8d4cc });
let tether = null;
let tetherKey = -1;
const packWorld = new THREE.Vector3();
const drawTether = (t) => {
  const key = Math.round(t * 2000);
  if (key === tetherKey) return;
  tetherKey = key;
  pack.getWorldPosition(packWorld);
  const a = tetherFrom;
  const pts = [0, 0.25, 0.5, 0.75, 1].map((u) => new THREE.Vector3(
    lerp(a.x, packWorld.x, u) + Math.sin(u * Math.PI) * (0.35 + 0.08 * Math.sin(t * 0.6 + u * 4)),
    lerp(a.y, packWorld.y, u) - Math.sin(u * Math.PI) * (1.1 + 0.12 * Math.sin(t * 0.45 + u * 3)),
    lerp(a.z, packWorld.z, u) + Math.sin(u * Math.PI * 2) * 0.25,
  ));
  if (tether) {
    tether.geometry.dispose();
    tether.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.005, 6);
  } else {
    tether = shadow(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.005, 6), tetherMat));
    tether.frustumCulled = false;
    scene.add(tether);
  }
};

// ---------- choreography ----------
const headWorld = new THREE.Vector3(0, 0, 0);
const bump = (t, at, width) => Math.exp(-(((t - at) / width) ** 2));
film.onUpdate((t) => {
  place(t);
  const y = yarnAt(t);
  yarn.position.set(...y);
  const spin = t < T_BAT ? t * 0.5 : T_BAT * 0.5 - (t - T_BAT) * 3.2;
  yarn.rotation.set(spin * 0.7, spin, spin * 0.4);

  // It notices the yarn, tracks it, reaches, bats, then watches it go.
  const notice = EASE.inOutSine(clamp01((t - 5.6) / 0.7));
  const wander = [0.35 * Math.sin(t * 0.7) + 0.2 * noise1(t * 0.5, 4), 0.12 * Math.sin(t * 0.9 + 1), 0.1 * Math.sin(t * 0.6)];
  const toYarn = cat.aim(y);
  const head = wander.map((v, k) => lerp(v, toYarn[k], notice));
  const reach = EASE.inOutSine(clamp01((t - 6.7) / 0.75)) * (1 - EASE.inOutSine(clamp01((t - T_BAT - 0.25) / 0.9)));
  const swipe = bump(t, T_BAT, 0.12);
  cat.pose({
    float: 1,
    swim: t * 0.42,
    life: t,
    head,
    gaze: [head[0] * 0.1, head[1] * 0.1],
    arch: 0.1 * Math.sin(t * 0.5) + 0.12 * reach,
    bend: 0.12 * Math.sin(t * 0.33),
    tail: { sway: t * 0.35, swayAmp: 0.3, curl: 0.25 + 0.25 * Math.sin(t * 0.4), lift: 0.15 + 0.25 * reach },
    ears: [0.5 * bump(t, 5.75, 0.2), 0.5 * bump(t, 5.85, 0.2)],
    feet: { FL: { pos: [REACH[0] + 0.02 * swipe, REACH[1] + 0.03 * swipe, REACH[2] + 0.02 * swipe], pitch: -0.2 - 0.5 * swipe, w: reach } },
  });
  cat.headBone.getWorldPosition(headWorld);
  drawTether(t);

  fish.position.set(0.95 - 0.02 * t, -0.2 + 0.012 * t, -0.25 - 0.01 * t);
  fish.rotation.set(0.4 + t * 0.21, 1 + t * 0.33, t * 0.17);
  earth.rotation.y = 2.6 + t * 0.0016;
  lampA.visible = Math.sin(t * 5.2) > -0.3;
});

// ---------- camera ----------
const catPos = (t) => catAt(t).pos;
film.setShots([
  // 1. Where we are: the planet, the ship, something small on a line.
  { at: 0, pos: [[1.5, 0.85, 4.2], [0.9, 0.5, 2.5]], look: [[-0.75, 0.05, 0], [-0.4, 0.0, 0]], lens: 32, fstop: 11, ease: "outCubic", shake: 0.004 },
  // 2. Who: travel with it.
  { at: 3.4, track: (t) => { const p = catPos(t); const pos = [p[0] + 0.72, p[1] + 0.16, p[2] + 0.92 - (t - 3.4) * 0.03]; return { pos, look: [headWorld.x - 0.06, headWorld.y - 0.03, headWorld.z], lens: 50, fstop: 4, focus: Math.hypot(pos[0] - headWorld.x, pos[1] - headWorld.y, pos[2] - headWorld.z) - 0.05, shake: 0.002 }; } },
  // 3. What it wants: the face, the yarn, the swipe.
  { at: 6.4, track: (t) => { const p = catPos(t); const y = yarnAt(t); const after = EASE.inOutSine(clamp01((t - T_BAT) / 1.4)); const pos = [p[0] + 0.12, p[1] + 0.4, p[2] + 0.95]; return { pos, look: [lerp(headWorld.x + 0.07, y[0], after * 0.3), lerp(headWorld.y - 0.02, y[1], after * 0.3), headWorld.z], lens: lerp(58, 44, after), fstop: 3.2, focus: Math.hypot(pos[0] - headWorld.x, pos[1] - headWorld.y, pos[2] - headWorld.z) - 0.05, shake: 0.0015 }; } },
  // 4. Scale again: a cat, a planet, a toy getting away.
  { at: 9.3, pos: [[-0.9, 0.75, 2.2], [-1.5, 1.05, 3.5]], look: [[0.45, 0.08, 0], [0.7, 0.08, 0]], lens: 46, fstop: 9, ease: "inOutSine", shake: 0.004 },
]);

film.onFrame((T) => {
  look.exposure = 1.0;
  look.contrast = 1.06;
  look.saturation = 1.08;
  look.shadowTint = [0.9, 0.98, 1.12];
  look.highlightTint = [1.06, 1.0, 0.94];
  look.vignette = 0.42;
  look.grain = 0.022;
  look.aberration = 0.0012;
  look.fade = clamp01(1 - T / 0.5) + clamp01((T - (DURATION - 0.7)) / 0.6);
});
film.bakeEnvironment([0, 0, 0.5], 0.35);

const tl = gsap.timeline({ paused: true });
addCaptions(tl, document.getElementById("captions"), LINES);
window.__timelines["main"] = tl;

film.start();
