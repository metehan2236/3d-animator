// actors.js: people and vehicles that move for real.
//
// People are skinned, with two-bone IK on legs and arms. Feet are planted: the gait phase comes
// from distance travelled, so a stance foot does not slide. The look is a stylised animated short,
// on purpose. For a realistic human, load a rigged model with `loadRigged` instead.
//
// Vehicles have suspension, steering, wheels that spin from real distance, brake lights,
// and body roll and pitch from a spring driven by the speed profile.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { M } from "./materials.js";
import { speedProfile, springTrack, smoothstep } from "./motion.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const q = new THREE.Quaternion();
const eul = new THREE.Euler();
const shadowed = (m) => {
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

// ---------- skinned loft ----------
// Rings stacked along Y in the bind pose. Each ring: y, centre x/z, radii, and bone weights.
function loftSkinned(rings, { segs = 18, tile = 0.1, cap = true } = {}) {
  const pos = [];
  const uv = [];
  const si = [];
  const sw = [];
  const idx = [];
  const wrap = segs + 1;
  let along = 0;
  rings.forEach((r, ri) => {
    if (ri) along += Math.abs(r.y - rings[ri - 1].y);
    const perimeter = Math.PI * (r.rx + r.rz);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(r.x + Math.sin(a) * r.rx, r.y, (r.z ?? 0) + Math.cos(a) * r.rz);
      uv.push(((i / segs) * perimeter) / tile, along / tile);
      const w = r.w;
      si.push(w[0][0], w[1]?.[0] ?? 0, 0, 0);
      sw.push(w[0][1], w[1]?.[1] ?? 0, 0, 0);
    }
  });
  for (let r = 0; r < rings.length - 1; r++) {
    // Rings run from bottom to top or top to bottom; keep the faces pointing out either way.
    const flip = rings[r + 1].y < rings[r].y;
    for (let i = 0; i < segs; i++) {
      const a = r * wrap + i;
      const b = a + 1;
      const c = a + wrap;
      const d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  if (cap) {
    for (const [ring, flip] of [[0, rings.length > 1 && rings[1].y < rings[0].y], [rings.length - 1, rings.length > 1 && rings[rings.length - 1].y > rings[rings.length - 2].y]]) {
      const r = rings[ring];
      const centre = pos.length / 3;
      pos.push(r.x, r.y, r.z ?? 0);
      uv.push(0, 0);
      si.push(r.w[0][0], r.w[1]?.[0] ?? 0, 0, 0);
      sw.push(r.w[0][1], r.w[1]?.[1] ?? 0, 0, 0);
      for (let i = 0; i < segs; i++) {
        const a = ring * wrap + i;
        if (flip) idx.push(centre, a, a + 1);
        else idx.push(centre, a + 1, a);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Smoothly interpolate a sparse ring list into a dense one.
function dense(keys, steps = 3) {
  const out = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const u = t * t * (3 - 2 * t);
      out.push({
        y: lerp(a.y, b.y, t),
        x: lerp(a.x, b.x, u),
        z: lerp(a.z ?? 0, b.z ?? 0, u),
        rx: lerp(a.rx, b.rx, u),
        rz: lerp(a.rz, b.rz, u),
        w: blendWeights(a.w, b.w, u),
      });
    }
  }
  out.push({ ...keys[keys.length - 1], z: keys[keys.length - 1].z ?? 0 });
  return out;
}
function blendWeights(a, b, t) {
  const m = new Map();
  for (const [bone, w] of a) m.set(bone, (m.get(bone) ?? 0) + w * (1 - t));
  for (const [bone, w] of b) m.set(bone, (m.get(bone) ?? 0) + w * t);
  const list = [...m.entries()].sort((p, r) => r[1] - p[1]).slice(0, 2);
  const sum = list.reduce((acc, e) => acc + e[1], 0) || 1;
  return list.map(([bone, w]) => [bone, w / sum]);
}

const BONES = ["hips", "spine", "chest", "neck", "head", "uArmL", "lArmL", "handL", "uArmR", "lArmR", "handR", "uLegL", "lLegL", "footL", "uLegR", "lLegR", "footR"];
const I = Object.fromEntries(BONES.map((n, i) => [n, i]));

// ---------- character ----------
export function createCharacter({
  height = 1.75,
  build = 1,
  head = 1,
  skinTone = 0xd9a07f,
  hairColor = 0x2a1a10,
  hairStyle = "short",
  top = M.cotton({ tint: 0x8a9aa8 }),
  bottom = M.denim(),
  shoes = 0xe8e4dc,
  sleeves = "long",
  legs = "long",
  backpack = null,
  hat = null,
  seed = 1,
} = {}) {
  const s = height / 1.75;
  const b = build;
  // Bind-pose joints, in metres, for a 1.75 m body.
  const J = {
    hips: [0, 0.93, 0], spine: [0, 1.06, 0], chest: [0, 1.26, 0], neck: [0, 1.5, 0], head: [0, 1.56, 0],
    uArmL: [0.205 * b, 1.43, 0], lArmL: [0.215 * b, 1.145, 0], handL: [0.22 * b, 0.89, 0],
    uArmR: [-0.205 * b, 1.43, 0], lArmR: [-0.215 * b, 1.145, 0], handR: [-0.22 * b, 0.89, 0],
    uLegL: [0.092, 0.93, 0], lLegL: [0.092, 0.505, 0.008], footL: [0.092, 0.095, -0.01],
    uLegR: [-0.092, 0.93, 0], lLegR: [-0.092, 0.505, 0.008], footR: [-0.092, 0.095, -0.01],
  };
  const parent = { spine: "hips", chest: "spine", neck: "chest", head: "neck", uArmL: "chest", lArmL: "uArmL", handL: "lArmL", uArmR: "chest", lArmR: "uArmR", handR: "lArmR", uLegL: "hips", lLegL: "uLegL", footL: "lLegL", uLegR: "hips", lLegR: "uLegR", footR: "lLegR" };

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(s);
  root.add(body);

  const bones = BONES.map(() => new THREE.Bone());
  BONES.forEach((name, i) => {
    const p = parent[name];
    const j = J[name];
    if (p) {
      const pj = J[p];
      bones[i].position.set(j[0] - pj[0], j[1] - pj[1], j[2] - pj[2]);
      bones[I[p]].add(bones[i]);
    } else {
      bones[i].position.set(...j);
    }
  });
  body.add(bones[I.hips]);
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const addSkinned = (geometry, material) => {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    body.add(mesh);
    mesh.bind(skeleton);
    return mesh;
  };

  // ---- legs ----
  function legRings(side, x, topY, bottomY, radiusScale = 1) {
    const u = I[`uLeg${side}`];
    const l = I[`lLeg${side}`];
    const keys = [
      { y: 1.0, x, rx: 0.07, rz: 0.08, w: [[I.hips, 1]] },
      { y: 0.9, x, rx: 0.086, rz: 0.098, w: [[u, 0.75], [I.hips, 0.25]] },
      { y: 0.72, x, rx: 0.074, rz: 0.082, w: [[u, 1]] },
      { y: 0.55, x, rx: 0.056, rz: 0.06, w: [[u, 0.85], [l, 0.15]] },
      { y: 0.505, x, z: 0.006, rx: 0.052, rz: 0.058, w: [[u, 0.5], [l, 0.5]] },
      { y: 0.455, x, z: 0.0, rx: 0.052, rz: 0.056, w: [[l, 0.85], [u, 0.15]] },
      { y: 0.33, x, z: -0.012, rx: 0.052, rz: 0.058, w: [[l, 1]] },
      { y: 0.17, x, z: -0.008, rx: 0.038, rz: 0.04, w: [[l, 1]] },
      { y: 0.095, x, z: -0.008, rx: 0.034, rz: 0.038, w: [[l, 1]] },
    ];
    const kept = [];
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].y <= topY && keys[i].y >= bottomY) kept.push({ ...keys[i], rx: keys[i].rx * radiusScale, rz: keys[i].rz * radiusScale });
    }
    return dense(kept, 4);
  }
  const skinMat = M.skin({ tint: skinTone, seed: 171 + (skinTone % 7) });
  const lowY = legs === "long" ? 0.095 : legs === "shorts" ? 0.56 : 0.46;
  const clothFlare = legs === "long" ? 1.12 : 1.2;
  for (const [side, x] of [["L", 0.092], ["R", -0.092]]) {
    if (lowY > 0.1) addSkinned(loftSkinned(legRings(side, x, 0.75, 0.095, 0.96), { tile: skinMat.userData.tile }), skinMat);
    addSkinned(loftSkinned(legRings(side, x, 1.0, lowY, clothFlare), { tile: bottom.userData.tile }), bottom);
  }
  // Pelvis, under the top.
  const pelvis = dense([
    { y: 0.82, x: 0, rx: 0.1, rz: 0.08, w: [[I.hips, 1]] },
    { y: 0.92, x: 0, rx: 0.164 * b, rz: 0.112, w: [[I.hips, 1]] },
    { y: 1.0, x: 0, rx: 0.145 * b, rz: 0.1, w: [[I.hips, 1]] },
    { y: 1.08, x: 0, rx: 0.12 * b, rz: 0.088, w: [[I.spine, 0.7], [I.hips, 0.3]] },
  ], 3);
  addSkinned(loftSkinned(pelvis, { tile: bottom.userData.tile }), bottom);

  // ---- torso and arms ----
  const torso = dense([
    // The hem sits clearly outside the trousers, so the two cloths never fight at the waist.
    { y: 0.9, x: 0, rx: 0.192 * b, rz: 0.138, w: [[I.hips, 1]] },
    { y: 0.96, x: 0, rx: 0.178 * b, rz: 0.13, w: [[I.hips, 1]] },
    { y: 1.06, x: 0, rx: 0.15 * b, rz: 0.11, w: [[I.spine, 0.7], [I.hips, 0.3]] },
    { y: 1.2, x: 0, z: 0.006, rx: 0.16 * b, rz: 0.114, w: [[I.spine, 0.5], [I.chest, 0.5]] },
    { y: 1.34, x: 0, z: 0.012, rx: 0.185 * b, rz: 0.122, w: [[I.chest, 1]] },
    { y: 1.44, x: 0, rx: 0.175 * b, rz: 0.104, w: [[I.chest, 1]] },
    { y: 1.49, x: 0, rx: 0.1, rz: 0.075, w: [[I.chest, 0.8], [I.neck, 0.2]] },
    { y: 1.515, x: 0, rx: 0.058, rz: 0.058, w: [[I.neck, 1]] },
  ], 4);
  addSkinned(loftSkinned(torso, { tile: top.userData.tile, segs: 24 }), top);

  function armRings(side, x, topY, bottomY, scale = 1) {
    const u = I[`uArm${side}`];
    const l = I[`lArm${side}`];
    const sgn = Math.sign(x);
    const keys = [
      { y: 1.485, x: x - sgn * 0.01, rx: 0.018, rz: 0.018, w: [[u, 1]] },
      { y: 1.46, x: x - sgn * 0.004, rx: 0.052, rz: 0.054, w: [[u, 1]] },
      { y: 1.38, x, rx: 0.056, rz: 0.058, w: [[u, 1]] },
      { y: 1.2, x, rx: 0.044, rz: 0.046, w: [[u, 0.9], [l, 0.1]] },
      { y: 1.145, x, rx: 0.04, rz: 0.042, w: [[u, 0.5], [l, 0.5]] },
      { y: 1.09, x, rx: 0.04, rz: 0.042, w: [[l, 0.9], [u, 0.1]] },
      { y: 0.99, x, rx: 0.036, rz: 0.038, w: [[l, 1]] },
      { y: 0.9, x, rx: 0.027, rz: 0.031, w: [[l, 1]] },
      { y: 0.885, x, rx: 0.018, rz: 0.02, w: [[l, 1]] },
    ];
    const kept = keys.filter((k) => k.y <= topY && k.y >= bottomY).map((k) => ({ ...k, rx: k.rx * scale, rz: k.rz * scale }));
    return dense(kept, 3);
  }
  const sleeveEnd = sleeves === "long" ? 0.9 : sleeves === "short" ? 1.2 : 1.42;
  for (const [side, x] of [["L", 0.215 * b], ["R", -0.215 * b]]) {
    if (sleeveEnd > 0.92) addSkinned(loftSkinned(armRings(side, x, 1.4, 0.885, 0.92), { tile: skinMat.userData.tile }), skinMat);
    addSkinned(loftSkinned(armRings(side, x, 1.49, sleeveEnd, 1.08), { tile: top.userData.tile }), top);
  }

  // ---- hands, shoes ----
  const attach = (bone, geometry, material, x = 0, y = 0, z = 0) => {
    const m = shadowed(new THREE.Mesh(geometry, material));
    m.position.set(x, y, z);
    bones[I[bone]].add(m);
    return m;
  };
  for (const [side, sgn] of [["L", 1], ["R", -1]]) {
    // Real fingers: a flat palm with four slightly curled fingers and a thumb. Blob hands read badly.
    const palmGeo = new THREE.BoxGeometry(0.024, 0.078, 0.07, 2, 3, 3);
    roundBox(palmGeo, 0.011);
    attach(`hand${side}`, palmGeo, skinMat, 0, -0.044, 0.004);
    for (let f = 0; f < 4; f++) {
      const z = -0.024 + f * 0.0165;
      const len = [0.052, 0.062, 0.058, 0.044][f];
      const seg1 = attach(`hand${side}`, new THREE.CapsuleGeometry(0.0072, len * 0.52, 3, 8), skinMat, sgn * 0.002, -0.09 - len * 0.2, z + 0.004);
      seg1.rotation.z = sgn * 0.05;
      const seg2 = attach(`hand${side}`, new THREE.CapsuleGeometry(0.0064, len * 0.42, 3, 8), skinMat, -sgn * 0.0065, -0.09 - len * 0.72, z + 0.004);
      seg2.rotation.z = sgn * 0.42;
    }
    const thumb = attach(`hand${side}`, new THREE.CapsuleGeometry(0.0088, 0.036, 3, 8), skinMat, -sgn * 0.012, -0.05, 0.05);
    thumb.rotation.x = -0.55;
    // Shoe: sole, upper, toe cap, laces.
    const soleMat = M.plastic({ tint: 0xefece4, roughness: 0.6, seed: 103 });
    const sole = attach(`foot${side}`, new THREE.BoxGeometry(0.09, 0.024, 0.262, 3, 1, 8), soleMat, 0, -0.082, 0.05);
    roundFootprint(sole.geometry);
    const shoeMat = shoes.isMaterial ? shoes : M.nylon({ tint: shoes, seed: 151 + (shoes % 11) });
    const upper = attach(`foot${side}`, new THREE.SphereGeometry(1, 20, 14), shoeMat, 0, -0.05, 0.05);
    upper.scale.set(0.044, 0.05, 0.126);
    const collar = attach(`foot${side}`, new THREE.CylinderGeometry(0.041, 0.044, 0.05, 16), shoeMat, 0, -0.018, -0.024);
    collar.scale.z = 1.08;
  }

  // ---- neck and head ----
  const neck = dense([
    { y: 1.48, x: 0, rx: 0.052, rz: 0.054, w: [[I.neck, 1]] },
    { y: 1.6, x: 0, z: 0.006, rx: 0.046, rz: 0.05, w: [[I.head, 0.7], [I.neck, 0.3]] },
  ], 3);
  addSkinned(loftSkinned(neck, { tile: skinMat.userData.tile, segs: 14 }), skinMat);
  const headGroup = new THREE.Group();
  headGroup.scale.setScalar(head);
  bones[I.head].add(headGroup);
  const headY = 0.085;
  // Head: a lathe profile gives forehead, cheek and chin rather than a plain egg.
  const profile = [[0, -0.122], [0.03, -0.118], [0.056, -0.098], [0.068, -0.062], [0.082, -0.022], [0.09, 0.024], [0.09, 0.06], [0.078, 0.098], [0.05, 0.122], [0, 0.132]].map(([x, y]) => new THREE.Vector2(x, y));
  const skull = shadowed(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(30), 36), skinMat));
  skull.position.set(0, headY, 0.008);
  skull.scale.set(0.98, 1, 1.1);
  headGroup.add(skull);
  const nose = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skinMat));
  nose.position.set(0, headY - 0.012, 0.1);
  nose.scale.set(0.016, 0.026, 0.024);
  headGroup.add(nose);
  for (const sgn of [1, -1]) {
    const ear = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), skinMat));
    ear.position.set(sgn * 0.088, headY + 0.006, 0.0);
    ear.scale.set(0.009, 0.027, 0.018);
    headGroup.add(ear);
    // Eye: white, iris, soft socket shadow above it.
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.2 }));
    white.position.set(sgn * 0.036, headY + 0.022, 0.0855);
    headGroup.add(white);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0078, 12, 10), new THREE.MeshStandardMaterial({ color: 0x241810, roughness: 0.08 }));
    iris.position.set(sgn * 0.036, headY + 0.022, 0.0968);
    headGroup.add(iris);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0032, 0.024, 4, 8), M.hair({ tint: hairColor }));
    brow.rotation.z = Math.PI / 2 + sgn * 0.12;
    brow.position.set(sgn * 0.037, headY + 0.047, 0.097);
    headGroup.add(brow);
  }
  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.0026, 0.028, 4, 8), new THREE.MeshStandardMaterial({ color: 0x8c4038, roughness: 0.5 }));
  mouth.rotation.z = Math.PI / 2;
  mouth.position.set(0, headY - 0.056, 0.0915);
  headGroup.add(mouth);

  // ---- hair and accessories ----
  const hairMat = M.hair({ tint: hairColor, seed: 181 + (hairColor % 5) });
  const hairCap = (sx, sy, sz, y, z, cut = 0.56) => {
    const g = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * cut);
    const m = shadowed(new THREE.Mesh(g, hairMat));
    m.position.set(0, headY + y, z);
    m.scale.set(sx, sy, sz);
    headGroup.add(m);
    return m;
  };
  // Every cap sits clear of the skull all round, or the scalp pokes through it.
  if (hairStyle === "short") {
    hairCap(0.101, 0.104, 0.115, 0.05, -0.006, 0.5).rotation.x = -0.36;
  } else if (hairStyle === "bob") {
    hairCap(0.106, 0.128, 0.118, 0.028, -0.008, 0.6).rotation.x = -0.46;
  } else if (hairStyle === "long") {
    hairCap(0.103, 0.11, 0.116, 0.046, -0.008, 0.53).rotation.x = -0.38;
    const fall = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hairMat));
    fall.position.set(0, headY - 0.1, -0.058);
    fall.scale.set(0.086, 0.17, 0.05);
    headGroup.add(fall);
  } else if (hairStyle === "bun") {
    hairCap(0.102, 0.106, 0.115, 0.048, -0.008, 0.52).rotation.x = -0.38;
    const bun = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), hairMat));
    bun.position.set(0, headY + 0.125, -0.052);
    headGroup.add(bun);
  } else if (hairStyle === "curly") {
    const r = mulberry(seed + 9);
    for (let i = 0; i < 64; i++) {
      const a = r() * Math.PI * 2;
      const el = 0.1 + r() * 1.42;
      const puff = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.03 + r() * 0.012, 8, 6), hairMat));
      const zb = Math.cos(a) * Math.cos(el) * 0.104 - 0.02;
      puff.position.set(Math.sin(a) * Math.cos(el) * 0.1, headY + 0.052 + Math.sin(el) * 0.094, zb < 0.046 ? zb : 0.046);
      headGroup.add(puff);
    }
  }
  if (hat === "cap") {
    const capMat = M.cotton({ tint: 0x26303a, seed: 142 });
    const crown = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat));
    crown.position.set(0, headY + 0.04, 0);
    // Big enough to enclose every hair cap, which would otherwise poke through in patches.
    crown.scale.set(1.08, 1.2, 1.24);
    headGroup.add(crown);
    const brim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.008, 24, 1, false, -Math.PI / 2, Math.PI), capMat));
    brim.position.set(0, headY + 0.045, 0.082);
    brim.scale.z = 1.3;
    headGroup.add(brim);
  } else if (hat === "helmet") {
    const shell = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.112, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), M.plastic({ tint: 0xe8d030, roughness: 0.3, seed: 104 })));
    shell.position.set(0, headY + 0.03, -0.004);
    shell.scale.z = 1.14;
    headGroup.add(shell);
  }
  if (backpack) {
    const pack = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.17, 4, 4, 2), backpack));
    roundBox(pack.geometry, 0.05);
    pack.position.set(0, -0.02, -0.21);
    bones[I.chest].add(pack);
  }

  // ---------- IK ----------
  const hipX = 0.092;
  const legU = V(...J.uLegL).distanceTo(V(...J.lLegL));
  const legL = V(...J.lLegL).distanceTo(V(...J.footL));
  const ARM_UPPER = V(...J.uArmL).distanceTo(V(...J.lArmL));
  // Named apart from the armL/armR pose options, which would otherwise shadow these lengths.
  const ARM_LOWER = V(...J.lArmL).distanceTo(V(...J.handL));
  const qParent = new THREE.Quaternion();
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const m4 = new THREE.Matrix4();
  const P = V();
  const T = V();
  const D = V();
  const K = V();
  const X = V();
  const Y = V();
  const Z = V();
  const aim = (out, dir, pole) => {
    Y.copy(dir).negate();
    Z.copy(pole).addScaledVector(Y, -pole.dot(Y));
    if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1);
    Z.normalize();
    X.crossVectors(Y, Z);
    m4.makeBasis(X, Y, Z);
    out.setFromRotationMatrix(m4);
  };
  const solveTwoBone = (upper, lower, parentQ, origin, target, l1, l2, pole, outQ) => {
    D.copy(target).sub(origin);
    const d = Math.min(D.length(), (l1 + l2) * 0.999);
    D.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    const perp = V().copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
    K.copy(origin).addScaledVector(D, a).addScaledVector(perp, h);
    aim(qA, V().copy(K).sub(origin).normalize(), pole);
    upper.quaternion.copy(parentQ).invert().multiply(qA);
    const end = V().copy(origin).addScaledVector(D, d);
    aim(qB, V().copy(end).sub(K).normalize(), pole);
    lower.quaternion.copy(qA).invert().multiply(qB);
    outQ.copy(qB);
    return end;
  };
  const poleKnee = V(0, 0, 1);
  const poleElbowL = V(0.35, 0, -1);
  const poleElbowR = V(-0.35, 0, -1);
  const eulerQ = (x, y, z, order = "YXZ") => new THREE.Quaternion().setFromEuler(eul.set(x, y, z, order));
  const qH = new THREE.Quaternion();
  const qS = new THREE.Quaternion();
  const qC = new THREE.Quaternion();
  const qLow = new THREE.Quaternion();
  const gaitDefaults = { beta: 0.62, stride: 1.5, lift: 0.07, stance: 0.078, bob: 0.018, crouch: 0.02, lean: 0.03, armSwing: 0.36, elbow: 0.28, sway: 0.012, twist: 0.1 };

  // Low-level pose. Everything optional. Units: metres, radians, and body space (root at feet, +Z forward).
  function pose({
    pos = null,
    yaw = 0,
    phase = 0,
    amp = 1,
    gait = gaitDefaults,
    crouch = 0,
    lean = 0,
    side = 0,
    twist = 0,
    headYaw = 0,
    headPitch = 0,
    hipsOffset = null,
    footL = null,
    footR = null,
    handL = null,
    handR = null,
    armL = null,
    armR = null,
    breathe = 0,
  } = {}) {
    if (pos) root.position.set(pos[0], pos[1], pos[2]);
    root.rotation.y = yaw;
    const G = { ...gaitDefaults, ...gait };
    const ph = phase * Math.PI * 2;
    const hipY = J.hips[1] - G.crouch * amp - crouch + G.bob * amp * Math.cos(ph * 2 - 0.4) + breathe * 0.002;
    const hipLocal = hipsOffset ? hipsOffset : [G.sway * amp * Math.sin(ph), hipY, 0];
    bones[I.hips].position.set(hipLocal[0], hipLocal[1], hipLocal[2]);
    const leanTotal = G.lean * amp + lean;
    qH.copy(eulerQ(leanTotal * 0.35, G.twist * amp * Math.sin(ph) + twist * 0.3, side * 0.3 + 0.03 * amp * Math.cos(ph)));
    bones[I.hips].quaternion.copy(qH);
    const spineQ = eulerQ(leanTotal * 0.35, -G.twist * amp * 0.9 * Math.sin(ph) + twist * 0.35, side * 0.35);
    bones[I.spine].quaternion.copy(spineQ);
    qS.copy(qH).multiply(spineQ);
    const chestQ = eulerQ(leanTotal * 0.3 + breathe * 0.012, -G.twist * amp * 0.6 * Math.sin(ph) + twist * 0.35, side * 0.35);
    bones[I.chest].quaternion.copy(chestQ);
    qC.copy(qS).multiply(chestQ);

    // Legs. The gait path is written in body space and moves at the speed of the body,
    // so the stance foot stays where it landed in the world.
    for (const [sideName, sgn, offs, override] of [["L", 1, 0, footL], ["R", -1, 0.5, footR]]) {
      const f = ((phase + offs) % 1 + 1) % 1;
      let fz;
      let fy;
      let pitch;
      if (f < G.beta) {
        const u = f / G.beta;
        fz = G.stride * G.beta * (0.5 - u);
        const heel = smoothstep(0.62, 1, u);
        fy = heel * 0.075;
        pitch = lerp(-0.26, 0, smoothstep(0, 0.16, u)) + heel * 0.72;
      } else {
        const u = (f - G.beta) / (1 - G.beta);
        fz = G.stride * G.beta * (-0.5 + smoothstep(0, 1, u));
        fy = Math.sin(Math.PI * u) ** 1.3 * G.lift;
        pitch = lerp(0.72, -0.26, smoothstep(0.1, 0.92, u));
      }
      const footPos = override?.pos ?? [sgn * G.stance, 0.095 * (1 - amp) + (0.095 + fy) * amp, fz * amp];
      const footPitch = override ? override.pitch ?? 0 : pitch * amp;
      P.set(sgn * hipX, 0, 0).applyQuaternion(qH).add(bones[I.hips].position);
      T.set(footPos[0], footPos[1], footPos[2]);
      const upper = bones[I[`uLeg${sideName}`]];
      const lower = bones[I[`lLeg${sideName}`]];
      solveTwoBone(upper, lower, qH, P, T, legU, legL, poleKnee, qLow);
      const qFoot = eulerQ(footPitch, override?.yaw ?? 0, 0);
      bones[I[`foot${sideName}`]].quaternion.copy(qLow).invert().multiply(qFoot);
    }

    // Arms: forward kinematics by default, or reach for a target in body space.
    for (const [sideName, sgn, offs, reach, fk] of [["L", 1, 0.5, handL, armL], ["R", -1, 0, handR, armR]]) {
      const upper = bones[I[`uArm${sideName}`]];
      const lower = bones[I[`lArm${sideName}`]];
      const swing = (fk?.swing ?? G.armSwing * amp * Math.sin((phase + offs) * Math.PI * 2)) + (fk?.raise ?? 0);
      const bend = fk?.bend ?? lerp(0.12, G.elbow, amp) + (0.12 * amp * (1 + Math.sin((phase + offs) * Math.PI * 2))) / 2;
      const out = fk?.out ?? 0.09;
      const fkUpper = eulerQ(-swing, 0, sgn * out, "XYZ");
      const fkLower = eulerQ(-bend, 0, 0, "XYZ");
      const w = reach?.w ?? 0;
      if (w <= 0) {
        upper.quaternion.copy(fkUpper);
        lower.quaternion.copy(fkLower);
        bones[I[`hand${sideName}`]].quaternion.identity();
        continue;
      }
      P.copy(upper.position).applyQuaternion(qC).add(chestRootPos(bones, qH, qS));
      const qU = new THREE.Quaternion().copy(qC).multiply(fkUpper);
      const elbow = V(0, -ARM_UPPER, 0).applyQuaternion(qU).add(P);
      const wristFk = V(0, -ARM_LOWER, 0).applyQuaternion(new THREE.Quaternion().copy(qU).multiply(fkLower)).add(elbow);
      T.set(reach.pos[0] / s, reach.pos[1] / s, reach.pos[2] / s).lerp(wristFk, 1 - w);
      solveTwoBone(upper, lower, qC, P, T, ARM_UPPER, ARM_LOWER, sgn > 0 ? poleElbowL : poleElbowR, qLow);
      bones[I[`hand${sideName}`]].quaternion.copy(qLow).invert().multiply(eulerQ(reach.pitch ?? 0, 0, 0));
    }

    // The head stays level and looks where it is told, which is what makes a walk read as alive.
    bones[I.neck].quaternion.copy(eulerQ(-leanTotal * 0.4 + headPitch * 0.4, headYaw * 0.4, 0));
    bones[I.head].quaternion.copy(eulerQ(-leanTotal * 0.25 + headPitch * 0.6, headYaw * 0.6 + G.twist * amp * 0.4 * Math.sin(ph), 0));
  }
  pose();

  return { root, body, bones, I, pose, height, scale: s, headBone: bones[I.head], handBone: (side) => bones[I[`hand${side}`]] };
}

function chestRootPos(bones, qH, qS) {
  const hips = bones[I.hips];
  const spine = bones[I.spine];
  const chest = bones[I.chest];
  return V().copy(chest.position).applyQuaternion(qS).add(V().copy(spine.position).applyQuaternion(qH)).add(hips.position);
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let z = a;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function roundFootprint(g) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) / 0.131;
    const w = Math.sqrt(Math.max(0.12, 1 - z ** 4));
    p.setX(i, p.getX(i) * w * (z > 0 ? 1.04 : 0.86));
  }
  g.computeVertexNormals();
}

function roundBox(g, r) {
  g.computeBoundingBox();
  const b = g.boundingBox;
  const p = g.attributes.position;
  const v = V();
  const c = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(
      Math.max(b.min.x + r, Math.min(b.max.x - r, v.x)),
      Math.max(b.min.y + r, Math.min(b.max.y - r, v.y)),
      Math.max(b.min.z + r, Math.min(b.max.z - r, v.z)),
    );
    v.sub(c);
    if (v.lengthSq() > 0) v.normalize().multiplyScalar(r);
    p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
  }
  g.computeVertexNormals();
}

// ---------- gait from speed ----------
// Stride, stance time, bounce and arm action all follow speed, so a walker can break into a run.
export function gaitForSpeed(v) {
  const run = smoothstep(1.9, 3.2, v);
  return {
    stride: lerp(0.95 + 0.42 * v, 1.4 + 0.42 * v, run),
    beta: lerp(0.62, 0.3, run),
    lift: lerp(0.07, 0.26, run),
    stance: lerp(0.078, 0.05, run),
    bob: lerp(0.018, 0.04, run),
    crouch: lerp(0.02, 0.06, run),
    lean: lerp(0.03, 0.2, run),
    armSwing: lerp(0.36, 0.86, run),
    elbow: lerp(0.28, 1.62, run),
    sway: lerp(0.012, 0.006, run),
    twist: lerp(0.1, 0.2, run),
  };
}

// Makes a character travel a path. Speed keys [[t, m/s], ...] drive everything else.
export function walker(character, path, speedKeys, { startAt = 0, phaseOffset = 0, yawOffset = 0 } = {}) {
  const profile = speedProfile(speedKeys);
  // Phase is integrated once, up front, so any frame can be asked for at any time.
  const rate = 120;
  const from = profile.start;
  const n = Math.ceil((profile.end - from) * rate) + 2;
  const table = new Float32Array(n);
  let ph = phaseOffset;
  for (let i = 0; i < n; i++) {
    table[i] = ph;
    const v = profile.v(from + i / rate);
    ph += v / gaitForSpeed(v).stride / rate;
  }
  const phaseAt = (t) => {
    const f = Math.max(0, (t - from) * rate);
    if (f >= n - 1) return table[n - 1] + ((t - profile.end) * profile.v(profile.end)) / gaitForSpeed(profile.v(profile.end)).stride;
    const i = Math.floor(f);
    return lerp(table[i], table[i + 1], f - i);
  };
  return {
    at(t) {
      const v = profile.v(t);
      const a = path.at(startAt + Math.max(0, profile.s(t)));
      return { pos: a.pos, yaw: a.yaw + yawOffset, speed: v, phase: phaseAt(t), amp: smoothstep(0.02, 0.6, v), gait: gaitForSpeed(v), curvature: a.curvature };
    },
    // Calls character.pose with the travel pose, plus any extra overrides for this moment.
    update(t, extra = {}) {
      const w = this.at(t);
      character.pose({ pos: w.pos, yaw: w.yaw, phase: w.phase, amp: w.amp, gait: w.gait, side: w.curvature * w.speed * 0.04, ...extra });
      return w;
    },
    profile,
    path,
    character,
  };
}

// ---------- rigged models ----------
// Load a rigged glTF/GLB (Mixamo, Ready Player Me, a character artist's export...) and seek its
// clips by time. Use it when a stylised body is not enough. Keep the file in the project.
export function loadRigged(url, { scale = 1, clip = 0, onReady = null } = {}) {
  const holder = new THREE.Group();
  const state = { mixer: null, actions: [], holder, clips: [], ready: false };
  const promise = new GLTFLoader().loadAsync(url).then((gltf) => {
    gltf.scene.scale.setScalar(scale);
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    holder.add(gltf.scene);
    state.clips = gltf.animations;
    state.mixer = new THREE.AnimationMixer(gltf.scene);
    const picked = typeof clip === "string" ? THREE.AnimationClip.findByName(gltf.animations, clip) : gltf.animations[clip];
    if (picked) state.actions.push(state.mixer.clipAction(picked).play());
    state.ready = true;
    onReady?.(state);
    return state;
  });
  window.__hf = window.__hf || {};
  window.__hf.buildReady = window.__hf.buildReady || {};
  window.__hf.buildReady[`rigged:${url}`] = promise;
  state.setTime = (t) => state.mixer?.setTime(t);
  return state;
}
// The same loader under its general name: any .glb or .gltf, a static prop as well as a rigged body.
export const loadModel = loadRigged;

// ---------- vehicles ----------
function stationsLerp(table, x) {
  if (x <= table[0][0]) return table[0];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const a = table[i - 1];
      const b = table[i];
      const t = (x - a[0]) / (b[0] - a[0]);
      const u = t * t * (3 - 2 * t);
      return a.map((v, k) => lerp(v, b[k], u));
    }
  }
  return table[table.length - 1];
}

// x along the car (+x front), y-bottom, y-top, half width. A superellipse section gives flat sides.
const BODY_STATIONS = {
  sedan: [
    [-2.28, 0.46, 0.66, 0.5], [-2.24, 0.34, 0.76, 0.74], [-2.08, 0.27, 0.87, 0.86], [-1.7, 0.24, 0.92, 0.9], [-1.0, 0.22, 0.93, 0.91], [0, 0.22, 0.91, 0.915],
    [0.9, 0.22, 0.86, 0.91], [1.4, 0.22, 0.82, 0.89], [1.95, 0.22, 0.76, 0.84], [2.2, 0.24, 0.7, 0.72], [2.28, 0.32, 0.62, 0.5],
  ],
  van: [
    [-2.42, 0.42, 1.0, 0.7], [-2.36, 0.33, 1.18, 0.9], [-2.0, 0.26, 1.24, 0.95], [-0.6, 0.25, 1.24, 0.96], [0.9, 0.25, 1.2, 0.95],
    [1.45, 0.26, 1.08, 0.93], [1.95, 0.28, 0.95, 0.88], [2.26, 0.34, 0.82, 0.74], [2.34, 0.44, 0.7, 0.5],
  ],
};
const CABIN_STATIONS = {
  sedan: [
    [-1.72, 0.9, 0.915, 0.82], [-1.42, 0.9, 1.08, 0.8], [-0.98, 0.91, 1.34, 0.78], [-0.4, 0.92, 1.42, 0.77], [0.2, 0.91, 1.42, 0.76], [0.62, 0.89, 1.26, 0.77], [1.14, 0.86, 0.885, 0.8],
  ],
  van: [
    [-2.3, 1.2, 1.3, 0.86], [-2.24, 1.2, 1.86, 0.84], [-1.2, 1.22, 1.96, 0.83], [0.2, 1.22, 1.96, 0.82], [0.92, 1.18, 1.84, 0.82], [1.72, 1.02, 1.2, 0.84],
  ],
};

function loftBody(table, xFrom, xTo, { nx = 150, nr = 72, power = 4, tumble = 0, arches = [], tile = 0.15, uvMode = "scale" } = {}) {
  const pos = [];
  const uv = [];
  const idx = [];
  const moves = [];
  const slid = new Map();
  const landed = new Map();
  const core = new Set();
  const DEG = 180 / Math.PI;
  for (let i = 0; i <= nx; i++) {
    const x = lerp(xFrom, xTo, i / nx);
    const [, yb, yt, w] = stationsLerp(table, x);
    const cy = (yb + yt) / 2;
    const hh = (yt - yb) / 2;
    for (let j = 0; j <= nr; j++) {
      const a = (j / nr) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const e = 2 / power;
      const sx = Math.sign(ca) * Math.abs(ca) ** e;
      const sy = Math.sign(sa) * Math.abs(sa) ** e;
      let z = w * sx;
      let y = cy + hh * sy;
      if (tumble) z *= lerp(1, 1 - tumble, Math.max(0, (y - yb) / (yt - yb)));
      // Wheel openings: vertices inside the arch slide out to its edge. This happens after the
      // normals are worked out, so the panel keeps its smooth shading right up to the opening.
      for (const [k, arch] of arches.entries()) {
        const dx = x - arch.x;
        const dy = y - arch.y;
        const d = Math.hypot(dx, dy);
        if (d >= arch.r || d <= 1e-4) continue;
        const v = pos.length / 3;
        if (Math.abs(z) <= w * 0.55) {
          core.add(v);
          continue;
        }
        if (dy < 0) {
          // Below the hub the panel slides sideways to the arch at its own height. Pushed down the
          // arch instead, it hangs round the tyre as a ragged painted skirt.
          const side = dx < 0 ? -1 : 1;
          const ex = side * Math.sqrt(arch.r * arch.r - dy * dy);
          const ang = Math.atan2(dy, ex) * DEG;
          slid.set(v, side * (k + 1));
          landed.set(v, ang < -90 ? ang + 360 : ang);
          moves.push([v, arch.x + ex, y, y, Math.sign(z)]);
        } else {
          landed.set(v, Math.atan2(dy, dx) * DEG);
          moves.push([v, arch.x + (dx / d) * arch.r, arch.y + (dy / d) * arch.r, y, Math.sign(z)]);
        }
      }
      pos.push(x, y, z);
      uv.push(uvMode === "scale" ? x / tile : (x - xFrom) / (xTo - xFrom), uvMode === "scale" ? (j / nr) * 8 / tile : j / nr);
    }
  }
  const wrap = nr + 1;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nr; j++) {
      const a = i * wrap + j;
      const b = a + 1;
      const c = a + wrap;
      const d = c + 1;
      const quad = [a, b, c, d];
      const edge = quad.filter((v) => slid.has(v));
      if (edge.length) {
        // Collapsed onto the arch, spanning the opening, or reaching back across it.
        if (edge.length === 4 || edge.some((v) => slid.get(v) !== slid.get(edge[0]))) continue;
        if (quad.some((v) => core.has(v))) continue;
        if (quad.some((v) => !slid.has(v) && landed.has(v) && edge.some((e) => Math.abs(landed.get(v) - landed.get(e)) > 20))) continue;
      }
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const attr = g.attributes.position;
  const uvAttr = g.attributes.uv;
  // The texture moves with the panel. Left behind, it squeezes into scribbles along the arch.
  const AROUND = 8 / (tile * 5);
  for (const [i, x, y, oldY, side] of moves) {
    attr.setX(i, x);
    attr.setY(i, y);
    uvAttr.setXY(i, x / tile, uvAttr.getY(i) + side * (y - oldY) * AROUND);
  }
  return g;
}

// Cabin paint and glass share one surface, split by a texture painted in (along, around) space.
// Paint is opaque and glass is see-through, so seats and the driver show through the windows.
function cabinMaps(type, paintColor) {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  const paint = `#${new THREE.Color(paintColor).getHexString()}`;
  g.fillStyle = paint;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "copy";
  // Mostly opaque: real car glass reads as a reflection first and a view inside second.
  const glassCol = "rgba(10,16,20,0.74)";
  g.fillStyle = paint;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  const cut = (x0, x1, y0, y1) => {
    g.clearRect(W * x0, H * y0, W * (x1 - x0), H * (y1 - y0));
    g.fillStyle = glassCol;
    g.fillRect(W * x0, H * y0, W * (x1 - x0), H * (y1 - y0));
  };
  // Around the section: the flanks sit at v 0, 0.5 and 1, the roof at v 0.25, hidden underside at 0.75.
  const side = 0.09;
  const windows = type === "van"
    ? [[0.68, 0.79]]
    : [[0.29, 0.53], [0.56, 0.8]];
  for (const [x0, x1] of windows) {
    cut(x0, x1, 0, side);
    cut(x0, x1, 0.5 - side, 0.5 + side);
    cut(x0, x1, 1 - side, 1);
  }
  // Windscreen and rear window sit on top of the section (the canvas is flipped, so the roof is at
  // 0.75), leaving paint at the edges: those are the pillars that hold the roof up. The windscreen
  // is clearer than the side glass, so a driver can be read through it.
  const top = 0.75;
  const screen = 0.15;
  g.clearRect(W * 0.825, H * (top - screen), W * 0.175, H * screen * 2);
  g.fillStyle = "rgba(14,22,26,0.36)";
  g.fillRect(W * 0.825, H * (top - screen), W * 0.175, H * screen * 2);
  if (type !== "van") cut(0, 0.255, top - screen, top + screen);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createCar({ type = "sedan", color = 0xd9a400, taxi = false, driver = null, seed = 1, plate = "NY 4T28", interior = 0x5a4636 } = {}) {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);
  const R = type === "van" ? 0.35 : 0.33;
  const axles = type === "van" ? [1.42, -1.44] : [1.42, -1.36];
  const track = 0.8;
  const paint = M.carPaint({ color, flake: taxi ? 0.25 : 0.6, seed: 91 + (color % 13) });
  const table = BODY_STATIONS[type];
  const len = table[table.length - 1][0];
  const arches = axles.map((x) => ({ x, y: R + 0.01, r: R + 0.075 }));
  const body = shadowed(new THREE.Mesh(loftBody(table, table[0][0], len, { arches, tile: paint.userData.tile }), paint));
  bodyPivot.add(body);
  // Underbody blocks the view through the wheel arches.
  const under = new THREE.Mesh(new THREE.BoxGeometry(len * 1.88, 0.34, 1.3), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 }));
  under.position.set(0, 0.42, 0);
  under.castShadow = true;
  bodyPivot.add(under);
  // A flat undertray: from a low camera the underside of the shell would catch the sky.
  // Kept inside the narrowing nose and tail: a full-size slab sticks out beside them as a black board.
  const tray = new THREE.Mesh(new THREE.BoxGeometry((len - table[0][0]) * 0.855, 0.02, 1.6), new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 1, envMapIntensity: 0 }));
  tray.name = "undertray";
  tray.position.set((len + table[0][0]) / 2, 0.205, 0);
  bodyPivot.add(tray);
  for (const x of axles) {
    for (const z of [0.72, -0.72]) {
      // Only above the sill: a full disc would stick out round the tyre and through the road.
      const well = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, 0.3, 28, 1, false, Math.PI / 2 - 0.32, Math.PI + 0.64), new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 1 }));
      well.rotation.x = Math.PI / 2;
      well.position.set(x, R + 0.01, z);
      bodyPivot.add(well);
    }
  }

  // Cabin: paint on the roof and pillars, dark glass in the window areas.
  const cabT = CABIN_STATIONS[type];
  const cabTex = cabinMaps(type, color);
  const cabin = new THREE.MeshPhysicalMaterial({ map: cabTex, metalness: 0.15, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.4, transparent: true, depthWrite: false });
  const cab = new THREE.Mesh(loftBody(cabT, cabT[0][0], cabT[cabT.length - 1][0], { power: 3.4, tumble: type === "van" ? 0.04 : 0.16, nx: 70, nr: 56, uvMode: "unit" }), cabin);
  cab.castShadow = true;
  cab.renderOrder = 2;
  bodyPivot.add(cab);
  // Dark deck and dashboard, so the top of the body shell does not show through the glass.
  const deck = new THREE.Mesh(new THREE.BoxGeometry((cabT[cabT.length - 1][0] - cabT[0][0]) * 0.8, 0.03, 1.3), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.75 }));
  deck.position.set((cabT[cabT.length - 1][0] + cabT[0][0]) / 2, type === "van" ? 1.22 : 0.93, 0);
  bodyPivot.add(deck);
  if (driver) {
    // The wheel stays below the chin, so the face reads through the windscreen.
    const rimWheel = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 10, 32), M.plastic({ tint: 0x101010, roughness: 0.4 })));
    rimWheel.position.set(0.54, 1.0, 0.38);
    rimWheel.rotation.y = Math.PI / 2;
    rimWheel.rotation.x = 0.35;
    bodyPivot.add(rimWheel);
    // The roof shades the cabin, so it needs its own soft fill. Outward-facing panels ignore it.
    const fill = new THREE.PointLight(0xffe6c8, 0.8, 2.2, 1.6);
    fill.position.set(0.12, 1.28, 0);
    bodyPivot.add(fill);
  }

  // Details: everything that sits on the shell.
  const chromeM = M.chrome();
  const blackPlastic = M.plastic({ tint: 0x0d0d0e, roughness: 0.5 });
  const front = len;
  const rear = table[0][0];
  const bumperY = type === "van" ? 0.48 : 0.42;
  // A round chrome bar catches the road and the sky; a flat black block only ever reads as a hole.
  for (const [x, w] of [[front - 0.02, 1.34], [rear + 0.03, 1.38]]) {
    const bar = shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.083, w, 8, 28), chromeM));
    bar.rotation.x = Math.PI / 2;
    bar.position.set(x, bumperY - 0.06, 0);
    bodyPivot.add(bar);
    const valance = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, w * 0.94, 2, 2, 6), blackPlastic));
    roundBox(valance.geometry, 0.03);
    valance.position.set(x - Math.sign(x) * 0.05, bumperY - 0.17, 0);
    bodyPivot.add(valance);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.78), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.35 }));
  grille.position.set(front - 0.012, bumperY + 0.1, 0);
  bodyPivot.add(grille);
  // The loft is open at the nose. This plate closes it, so nothing inside shows through.
  const nosePlate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.34, 0.98), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.6 }));
  nosePlate.position.set(front - 0.05, bumperY + 0.04, 0);
  bodyPivot.add(nosePlate);
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.74), chromeM);
    slat.position.set(front + 0.006, bumperY + 0.062 + i * 0.024, 0);
    bodyPivot.add(slat);
  }
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d8, emissiveIntensity: 1.6, roughness: 0.1 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1608, emissiveIntensity: 0.35, roughness: 0.18 });
  for (const z of [0.61, -0.61]) {
    // Round lamps set in from the corner: the nose curves away fast, and anything long pokes through twice.
    const lampZ = z * 0.98;
    const lamp = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), lampMat));
    lamp.scale.set(0.07, 0.078, 0.078);
    lamp.position.set(front - 0.1, bumperY + 0.16, lampZ);
    bodyPivot.add(lamp);
    const ring = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.01, 10, 32), chromeM));
    ring.rotation.y = Math.PI / 2 - Math.sign(z) * 0.5;
    ring.position.set(front - 0.06, bumperY + 0.16, lampZ);
    bodyPivot.add(ring);
    const tail = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.42, 1, 2, 6), brakeMat));
    roundBox(tail.geometry, 0.02);
    tail.position.set(rear + 0.05, bumperY + 0.26, z * 0.98);
    bodyPivot.add(tail);
  }
  const plateTex = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const g = c.getContext("2d");
    g.fillStyle = "#e8e4d0";
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = "#17233a";
    g.font = "800 46px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(plate, 128, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  for (const [x, ry] of [[front + 0.086, Math.PI / 2], [rear - 0.075, -Math.PI / 2]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4 }));
    p.rotation.y = ry;
    p.position.set(x, bumperY - 0.07, 0);
    bodyPivot.add(p);
  }
  // Door seams and handles: thin dark lines hugging the flanks.
  const seam = new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 0.8 });
  const doorXs = type === "van" ? [1.0, -0.2] : [0.82, -0.1, -1.0];
  for (const x of doorXs) {
    for (const z of [0.918, -0.918]) {
      // Stops short of the shoulder, where the panel curves away and a straight line would float.
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.34, 0.004), seam);
      bar.position.set(x, 0.55, z);
      bodyPivot.add(bar);
    }
  }
  for (const x of type === "van" ? [0.75] : [0.42, -0.5]) {
    for (const z of [0.885, -0.885]) {
      const handle = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.02), chromeM));
      handle.position.set(x, 0.76, z);
      bodyPivot.add(handle);
    }
  }
  // Door mirrors: a stalk from the top of the door, so the head is visibly held by something.
  const mirrorX = type === "van" ? 1.3 : 0.7;
  const mirrorY = type === "van" ? 1.16 : 0.97;
  const doorZ = type === "van" ? 0.86 : 0.78;
  const mirrorPaint = new THREE.MeshPhysicalMaterial({ color, clearcoat: 1, roughness: 0.4 });
  for (const side of [1, -1]) {
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.16, 2, 3, 3), mirrorPaint));
    roundBox(head.geometry, 0.03);
    head.position.set(mirrorX, mirrorY, side * (doorZ + 0.2));
    bodyPivot.add(head);
    const stalk = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.2), blackPlastic));
    stalk.position.set(mirrorX, mirrorY - 0.05, side * (doorZ + 0.07));
    stalk.rotation.x = -side * 0.22;
    bodyPivot.add(stalk);
  }
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.54), blackPlastic);
  wiper.position.set(type === "van" ? 1.56 : 0.98, type === "van" ? 1.06 : 0.905, 0.16);
  bodyPivot.add(wiper);
  // Taxi sign on the roof.
  let roofSign = null;
  if (taxi) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#f6efc8";
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = "#171717";
    g.font = "900 46px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("TAXI", 128, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.35 });
    // Every face of the housing glows: a dark end looks like a hole in the sign.
    const housing = new THREE.MeshStandardMaterial({ color: 0xf6efc8, emissive: 0xfff0c4, emissiveIntensity: 0.7, roughness: 0.35 });
    roofSign = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.52), [housing, housing, housing, housing, signMat, signMat]));
    roofSign.rotation.y = Math.PI / 2;
    roofSign.position.set(-0.15, 1.485, 0);
    bodyPivot.add(roofSign);
    // Checker band along the flanks.
    const cc = document.createElement("canvas");
    cc.width = 512;
    cc.height = 32;
    const cg = cc.getContext("2d");
    for (let x = 0; x < 64; x++) {
      for (let y = 0; y < 4; y++) {
        cg.fillStyle = (x + y) % 2 ? "#111" : "#efe8d0";
        cg.fillRect(x * 8, y * 8, 8, 8);
      }
    }
    const checker = new THREE.CanvasTexture(cc);
    checker.colorSpace = THREE.SRGBColorSpace;
    for (const [z, ry] of [[0.919, 0], [-0.919, Math.PI]]) {
      // Runs between the wheel arches; it must not bridge the openings.
      const band = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.1), new THREE.MeshPhysicalMaterial({ map: checker, roughness: 0.3, clearcoat: 1 }));
      band.rotation.y = ry;
      band.position.set(0.03, 0.62, z);
      bodyPivot.add(band);
    }
  }

  // Wheels.
  const wheels = [];
  const tyreM = M.tyre();
  const rimM = M.chrome({ tint: 0xa9acb0, roughness: 0.22 });
  const discM = M.brushedMetal({ tint: 0x6b6d70 });
  const tyreProfile = (() => {
    const w = 0.115;
    const r = R;
    const rim = R * 0.62;
    const pts = [[rim, -w * 0.9], [rim + 0.02, -w * 0.98], [r - 0.03, -w], [r - 0.006, -w * 0.82], [r, -w * 0.6], [r, w * 0.6], [r - 0.006, w * 0.82], [r - 0.03, w], [rim + 0.02, w * 0.98], [rim, w * 0.9]];
    return new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 48);
  })();
  // Lathe UVs are per profile point. Give the tread most of the texture, the sidewalls the narrow edges.
  const TYRE_V = [0, 0.02, 0.05, 0.08, 0.1, 0.9, 0.92, 0.95, 0.98, 1];
  const uvT = tyreProfile.attributes.uv;
  for (let i = 0; i < uvT.count; i++) uvT.setY(i, TYRE_V[i % TYRE_V.length]);
  axles.forEach((ax, ai) => {
    for (const z of [track, -track]) {
      const steer = new THREE.Group();
      steer.position.set(ax, R, z);
      group.add(steer);
      const spin = new THREE.Group();
      steer.add(spin);
      const tyreMesh = shadowed(new THREE.Mesh(tyreProfile, tyreM));
      tyreMesh.rotation.x = Math.PI / 2;
      spin.add(tyreMesh);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.03, 32), discM);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = Math.sign(z) * -0.02;
      spin.add(disc);
      const hubZ = Math.sign(z) * 0.08;
      const hub = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.03, 18), rimM));
      hub.rotation.x = Math.PI / 2;
      hub.position.z = hubZ;
      spin.add(hub);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const spoke = shadowed(new THREE.Mesh(new THREE.BoxGeometry(R * 0.52, 0.034, 0.018), rimM));
        spoke.position.set(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3, hubZ);
        spoke.rotation.z = a;
        spin.add(spoke);
      }
      const rimLip = shadowed(new THREE.Mesh(new THREE.TorusGeometry(R * 0.62, 0.016, 10, 40), rimM));
      rimLip.position.z = hubZ * 0.9;
      spin.add(rimLip);
      wheels.push({ steer, spin, front: ai === 0 });
    }
  });

  // Inside: only what shows above the door line. Seat backs, headrests, a rear bench and a dashboard.
  // Mid-tone leather, because near-black shapes read as holes cut in the car.
  const seatM = M.leather({ tint: interior });
  const seatTile = seatM.userData.tile;
  const part = (w, h, d, x, y, z, material = seatM) => {
    const box = new THREE.BoxGeometry(w, h, d, 2, 3, 3);
    // Texture in metres: a box's own UVs would blow the grain up to the size of the seat.
    const uv = box.attributes.uv;
    const normal = box.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const across = Math.abs(normal.getX(i)) > 0.5 ? d : w;
      const along = Math.abs(normal.getY(i)) > 0.5 ? d : h;
      uv.setXY(i, (uv.getX(i) * across) / seatTile, (uv.getY(i) * along) / seatTile);
    }
    const mesh = new THREE.Mesh(box, material);
    roundBox(mesh.geometry, Math.min(w, h, d) * 0.4);
    mesh.position.set(x, y, z);
    bodyPivot.add(mesh);
    return mesh;
  };
  if (type !== "van") {
    for (const z of [0.38, -0.38]) {
      part(0.12, 0.34, 0.44, -0.04, 1.08, z).rotation.z = 0.12;
      part(0.09, 0.13, 0.22, -0.08, 1.31, z);
    }
    part(0.14, 0.26, 1.36, -0.86, 1.04, 0);
    for (const z of [0.4, -0.4]) part(0.08, 0.1, 0.2, -0.9, 1.21, z);
    part(0.34, 0.03, 1.36, -1.14, 0.97, 0, blackPlastic);
    part(0.26, 0.1, 1.32, 0.72, 0.97, 0, M.plastic({ tint: 0x26211d, roughness: 0.6 }));
  }
  if (driver) {
    // Seated with the head clear of the roof: root at floor level, hips low behind the wheel.
    // When you pose the driver, pass yaw: Math.PI / 2, since pose() sets the yaw on every call.
    driver.root.position.set(0.2, 0, 0.38);
    driver.root.rotation.y = Math.PI / 2;
    bodyPivot.add(driver.root);
  }

  bodyPivot.userData.brakeMat = brakeMat;
  return { group, bodyPivot, wheels, radius: R, brakeMat, lampMat, axleFront: axles[0], axleRear: axles[1], wheelBase: axles[0] - axles[1], length: 2 * Math.abs(front), driver };
}

// Drives a car along a path from a speed profile. Nose dive, squat and body roll come out of a
// spring driven by acceleration; locking the brakes stops the wheels turning.
export function driver(car, path, speedKeys, { startAt = 0, from = 0, to = 60, lockBelow = null, brakeOn = -1.2 } = {}) {
  const profile = speedProfile(speedKeys);
  const pitch = springTrack((t) => -profile.a(t) * 0.0078, { from: from - 1, to: to + 2, frequency: 1.5, damping: 0.62 });
  const roll = springTrack((t) => {
    const a = path.at(startAt + Math.max(0, profile.s(t)));
    return a.curvature * profile.v(t) ** 2 * 0.012;
  }, { from: from - 1, to: to + 2, frequency: 1.3, damping: 0.5 });
  const lock = lockBelow;
  const wheelAngle = (t) => {
    const sNow = Math.max(0, profile.s(t));
    if (lock && t >= lock.at) return Math.max(0, profile.s(lock.at)) / car.radius;
    return sNow / car.radius;
  };
  return {
    update(t) {
      const sNow = startAt + Math.max(0, profile.s(t));
      const a = path.at(sNow);
      const yaw = a.yaw - Math.PI / 2;
      car.group.position.set(a.pos[0], a.pos[1], a.pos[2]);
      car.group.rotation.y = yaw;
      car.bodyPivot.rotation.z = -pitch(t);
      car.bodyPivot.rotation.x = roll(t);
      const bumps = Math.sin(sNow * 1.7) * 0.0022 + Math.sin(sNow * 4.3) * 0.0012;
      car.bodyPivot.position.y = bumps * Math.min(1, profile.v(t) / 3);
      const spin = -wheelAngle(t);
      const steerAngle = Math.atan(a.curvature * car.wheelBase);
      for (const w of car.wheels) {
        w.spin.rotation.z = spin;
        if (w.front) w.steer.rotation.y = Math.max(-0.5, Math.min(0.5, steerAngle));
      }
      const braking = profile.a(t) < brakeOn;
      car.brakeMat.emissiveIntensity = braking ? 5.5 : 0.45;
      return { ...a, speed: profile.v(t), braking };
    },
    profile,
  };
}

// ---------- bicycle ----------
export function createBicycle({ color = 0x1e6a8c } = {}) {
  const g = new THREE.Group();
  const R = 0.34;
  const frameM = M.carPaint({ color, flake: 0.5, seed: 95 });
  const steelM = M.chrome({ tint: 0xb6b8ba, roughness: 0.2 });
  const tube = (a, b, r, mat = frameM) => {
    const A = V(...a);
    const B = V(...b);
    const len = A.distanceTo(B);
    const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat));
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize());
    g.add(m);
    return m;
  };
  // Bike runs along +Z. Points are [x, y, z].
  const BB = [0, 0.28, 0];
  const REAR = [0, R, -0.5];
  const FRONT = [0, R, 0.58];
  const SEAT = [0, 0.84, -0.17];
  const HEAD_T = [0, 0.86, 0.38];
  const HEAD_B = [0, 0.72, 0.43];
  tube(BB, SEAT, 0.017);
  tube(BB, HEAD_B, 0.022);
  tube(SEAT, HEAD_T, 0.017);
  tube(BB, [0.04, R, -0.5], 0.009);
  tube(BB, [-0.04, R, -0.5], 0.009);
  tube(SEAT, [0.04, R, -0.5], 0.008);
  tube(SEAT, [-0.04, R, -0.5], 0.008);
  const saddle = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.26, 2, 1, 4), M.leather({ tint: 0x151515 })));
  roundBox(saddle.geometry, 0.018);
  saddle.position.set(0, 0.9, -0.18);
  g.add(saddle);
  tube(SEAT, [0, 0.89, -0.18], 0.012, steelM);
  const steer = new THREE.Group();
  steer.position.set(...HEAD_T);
  g.add(steer);
  const tubeIn = (parentGroup, a, b, r, mat) => {
    const A = V(...a);
    const B = V(...b);
    const len = A.distanceTo(B);
    const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat));
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize());
    parentGroup.add(m);
    return m;
  };
  tubeIn(steer, [0, 0.12, -0.03], [0, -0.14, 0.05], 0.018, frameM);
  tubeIn(steer, [0.03, -0.14, 0.05], [0.03, R - 0.86, 0.2], 0.01, frameM);
  tubeIn(steer, [-0.03, -0.14, 0.05], [-0.03, R - 0.86, 0.2], 0.01, frameM);
  tubeIn(steer, [-0.26, 0.13, -0.05], [0.26, 0.13, -0.05], 0.011, steelM);
  const wheel = (parent, x, y, z) => {
    const spin = new THREE.Group();
    spin.position.set(x, y, z);
    parent.add(spin);
    const tyreM = M.tyre({ seed: 112 });
    const t = shadowed(new THREE.Mesh(new THREE.TorusGeometry(R - 0.016, 0.016, 10, 56), tyreM));
    t.rotation.y = Math.PI / 2;
    spin.add(t);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.036, 0.007, 8, 48), steelM);
    rim.rotation.y = Math.PI / 2;
    spin.add(rim);
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, R - 0.04, 4), steelM);
      spoke.position.set(0, Math.cos(a) * (R - 0.04) * 0.5, Math.sin(a) * (R - 0.04) * 0.5);
      spoke.rotation.x = a;
      spin.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 12), steelM);
    hub.rotation.z = Math.PI / 2;
    spin.add(hub);
    return spin;
  };
  const rearWheel = wheel(g, ...REAR);
  const frontWheel = wheel(steer, 0, R - 0.86, 0.2);
  const crank = new THREE.Group();
  crank.position.set(...BB);
  g.add(crank);
  const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.006, 26), steelM);
  chainring.rotation.z = Math.PI / 2;
  chainring.position.x = 0.05;
  crank.add(chainring);
  const pedalM = M.plastic({ tint: 0x141414 });
  const CRANK = 0.17;
  for (const [x, a] of [[0.07, 0], [-0.07, Math.PI]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.024, CRANK), steelM);
    arm.position.set(x, Math.cos(a) * CRANK * 0.5, Math.sin(a) * CRANK * 0.5);
    arm.rotation.x = a + Math.PI / 2;
    crank.add(arm);
  }
  const pedals = [0.1, -0.1].map((x) => {
    const p = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.08), pedalM));
    p.position.x = x;
    g.add(p);
    return p;
  });
  return { group: g, steer, rearWheel, frontWheel, crank, pedals, radius: R, crankLength: CRANK, bb: BB, saddleY: 0.92, saddleZ: -0.17, barY: HEAD_T[1] + 0.13, barZ: HEAD_T[2] - 0.05 };
}

// Rides a bicycle along a path with a rider on it: pedals turn with distance, feet stay on them,
// hands stay on the bars, and the whole thing leans into corners.
export function rider(bike, person, path, speedKeys, { startAt = 0 } = {}) {
  const profile = speedProfile(speedKeys);
  bike.group.add(person.root);
  const gearing = 2.6;
  const S = 1 / person.scale;
  return {
    update(t, { headYaw = 0, headPitch = 0 } = {}) {
      const sNow = startAt + Math.max(0, profile.s(t));
      const a = path.at(sNow);
      bike.group.position.set(a.pos[0], a.pos[1], a.pos[2]);
      bike.group.rotation.y = a.yaw;
      const v = profile.v(t);
      bike.group.rotation.z = -a.curvature * v * v * 0.09;
      const spin = sNow / bike.radius;
      bike.rearWheel.rotation.x = spin;
      bike.frontWheel.rotation.x = spin;
      bike.steer.rotation.y = Math.max(-0.45, Math.min(0.45, a.curvature * 1.1));
      const crankA = spin / gearing;
      bike.crank.rotation.x = crankA;
      const footAt = (off, x) => {
        const c = crankA + off;
        const y = bike.bb[1] + Math.cos(c) * bike.crankLength;
        const z = bike.bb[2] + Math.sin(c) * bike.crankLength;
        return { y, z, x };
      };
      const fl = footAt(0, 0.1);
      const fr = footAt(Math.PI, -0.1);
      bike.pedals[0].position.set(0.1, fl.y, fl.z);
      bike.pedals[1].position.set(-0.1, fr.y, fr.z);
      person.pose({
        amp: 0,
        hipsOffset: [0, (bike.saddleY + 0.06) * S, (bike.saddleZ + 0.01) * S],
        lean: 0.5,
        footL: { pos: [fl.x * S, (fl.y + 0.1) * S, (fl.z - 0.05) * S], pitch: 0.18 + Math.sin(crankA) * 0.12 },
        footR: { pos: [fr.x * S, (fr.y + 0.1) * S, (fr.z - 0.05) * S], pitch: 0.18 - Math.sin(crankA) * 0.12 },
        handL: { pos: [0.2, bike.barY, bike.barZ], w: 1, pitch: -1.2 },
        handR: { pos: [-0.2, bike.barY, bike.barZ], w: 1, pitch: -1.2 },
        headPitch: -0.45 + headPitch,
        headYaw,
      });
      return { ...a, speed: v };
    },
    profile,
  };
}
