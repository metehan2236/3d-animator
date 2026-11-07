// motion.js: everything that moves is a pure function of time.
// The renderer asks for frames in any order and several times per frame, so nothing here
// accumulates state at render time. Anything that needs integrating is integrated once, up
// front, into a lookup table.
import * as THREE from "three";

const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Speed over time: keys [[t, metresPerSecond], ...], linear between keys.
// Gives distance s(t), speed v(t), acceleration a(t).
export function speedProfile(keys) {
  const dist = [0];
  for (let i = 1; i < keys.length; i++) {
    const [t0, v0] = keys[i - 1];
    const [t1, v1] = keys[i];
    dist.push(dist[i - 1] + ((v0 + v1) / 2) * (t1 - t0));
  }
  const find = (t) => {
    let i = 0;
    while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
    return i;
  };
  const v = (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[keys.length - 1][0]) return keys[keys.length - 1][1];
    const i = find(t);
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    return lerp(v0, v1, (t - t0) / (t1 - t0));
  };
  const s = (t) => {
    if (t <= keys[0][0]) return keys[0][1] * (t - keys[0][0]);
    const last = keys.length - 1;
    if (t >= keys[last][0]) return dist[last] + keys[last][1] * (t - keys[last][0]);
    const i = find(t);
    return dist[i] + ((keys[i][1] + v(t)) / 2) * (t - keys[i][0]);
  };
  const a = (t) => (v(t + 0.02) - v(t - 0.02)) / 0.04;
  return { s, v, a, start: keys[0][0], end: keys[keys.length - 1][0], length: dist[keys.length - 1] };
}

// A path on the ground, measured in metres. at(s) gives position, heading and curvature.
export function groundPath(points, { closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, "centripetal");
  curve.arcLengthDivisions = 600;
  const length = curve.getLength();
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const tan2 = new THREE.Vector3();
  const at = (s) => {
    const clamped = Math.min(length, Math.max(0, s));
    const u = clamped / length;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan);
    const over = s - clamped;
    const pos = [p.x + tan.x * over, p.y + tan.y * over, p.z + tan.z * over];
    curve.getTangentAt(Math.min(1, u + 0.5 / length), tan2);
    const yaw = Math.atan2(tan.x, tan.z);
    const yaw2 = Math.atan2(tan2.x, tan2.z);
    let dy = yaw2 - yaw;
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    return { pos, yaw, curvature: dy / 0.5 };
  };
  return { at, length };
}

// Forces a damped spring through a signal ahead of time, then answers instantly and in any
// order. Use it for body roll, nose dive, follow-through: anything with overshoot.
export function springTrack(input, { from = 0, to = 60, frequency = 2.2, damping = 0.45, rate = 240 } = {}) {
  const n = Math.ceil((to - from) * rate) + 2;
  const out = new Float32Array(n);
  const w = 2 * Math.PI * frequency;
  const dt = 1 / rate;
  let x = input(from);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const target = input(from + i * dt);
    v += (w * w * (target - x) - 2 * damping * w * v) * dt;
    x += v * dt;
    out[i] = x;
  }
  return (t) => {
    const f = Math.min(n - 1.001, Math.max(0, (t - from) * rate));
    const i = Math.floor(f);
    return lerp(out[i], out[i + 1], f - i);
  };
}

// Art-directed bounces: list the contacts [t, [x, y, z]] and gravity fills in each arc.
// Gives the position, and how hard the object is touching down (for squash and sound cues).
export function bounces(contacts, { gravity = 9.8 } = {}) {
  const at = (t) => {
    if (t <= contacts[0][0]) return contacts[0][1].slice();
    const last = contacts.length - 1;
    if (t >= contacts[last][0]) return contacts[last][1].slice();
    let i = 0;
    while (t >= contacts[i + 1][0]) i++;
    const [t0, p0] = contacts[i];
    const [t1, p1] = contacts[i + 1];
    const u = (t - t0) / (t1 - t0);
    const d = t1 - t0;
    return [lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u) + 0.5 * gravity * d * d * u * (1 - u), lerp(p0[2], p1[2], u)];
  };
  const impact = (t) => {
    let best = 0;
    for (const [tc] of contacts) best = Math.max(best, Math.exp(-(((t - tc) / 0.035) ** 2)));
    return best;
  };
  return { at, impact, times: contacts.map((c) => c[0]) };
}

// Distance along a path as the sum of a roll and a rest: a ball decelerating at `drag`.
export function coast({ at: t0, speed, drag = 1.2 }) {
  const stop = speed / drag;
  return (t) => {
    const d = Math.min(stop, Math.max(0, t - t0));
    return speed * d - 0.5 * drag * d * d;
  };
}
