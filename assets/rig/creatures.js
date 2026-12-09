// creatures.js: four-legged animals with fur, built on sculpt.js.
//
// One body plan, a few species as proportions. Feet are planted by IK and the gait phase comes
// from distance travelled, like the people in actors.js. The look is a stylised animated short.
// For another animal, read how this one is assembled and build yours the same way with sculpt.js.
import * as THREE from "three";
import { sculpt, createRig, chain, fur } from "./sculpt.js";
import { speedProfile, smoothstep } from "./motion.js";

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const wave = (x, seed = 0) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i + seed * 57.3), hash(i + 1 + seed * 57.3), u) * 2 - 1;
};

// Proportions relative to the cat. `size` scales the whole animal; the rest reshape it.
export const SPECIES = {
  cat: { size: 1, leg: 0.94, body: 1, girth: 1.04, neck: 1, head: 1.12, snout: 1, ear: "point", earSize: 1, tail: 1, tailGirth: 1, eye: 0.96, fur: 0.013, pupil: "slit" },
  dog: { size: 2, leg: 1.12, body: 1.05, girth: 1.02, neck: 1.15, head: 0.94, snout: 2.5, ear: "flop", earSize: 1.7, tail: 0.6, tailGirth: 0.8, eye: 0.8, fur: 0.009, pupil: "round", whiskers: 0 },
  fox: { size: 1.3, leg: 1.12, body: 1.05, girth: 0.9, neck: 1.05, head: 0.92, snout: 2.1, ear: "point", earSize: 1.35, tail: 1.15, tailGirth: 2.3, eye: 0.86, fur: 0.014, pupil: "slit" },
};

const COATS = {
  tabby: { base: 0xd58a3c, dark: 0x8f4f1c, light: 0xf6e7cf },
  tuxedo: { base: 0x1b1b20, dark: 0x101013, light: 0xf4f1ea },
  solid: { base: 0x8d9099, dark: 0x6d7079, light: 0xb9bcc4 },
  points: { base: 0xeadfcd, dark: 0x4a3426, light: 0xf5eee2 },
  fox: { base: 0xd9642a, dark: 0x2a1a14, light: 0xf5efe6 },
  patch: { base: 0xf1ece2, dark: 0x8a5a34, light: 0xf8f5ee },
};

// species: "cat" | "dog" | "fox", or your own proportions object (see SPECIES).
// coat: { pattern: "tabby" | "tuxedo" | "solid" | "points" | "fox" | "patch", base, dark, light } (hex colours).
// eyes: iris colour. detail: 1 for a hero, 0.6 for a background animal (coarser skin, fewer fur shells).
export function createQuadruped({ species = "cat", coat = {}, eyes = null, detail = 1, seed = 1 } = {}) {
  const sp = typeof species === "string" ? SPECIES[species] : { ...SPECIES.cat, ...species };
  if (!sp) throw new Error(`createQuadruped: unknown species "${species}". Use ${Object.keys(SPECIES).join(", ")} or pass proportions.`);
  const pattern = coat.pattern ?? (species === "fox" ? "fox" : species === "dog" ? "patch" : "tabby");
  const C = { ...(COATS[pattern] ?? COATS.solid), ...coat };
  const col = { base: new THREE.Color(C.base), dark: new THREE.Color(C.dark), light: new THREE.Color(C.light) };

  // ---- rest pose, metres, before `size`. +Z is forward. ----
  const kl = sp.leg;
  const kb = sp.body;
  const kg = sp.girth;
  const kh = sp.head;
  const backY = 0.235 * kl;
  const zC = 0.09 * kb;
  const zH = -0.13 * kb;
  const neckTop = [0, backY + 0.085 * sp.neck, zC + 0.05 + 0.055 * sp.neck];
  const headC = [neckTop[0], neckTop[1] + 0.012, neckTop[2] + 0.012];
  const hx = 0.048 * kg;
  const hxH = 0.052 * kg;
  const tailN = 6;
  const tailPts = [];
  for (let i = 0; i <= tailN; i++) {
    const u = i / tailN;
    const len = 0.34 * sp.tail;
    // Leaves the rump level, then lifts.
    tailPts.push([0, backY + 0.012 + len * (0.25 * u + 0.55 * u * u), zH - 0.06 - len * (0.9 * u - 0.35 * u * u)]);
  }
  const J = {
    hips: { at: [0, backY, zH] },
    spine: { at: [0, backY + 0.004, (zH + zC) / 2], parent: "hips" },
    chest: { at: [0, backY, zC], parent: "spine" },
    neck: { at: [0, backY + 0.03, zC + 0.05], parent: "chest" },
    head: { at: neckTop, parent: "neck" },
    earL: { at: [0.036 * kh, headC[1] + 0.042 * kh, headC[2] - 0.012 * kh], parent: "head" },
    earR: { at: [-0.036 * kh, headC[1] + 0.042 * kh, headC[2] - 0.012 * kh], parent: "head" },
  };
  for (let i = 0; i < tailN; i++) J[`tail${i + 1}`] = { at: tailPts[i], parent: i ? `tail${i}` : "hips" };
  for (const [s, sgn] of [["L", 1], ["R", -1]]) {
    J[`shF${s}`] = { at: [sgn * hx, backY - 0.035, zC + 0.01], parent: "chest" };
    J[`elF${s}`] = { at: [sgn * hx, 0.118 * kl, zC - 0.02], parent: `shF${s}` };
    J[`pwF${s}`] = { at: [sgn * hx, 0.028, zC + 0.008], parent: `elF${s}` };
    J[`hpH${s}`] = { at: [sgn * hxH, backY - 0.03, zH - 0.01], parent: "hips" };
    J[`knH${s}`] = { at: [sgn * hxH, 0.125 * kl, zH + 0.03], parent: `hpH${s}` };
    J[`hkH${s}`] = { at: [sgn * hxH, 0.07 * kl, zH - 0.035], parent: `knH${s}` };
    J[`pwH${s}`] = { at: [sgn * hxH, 0.024, zH - 0.02], parent: `hkH${s}` };
  }
  const rig = createRig(J);

  // ---- flesh ----
  const sn = 0.02 * sp.snout * kh;
  const parts = [
    { tag: "chest", bone: "chest", at: [0, backY - 0.012, zC - 0.005], r: [0.06 * kg, 0.07 * kg, 0.078] },
    { tag: "body", bone: "spine", from: [0, backY - 0.01, zC - 0.03], to: [0, backY - 0.006, zH + 0.04], r: [0.063 * kg, 0.059 * kg], blend: 0.03 },
    { tag: "body", bone: "hips", at: [0, backY - 0.008, zH + 0.005], r: [0.058 * kg, 0.066 * kg, 0.07], blend: 0.03 },
    { tag: "neck", bone: "neck", from: [0, backY + 0.012, zC + 0.035], to: [headC[0], headC[1] - 0.012, headC[2] - 0.02], r: [0.048 * kg, 0.04 * kh], blend: 0.03 },
    { tag: "head", bone: "head", at: headC, r: [0.06 * kh, 0.052 * kh, 0.056 * kh] },
    { tag: "head", bone: "head", at: [0.03 * kh, headC[1] - 0.018 * kh, headC[2] + 0.028 * kh], r: 0.03 * kh, blend: 0.025 },
    { tag: "head", bone: "head", at: [-0.03 * kh, headC[1] - 0.018 * kh, headC[2] + 0.028 * kh], r: 0.03 * kh, blend: 0.025 },
    { tag: "muzzle", bone: "head", from: [0, headC[1] - 0.02 * kh, headC[2] + 0.035 * kh], to: [0, headC[1] - 0.022 * kh, headC[2] + 0.034 * kh + sn], r: [0.027 * kh, (0.021 - 0.002 * (sp.snout - 1)) * kh], blend: 0.018 },
    { tag: "muzzle", bone: "head", at: [0, headC[1] - 0.034 * kh, headC[2] + 0.028 * kh + sn * 0.7], r: 0.015 * kh, blend: 0.014 },
  ];
  const eyeR = 0.0165 * kh * sp.eye;
  const eyeAt = (sgn) => [sgn * 0.027 * kh, headC[1] + 0.006 * kh, headC[2] + 0.042 * kh];
  for (const sgn of [1, -1]) parts.push({ cut: true, at: eyeAt(sgn), r: eyeR * 0.94, blend: 0.004 });
  for (const [s, sgn] of [["L", 1], ["R", -1]]) {
    const sh = J[`shF${s}`].at;
    const el = J[`elF${s}`].at;
    const pw = J[`pwF${s}`].at;
    parts.push(
      { tag: "leg", bone: `shF${s}`, from: sh, to: el, r: [0.031 * kg, 0.022], blend: 0.022 },
      { tag: "leg", bone: `elF${s}`, from: el, to: pw, r: [0.021, 0.0165], blend: 0.012 },
      { tag: "paw", bone: `pwF${s}`, at: [pw[0], 0.017, pw[2] + 0.012], r: [0.02, 0.016, 0.027], blend: 0.012 },
    );
    const hp = J[`hpH${s}`].at;
    const kn = J[`knH${s}`].at;
    const hk = J[`hkH${s}`].at;
    const hw = J[`pwH${s}`].at;
    parts.push(
      { tag: "leg", bone: `hpH${s}`, at: [hp[0] * 0.92, hp[1] - 0.02, hp[2] + 0.012], r: [0.036 * kg, 0.052, 0.05], blend: 0.03 },
      { tag: "leg", bone: `hpH${s}`, from: hp, to: kn, r: [0.036 * kg, 0.027], blend: 0.022 },
      { tag: "leg", bone: `knH${s}`, from: kn, to: hk, r: [0.024, 0.0155], blend: 0.014 },
      { tag: "leg", bone: `hkH${s}`, from: hk, to: [hw[0], hw[1] + 0.006, hw[2]], r: [0.015, 0.014], blend: 0.01 },
      { tag: "paw", bone: `pwH${s}`, at: [hw[0], 0.016, hw[2] + 0.014], r: [0.019, 0.015, 0.027], blend: 0.012 },
    );
  }
  const tailR = tailPts.map((_, i) => (0.019 - 0.007 * (i / tailN)) * sp.tailGirth * (sp.tailGirth > 1.5 ? Math.sin(Math.PI * (0.18 + 0.72 * (i / tailN))) * 1.05 + 0.12 : 1));
  parts.push(...chain([[0, backY + 0.004, zH - 0.03], ...tailPts.slice(1)], [tailR[0], ...tailR.slice(1)], { tag: "tail", bone: ["hips", "tail1", "tail2", "tail3", "tail4", "tail5"], blend: 0.012 }));

  // ---- coat ----
  const tmp = new THREE.Color();
  const bodyLen = zC - zH;
  const colorAt = (p, { part, normal }) => {
    const tag = part.tag;
    const under = smoothstep(-0.15, -0.75, normal.y) * (tag === "body" || tag === "chest" || tag === "neck" ? 1 : 0);
    const face = clamp01((p.z - headC[2] - 0.012 * kh) / (0.03 * kh)) * (tag === "muzzle" || tag === "head" ? 1 : 0) * smoothstep(headC[1] + 0.012 * kh, headC[1] - 0.012 * kh, p.y);
    const sock = tag === "paw" ? 1 : tag === "leg" ? smoothstep(0.06, 0.035, p.y) : 0;
    const tailU = tag === "tail" ? clamp01((zH - 0.06 - p.z) / (0.34 * sp.tail * 0.55)) : 0;
    tmp.copy(col.base);
    if (pattern === "tabby") {
      const wob = Math.sin(p.y * 70 + p.x * 40) * 0.7;
      let stripe = 0;
      if (tag === "body" || tag === "chest") stripe = smoothstep(0.25, 0.6, Math.sin((p.z / bodyLen) * 30 + wob)) * smoothstep(-0.5, 0.1, normal.y);
      else if (tag === "leg") stripe = smoothstep(0.3, 0.7, Math.sin(p.y * 150 + p.z * 40)) * smoothstep(backY - 0.05, backY - 0.09, p.y);
      else if (tag === "tail") stripe = smoothstep(0.2, 0.6, Math.sin(tailU * 26));
      else if (tag === "head") stripe = smoothstep(0.35, 0.7, Math.sin(p.x * 260 / kh)) * smoothstep(headC[1] + 0.02 * kh, headC[1] + 0.04 * kh, p.y) * smoothstep(headC[2] - 0.03 * kh, headC[2], p.z);
      tmp.lerp(col.dark, stripe * 0.85);
      tmp.lerp(col.light, Math.max(under * 0.9, face * 0.95, sock * 0.6));
    } else if (pattern === "tuxedo") {
      const bib = tag === "chest" || tag === "neck" ? smoothstep(0.0, 0.5, normal.z - normal.y * 0.6) * smoothstep(backY + 0.02, backY - 0.02, p.y) : 0;
      tmp.lerp(col.light, Math.max(bib, face, sock, under * 0.8, smoothstep(0.85, 0.95, tailU)));
    } else if (pattern === "points") {
      const mask = tag === "muzzle" ? 1 : tag === "head" ? smoothstep(headC[2] - 0.005 * kh, headC[2] + 0.035 * kh, p.z) : 0;
      const legs = tag === "paw" ? 1 : tag === "leg" ? smoothstep(0.13 * kl, 0.05 * kl, p.y) : 0;
      tmp.lerp(col.dark, Math.max(mask, legs, tag === "tail" ? smoothstep(0, 0.35, tailU) : 0) * 0.92);
      tmp.lerp(col.light, under * 0.5);
    } else if (pattern === "fox") {
      tmp.lerp(col.light, Math.max(under, face, smoothstep(0.72, 0.86, tailU), tag === "chest" || tag === "neck" ? smoothstep(0.1, 0.6, normal.z - normal.y) * 0.9 : 0));
      tmp.lerp(col.dark, tag === "paw" ? 0.95 : tag === "leg" ? smoothstep(0.14 * kl, 0.07 * kl, p.y) * 0.95 : 0);
    } else if (pattern === "patch") {
      const n = Math.sin(p.x * 38 + seed * 1.7) + Math.sin(p.y * 31 + p.z * 27 + seed * 0.9) + Math.sin(p.z * 44 - p.x * 21 + seed * 2.3);
      const blot = smoothstep(0.55, 0.9, n) * (tag === "paw" || tag === "muzzle" ? 0 : 1);
      tmp.lerp(col.dark, blot);
      tmp.lerp(col.light, Math.max(face * 0.6, sock * 0.5));
    } else {
      tmp.lerp(col.light, under * 0.7);
      tmp.lerp(col.dark, smoothstep(0.3, 0.9, normal.y) * 0.35);
    }
    return tmp;
  };
  const furAt = (p, { part }) => {
    const tag = part.tag;
    // Fur stays short round the eyes, or it closes over them.
    const eyeGap = Math.hypot(Math.abs(p.x) - 0.027 * kh, p.y - headC[1] - 0.006 * kh, p.z - headC[2] - 0.042 * kh);
    if (eyeGap < eyeR * 2.6) return 0.5 * smoothstep(eyeR * 1.05, eyeR * 2.6, eyeGap);
    if (tag === "muzzle") return 0.3;
    if (tag === "head") return 0.55 + 0.25 * smoothstep(headC[2], headC[2] - 0.04 * kh, p.z);
    if (tag === "paw") return 0.32;
    if (tag === "leg") return 0.45 + 0.35 * smoothstep(0.08, 0.16, p.y);
    if (tag === "tail") return 1.15 * (sp.tailGirth > 1.5 ? 1.5 : 1);
    if (tag === "chest" || tag === "neck") return 1.1;
    return 1;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(sp.size);
  root.add(body);
  body.add(rig.root);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.95, vertexColors: true });
  const skin = sculpt(parts, { voxel: 0.0052 / Math.min(1, detail), blend: 0.02, rig, material: skinMat, colorAt, furAt });
  const furOpts = { length: sp.fur, layers: Math.round(26 * detail), density: 950 / Math.sqrt(sp.size), thickness: 0.9, rootShade: 0.55, seed };
  fur(skin, furOpts);

  // ---- ears ----
  const earMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, vertexColors: true });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0xd9a39a, roughness: 0.8 });
  // Dark ears on a pointed or foxy coat, and on a patched one, where pale ears vanish against a pale head.
  const earBase = pattern === "points" || pattern === "fox" || pattern === "patch" ? col.dark : col.base;
  const ears = {};
  for (const [s, sgn] of [["L", 1], ["R", -1]]) {
    const holder = new THREE.Group();
    const es = 0.045 * kh * sp.earSize;
    let outer;
    if (sp.ear === "flop") {
      const g = new THREE.SphereGeometry(1, 20, 14);
      g.scale(es * 0.62, es * 1.05, es * 0.2);
      g.translate(0, -es * 0.75, 0);
      outer = new THREE.Mesh(g, earMat);
      outer.rotation.set(0.1, 0, sgn * -0.55);
      holder.position.set(sgn * 0.012 * kh, -0.012 * kh, -0.004);
    } else {
      const g = new THREE.ConeGeometry(es * 0.62, es * 1.25, 20, 6);
      g.translate(0, es * 0.5, 0);
      g.scale(1, 1, 0.42);
      outer = new THREE.Mesh(g, earMat);
      const ig = new THREE.ConeGeometry(es * 0.4, es * 0.92, 16, 1);
      ig.translate(0, es * 0.42, 0);
      ig.scale(1, 1, 0.3);
      const inner = new THREE.Mesh(ig, innerMat);
      inner.position.z = es * 0.16;
      outer.add(inner);
      outer.rotation.set(-0.12, sgn * 0.35, sgn * -0.32);
    }
    const g = outer.geometry;
    const cols = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) cols.set([earBase.r, earBase.g, earBase.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    outer.castShadow = true;
    outer.receiveShadow = true;
    holder.add(outer);
    rig.bones[`ear${s}`].add(holder);
    fur(outer, { ...furOpts, length: sp.fur * 0.3, layers: Math.round(10 * detail), color: 0xffffff });
    outer.material.color.set(0x8c8c8c);
    ears[s] = holder;
  }

  // ---- eyes, nose, whiskers ----
  const iris = new THREE.Color(eyes ?? (species === "dog" ? 0x5a3418 : pattern === "points" ? 0x4f9ad6 : 0x9fb53a));
  const eyeMap = new THREE.CanvasTexture(drawEye(iris, sp.pupil));
  eyeMap.colorSpace = THREE.SRGBColorSpace;
  const eyeMat = new THREE.MeshPhysicalMaterial({ map: eyeMap, roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.05, envMapIntensity: 0.5 });
  const lidMat = new THREE.MeshStandardMaterial({ color: col.base.clone().multiplyScalar(0.7), roughness: 0.9 });
  const eyeBalls = [];
  const lids = [];
  for (const sgn of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 28, 20), eyeMat);
    rig.attach("head", eye, eyeAt(sgn));
    eye.userData.rest = sgn * 0.14;
    eyeBalls.push(eye);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 1.06, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat);
    rig.attach("head", lid, eyeAt(sgn));
    lids.push(lid);
  }
  const noseAt = [0, headC[1] - 0.019 * kh, headC[2] + 0.036 * kh + sn + 0.019 * kh];
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: species === "cat" ? 0xc9767a : 0x17120f, roughness: 0.35 }));
  nose.scale.set(0.0085 * kh * (1 + 0.25 * (sp.snout - 1)), 0.0062 * kh * (1 + 0.25 * (sp.snout - 1)), 0.006 * kh);
  rig.attach("head", nose, noseAt);
  const whiskerMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5 });
  for (const sgn of [1, -1]) {
    for (let i = 0; i < 3 && (sp.whiskers ?? 1) > 0; i++) {
      const len = (0.07 - i * 0.006) * kh * (sp.whiskers ?? 1);
      const g = new THREE.CylinderGeometry(0.00038, 0.00012, len, 5);
      g.translate(0, len / 2, 0);
      const w = new THREE.Mesh(g, whiskerMat);
      w.rotation.set(0.25 - i * 0.2, 0, -sgn * (Math.PI / 2 - 0.12 + i * 0.1));
      w.rotation.order = "YZX";
      w.rotation.y = sgn * -0.25;
      rig.attach("head", w, [sgn * 0.02 * kh, noseAt[1] - 0.008 * kh - i * 0.0015, noseAt[2] - 0.012 * kh]);
    }
  }

  // ---- pose ----
  const B = rig.bones;
  const rest = {};
  for (const s of ["L", "R"]) {
    rest[`F${s}`] = { origin: `shF${s}`, target: J[`pwF${s}`].at, sh: B[`shF${s}`].position.clone() };
    rest[`H${s}`] = { origin: `hpH${s}`, target: J[`pwH${s}`].at, sh: B[`hpH${s}`].position.clone() };
  }
  const hipsRest = B.hips.position.clone();
  const lenF = B.elFL.position.length() + B.pwFL.position.length();
  const lenH = B.knHL.position.length() + B.hkHL.position.length();
  const dropF = J.shFL.at[1] - J.pwFL.at[1];
  const dropH = J.hpHL.at[1] - J.hkHL.at[1];
  const offF = Math.abs(J.shFL.at[2] - J.pwFL.at[2]);
  const offH = Math.abs(J.hpHL.at[2] - J.hkHL.at[2]);
  const hockToPaw = B.pwHL.position.clone();
  const reachDrop = (len, half) => Math.sqrt(Math.max((len * 0.985) ** 2 - half * half, 1e-6));
  const eq = (x, y, z, order = "YXZ") => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));
  const gaitDefaults = { stride: 0.26, beta: 0.66, lift: 0.028, offsets: { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 }, bob: 0.004, sway: 0.006, slide: 0.3 };
  const tailRest = [];
  for (let i = 1; i <= tailN; i++) tailRest.push(B[`tail${i}`]);

  // Everything optional. Metres, radians, the animal's own space (root at its feet, +Z forward).
  //   pos, yaw            where it stands. For flight or a tumble, set `root.position` and `root.quaternion` yourself.
  //   phase, amp, gait    the walk cycle: phase in cycles, amp 0 standing to 1 walking.
  //   feet                { FL, FR, HL, HR }: a paw target [x, y, z] in body space, or { pos, pitch, w } to blend it in (w 0..1).
  //   crouch              lowers the body, metres.
  //   arch, bend, roll    spine: arch the back up (+) or hollow it (-), bend toward a turn, roll.
  //   head                [yaw, pitch, tilt]
  //   tail                { lift, curl, sway }: sway is a phase in cycles.
  //   ears                [left, right], 0 pricked to 1 flat back.
  //   blink 0..1, gaze [yaw, pitch]
  //   float               0..1: legs let go of the ground and hang loose, for zero gravity, a fall or being carried.
  //   swim                phase in cycles of a slow paddle while floating.
  //   life                seconds: adds breathing, blinks, ear flicks and tail drift on its own.
  function pose({ pos = null, yaw = null, phase = 0, amp = 0, gait = gaitDefaults, feet = null, crouch = 0, arch = 0, bend = 0, roll = 0, head = [0, 0, 0], tail = {}, ears: earPose = [0, 0], blink = 0, gaze = [0, 0], float = 0, swim = 0, life = null } = {}) {
    if (pos) root.position.set(pos[0], pos[1], pos[2]);
    if (yaw !== null) root.rotation.set(0, yaw, 0);
    const G = { ...gaitDefaults, ...gait, offsets: { ...gaitDefaults.offsets, ...(gait.offsets ?? {}) } };
    const ph = phase * Math.PI * 2;
    let breathe = 0;
    let tailDrift = 0;
    let earFlick = [0, 0];
    if (life !== null) {
      breathe = Math.sin(life * 1.9);
      tailDrift = wave(life * 0.45, seed + 3) * 0.5;
      const beat = Math.floor(life / 2.7 + hash(seed) * 3);
      const at = (beat + 0.2 + hash(beat + seed * 9.1) * 0.6) * 2.7 - hash(seed) * 3 * 2.7;
      blink = Math.max(blink, Math.exp(-(((life - at) / 0.07) ** 2)));
      for (let k = 0; k < 2; k++) {
        const eb = Math.floor(life / 3.3 + k * 0.5);
        const ea = (eb + 0.3 + hash(eb * 3.7 + k + seed) * 0.5 - k * 0.5) * 3.3;
        earFlick[k] = Math.exp(-(((life - ea) / 0.09) ** 2)) * 0.5;
      }
    }

    // The stance has to stay within reach of the legs, so a long stride lowers the body.
    const half = (G.stride * G.beta * amp * (1 - G.slide)) / 2;
    const need = Math.max(dropF - reachDrop(lenF, half + offF), dropH - reachDrop(lenH, half + offH), 0);
    // The bob lifts the body again, so the reach is taken at the top of it.
    const down = (need + (need > 0 ? G.bob * amp + 0.002 : 0) + crouch) * (1 - float);
    B.hips.position.set(hipsRest.x + G.sway * amp * Math.sin(ph), hipsRest.y - down + G.bob * amp * Math.cos(ph * 2) + breathe * 0.0008, hipsRest.z);
    const sw = 0.05 * amp * Math.sin(ph);
    B.hips.quaternion.copy(eq(-arch * 0.35, -bend * 0.5 + sw, roll));
    B.spine.quaternion.copy(eq(arch * 0.35 + breathe * 0.004, bend * 0.5 - sw, 0));
    B.chest.quaternion.copy(eq(arch * 0.3, bend * 0.5 - sw, 0));
    B.neck.quaternion.copy(eq(-arch * 0.3 - head[1] * 0.4, head[0] * 0.4 - bend * 0.3 + sw, head[2] * 0.3));
    B.head.quaternion.copy(eq(-head[1] * 0.6, head[0] * 0.6, head[2] * 0.7));

    for (const [key, sgn, front] of [["FL", 1, true], ["FR", -1, true], ["HL", 1, false], ["HR", -1, false]]) {
      const s = key[1];
      const R = rest[key];
      const f = ((phase + G.offsets[key]) % 1 + 1) % 1;
      let fz;
      let fy;
      let pitch;
      if (f < G.beta) {
        const u = f / G.beta;
        fz = G.stride * G.beta * (0.5 - u);
        fy = 0;
        pitch = smoothstep(0.7, 1, u) * 0.35;
      } else {
        const u = (f - G.beta) / (1 - G.beta);
        fz = G.stride * G.beta * (-0.5 + smoothstep(0, 1, u));
        fy = Math.sin(Math.PI * u) ** 1.2 * G.lift;
        pitch = lerp(0.5, -0.15, smoothstep(0.1, 0.9, u));
      }
      // The shoulder blade and hip travel a little with the foot, as on the animal.
      const slide = fz * amp * G.slide * (1 - float);
      B[R.origin].position.set(R.sh.x, R.sh.y, R.sh.z + slide);
      let target = [R.target[0], R.target[1] + fy * amp, R.target[2] + fz * amp];
      let footPitch = pitch * amp;
      if (float > 0) {
        // Let go: front legs reach ahead and a little wide, hind legs trail, each paddling out of step.
        const a = (swim + (front ? 0 : 0.5) + (sgn > 0 ? 0 : 0.37)) * Math.PI * 2;
        const hang = front
          ? [R.target[0] * 1.5, R.target[1] + 0.035 * kl + 0.02 * Math.sin(a), R.target[2] + 0.07 * kb + 0.03 * Math.cos(a)]
          : [R.target[0] * 1.5, R.target[1] + 0.03 * kl + 0.018 * Math.sin(a), R.target[2] - 0.075 * kb + 0.03 * Math.cos(a)];
        const hipDrop = [hang[0], hang[1] - down * 0, hang[2]];
        target = target.map((v, k) => lerp(v, hipDrop[k], float));
        footPitch = lerp(footPitch, front ? 0.5 + 0.25 * Math.sin(a) : 0.7 + 0.25 * Math.sin(a), float);
      }
      const o = feet?.[key];
      if (o) {
        const to = o.pos ?? o;
        const w = o.w ?? 1;
        target = target.map((v, k) => lerp(v, to[k], w));
        footPitch = lerp(footPitch, o.pitch ?? 0, w);
      }
      if (front) {
        const { quat } = rig.ik(`shF${s}`, `elF${s}`, `pwF${s}`, target, [0, 0.2, -1]);
        B[`pwF${s}`].quaternion.copy(quat).invert().multiply(eq(footPitch, 0, 0));
      } else {
        // The paw is what touches the ground: the hock sits above it and rises as the heel lifts.
        const qFoot = eq(footPitch, 0, 0);
        const up = hockToPaw.clone().applyQuaternion(qFoot);
        const { quat } = rig.ik(`hpH${s}`, `knH${s}`, `hkH${s}`, [target[0] - up.x, target[1] - up.y, target[2] - up.z], [0, 0.2, 1]);
        B[`hkH${s}`].quaternion.copy(quat).invert().multiply(qFoot);
        B[`pwH${s}`].quaternion.copy(eq(-footPitch * 0.8, 0, 0));
      }
    }

    const lift = tail.lift ?? 0;
    const curl = tail.curl ?? 0;
    const swayPh = (tail.sway ?? 0) * Math.PI * 2;
    const swayAmp = tail.swayAmp ?? (tail.sway === undefined ? 0 : 0.22);
    tailRest.forEach((bone, i) => {
      const u = i / (tailN - 1);
      bone.quaternion.copy(eq((i === 0 ? -lift : 0) - curl * (0.15 + 0.5 * u) + 0.03 * amp * Math.cos(ph * 2 - i), (swayAmp * Math.sin(swayPh - i * 0.75) + tailDrift * 0.16) * (0.4 + u) - bend * 0.3, 0));
    });
    for (const [k, s, sgn] of [[0, "L", 1], [1, "R", -1]]) {
      const back = clamp01((earPose[k] ?? 0) + earFlick[k]);
      ears[s].rotation.set(-back * 0.9, sgn * back * 0.5, sgn * -back * 0.35);
    }
    eyeBalls.forEach((eye) => eye.rotation.set(-gaze[1], eye.userData.rest + gaze[0], 0, "YXZ"));
    lids.forEach((lid) => {
      lid.visible = blink > 0.04;
      lid.rotation.set(lerp(-1.25, 0.35, clamp01(blink)), 0, 0);
    });
  }
  pose();

  // Head angles that face a point in world space. Place the animal first, then pass the result as `head`.
  const headRest = new THREE.Vector3(...J.head.at).multiplyScalar(sp.size);
  const toPoint = new THREE.Vector3();
  function aim(point, limit = 1.1) {
    root.updateWorldMatrix(true, false);
    root.worldToLocal(toPoint.set(point[0], point[1], point[2])).sub(headRest);
    const yaw = Math.atan2(toPoint.x, toPoint.z);
    const pitch = Math.atan2(toPoint.y, Math.hypot(toPoint.x, toPoint.z));
    return [Math.max(-limit, Math.min(limit, yaw)), Math.max(-limit * 0.7, Math.min(limit * 0.7, pitch)), 0];
  }

  return { root, body, rig, bones: B, pose, aim, skin, species, size: sp.size, height: backY * sp.size, headBone: B.head };
}

function drawEye(iris, pupil) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  // Cats, dogs and foxes show almost no white: the iris fills the eye and the rest is a dark rim.
  g.fillStyle = "#1c1511";
  g.fillRect(0, 0, 512, 256);
  const cx = 128;
  const cy = 128;
  const hex = (col, k = 1) => `rgb(${Math.round(Math.min(1, col.r * k) * 255)},${Math.round(Math.min(1, col.g * k) * 255)},${Math.round(Math.min(1, col.b * k) * 255)})`;
  const srgb = iris.clone().convertLinearToSRGB();
  const grad = g.createRadialGradient(cx, cy, 8, cx, cy, 104);
  grad.addColorStop(0, hex(srgb, 1.35));
  grad.addColorStop(0.7, hex(srgb, 1));
  grad.addColorStop(1, hex(srgb, 0.35));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, 104, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#050505";
  g.beginPath();
  if (pupil === "slit") g.ellipse(cx, cy, 24, 70, 0, 0, Math.PI * 2);
  else g.arc(cx, cy, 50, 0, Math.PI * 2);
  g.fill();
  return c;
}

// ---------- gait from speed ----------
// Walk up to about 0.9 m/s for a cat-sized animal, then a trot. No gallop: keep runs short or cut away.
export function quadGaitForSpeed(v, size = 1) {
  const u = v / Math.sqrt(size);
  const trot = smoothstep(0.75, 1.25, u);
  return {
    stride: Math.min(0.2 + 0.16 * u, 0.4),
    beta: lerp(0.66, 0.5, trot),
    lift: lerp(0.026, 0.045, trot),
    bob: lerp(0.004, 0.009, trot),
    sway: lerp(0.006, 0.002, trot),
    offsets: { HL: 0, FL: lerp(0.25, 0.5, trot), HR: 0.5, FR: lerp(0.75, 1, trot) },
  };
}

// Makes an animal travel a ground path. Speed keys [[t, m/s], ...] drive the gait. Same shape as `walker`.
export function prowler(creature, path, speedKeys, { startAt = 0, phaseOffset = 0, yawOffset = 0 } = {}) {
  const profile = speedProfile(speedKeys);
  const k = creature.size;
  const rate = 120;
  const from = profile.start;
  const n = Math.ceil((profile.end - from) * rate) + 2;
  const table = new Float32Array(n);
  let ph = phaseOffset;
  for (let i = 0; i < n; i++) {
    table[i] = ph;
    const v = profile.v(from + i / rate);
    ph += v / (quadGaitForSpeed(v, k).stride * k) / rate;
  }
  const phaseAt = (t) => {
    const f = Math.max(0, (t - from) * rate);
    if (f >= n - 1) return table[n - 1] + ((t - profile.end) * profile.v(profile.end)) / (quadGaitForSpeed(profile.v(profile.end), k).stride * k);
    const i = Math.floor(f);
    return lerp(table[i], table[i + 1], f - i);
  };
  return {
    at(t) {
      const v = profile.v(t);
      const a = path.at(startAt + Math.max(0, profile.s(t)));
      return { pos: a.pos, yaw: a.yaw + yawOffset, speed: v, phase: phaseAt(t), amp: smoothstep(0.02, 0.3 * Math.sqrt(k), v), gait: quadGaitForSpeed(v, k), curvature: a.curvature };
    },
    update(t, extra = {}) {
      const w = this.at(t);
      creature.pose({ pos: w.pos, yaw: w.yaw, phase: w.phase, amp: w.amp, gait: w.gait, bend: w.curvature * 0.12 * k, life: t, ...extra });
      return w;
    },
    profile,
    path,
    creature,
  };
}
