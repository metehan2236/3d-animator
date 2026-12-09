// sculpt.js: any soft subject, built the way clay is.
//
// Animals, creatures, mascots, plush toys, fruit, clouds, rocks: list the body as balls and limbs
// in metres and `sculpt` joins them into one smooth skin. Name a bone on each part and the skin
// follows a skeleton made with `createRig`. `fur` grows a coat on any mesh.
//
// Hard-edged things (vehicles, furniture, buildings, props) are still boxes, lathes and lofts.
import * as THREE from "three";
import { boxUV } from "./materials.js";

const BIG = 1e6;
const smin = (a, b, k) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

// ---------- parts ----------
// ball: { at, r | [rx, ry, rz], rot?: [x, y, z] }      an ellipsoid
// limb: { from, to, r | [r0, r1] }                      a capsule that can taper
// Common: bone (name in the rig), blend (how far it melts into its neighbours, metres),
//         cut (carve it out of what came before instead), tag (yours, handed back to colorAt/furAt),
//         reach (how far this part's bone still pulls on nearby skin, metres).
function compile(part, defaults) {
  const blend = part.blend ?? defaults.blend;
  const out = { part, blend, cut: !!part.cut, bone: part.bone ?? null };
  if (part.from) {
    const a = part.from;
    const b = part.to;
    let [r1, r2] = Array.isArray(part.r) ? part.r : [part.r, part.r];
    const bx = b[0] - a[0];
    const by = b[1] - a[1];
    const bz = b[2] - a[2];
    const l2 = bx * bx + by * by + bz * bz;
    const rr = r1 - r2;
    const a2 = l2 - rr * rr;
    out.rmin = Math.min(r1, r2);
    out.min = [Math.min(a[0] - r1, b[0] - r2), Math.min(a[1] - r1, b[1] - r2), Math.min(a[2] - r1, b[2] - r2)];
    out.max = [Math.max(a[0] + r1, b[0] + r2), Math.max(a[1] + r1, b[1] + r2), Math.max(a[2] + r1, b[2] + r2)];
    if (a2 <= 1e-10) {
      // One end swallows the other: it is just the bigger ball.
      const c = r1 >= r2 ? a : b;
      const r = Math.max(r1, r2);
      out.sdf = (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
      return out;
    }
    const il2 = 1 / l2;
    out.sdf = (x, y, z) => {
      const px = x - a[0];
      const py = y - a[1];
      const pz = z - a[2];
      const yy = px * bx + py * by + pz * bz;
      const zz = yy - l2;
      const qx = px * l2 - bx * yy;
      const qy = py * l2 - by * yy;
      const qz = pz * l2 - bz * yy;
      const x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2;
      const z2 = zz * zz * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
      if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
    };
    return out;
  }
  const c = part.at;
  const r = Array.isArray(part.r) ? part.r : [part.r, part.r, part.r];
  const rmax = Math.max(...r);
  out.rmin = Math.min(...r);
  out.min = [c[0] - rmax, c[1] - rmax, c[2] - rmax];
  out.max = [c[0] + rmax, c[1] + rmax, c[2] + rmax];
  if (r[0] === r[1] && r[1] === r[2]) {
    out.sdf = (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r[0];
    return out;
  }
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(part.rot ?? [0, 0, 0]))).transpose().elements;
  const ix = 1 / r[0];
  const iy = 1 / r[1];
  const iz = 1 / r[2];
  out.sdf = (x, y, z) => {
    const dx = x - c[0];
    const dy = y - c[1];
    const dz = z - c[2];
    const lx = (m[0] * dx + m[4] * dy + m[8] * dz) * ix;
    const ly = (m[1] * dx + m[5] * dy + m[9] * dz) * iy;
    const lz = (m[2] * dx + m[6] * dy + m[10] * dz) * iz;
    const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz);
    const k1 = Math.sqrt(lx * lx * ix * ix + ly * ly * iy * iy + lz * lz * iz * iz);
    return k1 < 1e-9 ? -out.rmin : (k0 * (k0 - 1)) / k1;
  };
  return out;
}

// A run of limbs through points, for tails, necks, tentacles, horns. `r` is one radius per point.
export function chain(points, r, extra = {}) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const bone = Array.isArray(extra.bone) ? extra.bone[i] : extra.bone;
    out.push({ ...extra, bone, from: points[i], to: points[i + 1], r: [Array.isArray(r) ? r[i] : r, Array.isArray(r) ? r[i + 1] : r] });
  }
  return out;
}

// ---------- skeleton ----------
// joints: { name: { at: [x, y, z], parent?: "name" } } in the rest pose, metres, +Z forward, +Y up.
// Every bone rests unrotated, so a rest-pose position is also a position in its bone's own space.
export function createRig(joints) {
  const names = Object.keys(joints);
  const index = Object.fromEntries(names.map((n, i) => [n, i]));
  const list = names.map((n) => {
    const b = new THREE.Bone();
    b.name = n;
    return b;
  });
  const root = new THREE.Group();
  names.forEach((n, i) => {
    const j = joints[n];
    if (j.parent) {
      if (!(j.parent in index)) throw new Error(`createRig: "${n}" names a parent "${j.parent}" that is not a joint`);
      const p = joints[j.parent].at;
      list[i].position.set(j.at[0] - p[0], j.at[1] - p[1], j.at[2] - p[2]);
      list[index[j.parent]].add(list[i]);
    } else {
      list[i].position.set(...j.at);
      root.add(list[i]);
    }
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  const bones = Object.fromEntries(names.map((n, i) => [n, list[i]]));
  const parentOf = (b) => (b.parent && b.parent.isBone ? b.parent : null);

  // Where a bone is right now, in the rig's own space, from the rotations set so far.
  const quatOf = (bone, out = new THREE.Quaternion()) => {
    const p = parentOf(bone);
    if (!p) return out.copy(bone.quaternion);
    return quatOf(p, out).multiply(bone.quaternion);
  };
  const posOf = (bone, out = new THREE.Vector3()) => {
    const p = parentOf(bone);
    if (!p) return out.copy(bone.position);
    const q = quatOf(p);
    const base = posOf(p);
    return out.copy(bone.position).applyQuaternion(q).add(base);
  };

  const basis = (dir, pole, out) => {
    const y = dir;
    const z = _z.copy(pole).addScaledVector(y, -pole.dot(y));
    if (z.lengthSq() < 1e-10) z.set(Math.abs(y.y) < 0.9 ? 0 : 1, Math.abs(y.y) < 0.9 ? 1 : 0, 0).addScaledVector(y, -(Math.abs(y.y) < 0.9 ? y.y : y.x));
    z.normalize();
    _x.crossVectors(y, z);
    return out.setFromRotationMatrix(_m.makeBasis(_x, y, z));
  };
  const _x = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const _m = new THREE.Matrix4();

  // Two-bone reach: turns `upper` and `lower` so that `end` lands on `target` (rig space), with
  // the middle joint pushed toward `pole`. Returns where the end landed and the lower bone's
  // rotation in rig space, for levelling a foot or hand on the end bone.
  function ik(upperName, lowerName, endName, target, pole) {
    const upper = bones[upperName];
    const lower = bones[lowerName];
    const end = bones[endName];
    const parent = parentOf(upper);
    const parentQ = parent ? quatOf(parent) : new THREE.Quaternion();
    const origin = parent ? posOf(parent).add(upper.position.clone().applyQuaternion(parentQ)) : upper.position.clone();
    const l1 = lower.position.length();
    const l2 = end.position.length();
    const D = new THREE.Vector3(...target).sub(origin);
    const d = Math.min(Math.max(D.length(), Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.999);
    D.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    const P = new THREE.Vector3(...pole);
    const perp = P.clone().addScaledVector(D, -P.dot(D));
    if (perp.lengthSq() < 1e-10) perp.set(0, 0, 1).addScaledVector(D, -D.z);
    perp.normalize();
    const knee = origin.clone().addScaledVector(D, a).addScaledVector(perp, h);
    const tip = origin.clone().addScaledVector(D, d);
    // The rest pose bends in its own plane; carry that plane onto the solved one.
    const u0 = lower.position.clone().normalize();
    const l0 = end.position.clone().normalize();
    const span0 = lower.position.clone().add(end.position).normalize();
    const perp0 = lower.position.clone().addScaledVector(span0, -lower.position.dot(span0));
    if (perp0.lengthSq() < 1e-10) perp0.copy(perp);
    perp0.normalize();
    const qU = basis(knee.clone().sub(origin).normalize(), perp, new THREE.Quaternion()).multiply(basis(u0, perp0, new THREE.Quaternion()).invert());
    const qL = basis(tip.clone().sub(knee).normalize(), perp, new THREE.Quaternion()).multiply(basis(l0, perp0, new THREE.Quaternion()).invert());
    upper.quaternion.copy(parentQ).invert().multiply(qU);
    lower.quaternion.copy(qU).invert().multiply(qL);
    return { end: tip, quat: qL, knee };
  }

  // Fix a rigid mesh (eye, claw, collar, hat) to a bone at a rest-pose position.
  function attach(boneName, object, at = joints[boneName].at) {
    const j = joints[boneName].at;
    object.position.set(at[0] - j[0], at[1] - j[1], at[2] - j[2]);
    bones[boneName].add(object);
    return object;
  }

  return { root, bones, list, index, skeleton, joints, quatOf, posOf, ik, attach };
}

// ---------- the skin ----------
// Returns a Mesh, or a SkinnedMesh bound to `rig` (already added to rig.root).
//   voxel    detail size in metres. About 1/60 of the subject's length is plenty; halve it for a hero close-up.
//   blend    default melt between parts, metres.
//   colorAt  (p, info) => hex | THREE.Color. `info.part` is the nearest part, `info.normal` the surface normal.
//   furAt    (p, info) => 0..1 fur length there, read by `fur`.
//   material anything; one of the `M.*` cloths or skins is mapped at its true scale.
export function sculpt(parts, { voxel = 0.006, blend = 0.02, rig = null, material = null, colorAt = null, furAt = null, reach = null } = {}) {
  const compiled = parts.map((p) => compile(p, { blend }));
  const solids = compiled.filter((c) => !c.cut);
  if (!solids.length) throw new Error("sculpt: no solid parts");
  const lo = [BIG, BIG, BIG];
  const hi = [-BIG, -BIG, -BIG];
  for (const c of solids) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], c.min[k] - c.blend);
    hi[k] = Math.max(hi[k], c.max[k] + c.blend);
  }
  const pad = voxel * 3;
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k] + pad * 2) / voxel) + 1);
  const org = lo.map((v) => v - pad);
  const total = n[0] * n[1] * n[2];
  if (total > 24e6) throw new Error(`sculpt: ${n.join("x")} cells is too fine for this size. Raise voxel (now ${voxel}).`);
  const field = new Float32Array(total).fill(BIG);
  const sx = 1;
  const sy = n[0];
  const sz = n[0] * n[1];
  for (const c of compiled) {
    const m = c.blend + voxel * 2;
    c.lo = c.min.map((v) => v - m);
    c.hi = c.max.map((v) => v + m);
    const i0 = c.lo.map((v, k) => Math.max(0, Math.floor((v - org[k]) / voxel)));
    const i1 = c.hi.map((v, k) => Math.min(n[k] - 1, Math.ceil((v - org[k]) / voxel)));
    for (let z = i0[2]; z <= i1[2]; z++) {
      for (let y = i0[1]; y <= i1[1]; y++) {
        let i = z * sz + y * sy + i0[0];
        for (let x = i0[0]; x <= i1[0]; x++, i++) {
          const d = c.sdf(org[0] + x * voxel, org[1] + y * voxel, org[2] + z * voxel);
          field[i] = c.cut ? -smin(-field[i], d, c.blend) : smin(field[i], d, c.blend);
        }
      }
    }
  }
  const valueAt = (x, y, z) => {
    let f = BIG;
    for (const c of compiled) {
      if (x < c.lo[0] || x > c.hi[0] || y < c.lo[1] || y > c.hi[1] || z < c.lo[2] || z > c.hi[2]) continue;
      const d = c.sdf(x, y, z);
      f = c.cut ? -smin(-f, d, c.blend) : smin(f, d, c.blend);
    }
    return f;
  };

  // Surface nets: one vertex per cell the surface crosses, then pulled onto the true surface.
  const cellVert = new Int32Array(total).fill(-1);
  const pos = [];
  const corner = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v8 = new Float32Array(8);
  for (let z = 0; z < n[2] - 1; z++) {
    for (let y = 0; y < n[1] - 1; y++) {
      for (let x = 0; x < n[0] - 1; x++) {
        const i = z * sz + y * sy + x;
        let mask = 0;
        for (let k = 0; k < 8; k++) {
          v8[k] = field[i + corner[k]];
          if (v8[k] < 0) mask |= 1 << k;
        }
        if (mask === 0 || mask === 255) continue;
        let ax = 0;
        let ay = 0;
        let az = 0;
        let count = 0;
        for (const [a, b] of EDGES) {
          if ((v8[a] < 0) === (v8[b] < 0)) continue;
          const t = v8[a] / (v8[a] - v8[b]);
          ax += (a & 1) + ((b & 1) - (a & 1)) * t;
          ay += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          az += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          count++;
        }
        cellVert[i] = pos.length / 3;
        pos.push(org[0] + (x + ax / count) * voxel, org[1] + (y + ay / count) * voxel, org[2] + (z + az / count) * voxel);
      }
    }
  }
  const count = pos.length / 3;
  const nor = new Float32Array(count * 3);
  const e = voxel * 0.5;
  for (let v = 0; v < count; v++) {
    let x = pos[v * 3];
    let y = pos[v * 3 + 1];
    let z = pos[v * 3 + 2];
    let gx = 0;
    let gy = 1;
    let gz = 0;
    for (let step = 0; step < 3; step++) {
      gx = valueAt(x + e, y, z) - valueAt(x - e, y, z);
      gy = valueAt(x, y + e, z) - valueAt(x, y - e, z);
      gz = valueAt(x, y, z + e) - valueAt(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      if (step === 2) break;
      const f = Math.max(-voxel, Math.min(voxel, valueAt(x, y, z)));
      x -= gx * f;
      y -= gy * f;
      z -= gz * f;
    }
    pos[v * 3] = x;
    pos[v * 3 + 1] = y;
    pos[v * 3 + 2] = z;
    nor[v * 3] = gx;
    nor[v * 3 + 1] = gy;
    nor[v * 3 + 2] = gz;
  }
  const idx = [];
  const step3 = [sx, sy, sz];
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const tri = (a, b, c) => {
    A.set(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]);
    B.set(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]).sub(A);
    C.set(pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]).sub(A);
    B.cross(C);
    // Faces point the way the surface does.
    if (B.x * (nor[a * 3] + nor[b * 3] + nor[c * 3]) + B.y * (nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1]) + B.z * (nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2]) < 0) idx.push(a, c, b);
    else idx.push(a, b, c);
  };
  for (let z = 1; z < n[2] - 1; z++) {
    for (let y = 1; y < n[1] - 1; y++) {
      for (let x = 1; x < n[0] - 1; x++) {
        const i = z * sz + y * sy + x;
        for (let d = 0; d < 3; d++) {
          if ((field[i] < 0) === (field[i + step3[d]] < 0)) continue;
          const u = step3[(d + 1) % 3];
          const w = step3[(d + 2) % 3];
          const a = cellVert[i];
          const b = cellVert[i - u];
          const c = cellVert[i - u - w];
          const q = cellVert[i - w];
          if (a < 0 || b < 0 || c < 0 || q < 0) continue;
          tri(a, b, c);
          tri(a, c, q);
        }
      }
    }
  }

  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geometry.setIndex(idx);

  // Per vertex: which part it belongs to, its colour and fur, and which bones move it.
  const col = colorAt ? new Float32Array(count * 3) : null;
  const furLen = furAt ? new Float32Array(count) : null;
  const si = rig ? new Uint16Array(count * 4) : null;
  const sw = rig ? new Float32Array(count * 4) : null;
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const tint = new THREE.Color();
  const pull = new Map();
  for (let v = 0; v < count; v++) {
    P.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    N.set(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
    let nearest = solids[0];
    let best = BIG;
    pull.clear();
    for (const c of solids) {
      if (P.x < c.lo[0] || P.x > c.hi[0] || P.y < c.lo[1] || P.y > c.hi[1] || P.z < c.lo[2] || P.z > c.hi[2]) continue;
      const d = c.sdf(P.x, P.y, P.z);
      if (d < best) {
        best = d;
        nearest = c;
      }
      if (rig && c.bone) {
        const far = c.part.reach ?? reach ?? Math.max(c.rmin * 0.6, voxel * 1.5);
        const w = Math.max(0, 1 - Math.max(d, 0) / far) ** 2;
        if (w > (pull.get(c.bone) ?? 0)) pull.set(c.bone, w);
      }
    }
    const info = { part: nearest.part, normal: N };
    if (col) {
      const c = colorAt(P, info);
      if (c && c.isColor) tint.copy(c);
      else tint.set(c ?? 0xffffff);
      col[v * 3] = tint.r;
      col[v * 3 + 1] = tint.g;
      col[v * 3 + 2] = tint.b;
    }
    if (furLen) furLen[v] = furAt(P, info);
    if (rig) {
      if (!pull.size) pull.set(nearest.bone ?? rig.list[0].name, 1);
      const top = [...pull.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((acc, t) => acc + t[1], 0) || 1;
      top.forEach(([bone, w], k) => {
        if (!(bone in rig.index)) throw new Error(`sculpt: part names bone "${bone}", which is not in the rig`);
        si[v * 4 + k] = rig.index[bone];
        sw[v * 4 + k] = w / sum;
      });
    }
  }
  if (col) geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (furLen) geometry.setAttribute("fur", new THREE.BufferAttribute(furLen, 1));
  if (rig) {
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  }
  material = material ?? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, vertexColors: !!col });
  if (material.map || material.normalMap) geometry = boxUV(geometry, material.userData.tile ?? 0.1);

  const mesh = rig ? new THREE.SkinnedMesh(geometry, material) : new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (rig) {
    mesh.frustumCulled = false;
    rig.root.add(mesh);
    mesh.bind(rig.skeleton);
  }
  return mesh;
}

// ---------- fur ----------
// A coat of shells over any mesh with normals, skinned or not. Strands stay put on the body
// because they are seeded from the rest-pose position, not from UVs.
//   length   metres at full length. A `fur` vertex attribute (from sculpt's furAt) scales it.
//   layers   shells. 16 reads at a distance, 28 holds a close-up.
//   density  strands per metre. 380 is plush; 700 is fine and needs a close camera.
//   comb     bends the tips, in the body's rest space: [0, -0.5, 0] droops, [0, 0, -0.6] sweeps back.
export function fur(mesh, { length = 0.012, layers = 20, density = 380, thickness = 0.7, rootShade = 0.4, tip = null, tipMix = 0.3, comb = [0, 0, 0], color = 0xffffff, roughness = 0.92, seed = 1 } = {}) {
  const g = mesh.geometry;
  if (!g.attributes.fur) g.setAttribute("fur", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
  const shells = [];
  for (let i = 1; i <= layers; i++) {
    const h = i / layers;
    const mat = new THREE.MeshStandardMaterial({ color, roughness, vertexColors: !!g.attributes.color });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uShell = { value: h };
      shader.uniforms.uFurLen = { value: length };
      shader.uniforms.uFurComb = { value: new THREE.Vector3(...comb) };
      shader.uniforms.uFur = { value: new THREE.Vector4(density, thickness, rootShade, seed) };
      shader.uniforms.uFurTip = { value: new THREE.Color(tip ?? 0xffffff) };
      shader.uniforms.uFurTipMix = { value: tip === null ? 0 : tipMix };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float fur;\nuniform float uShell;\nuniform float uFurLen;\nuniform vec3 uFurComb;\nvarying vec3 vFurPos;\nvarying vec3 vFurNor;\nvarying float vFurLen;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vFurPos = position;\n  vFurNor = normal;\n  vFurLen = fur;\n  transformed += (normal + uFurComb * uShell) * (uFurLen * fur * uShell);");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
uniform float uShell;
uniform vec4 uFur;
uniform vec3 uFurTip;
uniform float uFurTipMix;
varying vec3 vFurPos;
varying vec3 vFurNor;
varying float vFurLen;
vec3 furHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
  {
    if (vFurLen < 0.03) discard;
    vec3 furN = normalize(vFurNor);
    float furKeep = 0.0;
    float furTone = 0.0;
    for (int o = 0; o < 2; o++) {
      vec3 fq = vFurPos * uFur.x + float(o) * vec3(17.37, 5.71, 9.13);
      vec3 rnd = furHash(floor(fq) + uFur.w);
      vec3 c = fract(fq) - 0.5 - (rnd - 0.5) * 0.4;
      // Measured across the strand only, so every strand is a column and a curved skin shows no rings.
      c -= furN * dot(c, furN);
      float tall = 0.5 + 0.5 * rnd.z;
      if (uShell < tall && length(c) < uFur.y * 0.5 * (1.0 - 0.8 * uShell / tall)) {
        furKeep = 1.0;
        furTone = rnd.x;
      }
    }
    if (furKeep < 0.5) discard;
    float furLift = pow(uShell, 0.7);
    diffuseColor.rgb *= mix(uFur.z, 1.0, furLift) * (0.86 + 0.28 * furTone);
    diffuseColor.rgb = mix(diffuseColor.rgb, uFurTip, uFurTipMix * furLift * furLift);
  }`);
    };
    mat.customProgramCacheKey = () => "fur-shell";
    const shell = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(g, mat) : new THREE.Mesh(g, mat);
    if (mesh.isSkinnedMesh) {
      shell.frustumCulled = false;
      mesh.add(shell);
      shell.bind(mesh.skeleton, mesh.bindMatrix);
    } else {
      mesh.add(shell);
    }
    shell.castShadow = false;
    shell.receiveShadow = true;
    shells.push(shell);
  }
  return shells;
}
