// AI chip film: a real-scale macro board outside, a data city inside.
import * as THREE from "three";
import { createFilm, track, rng, noise1, rbox, canvasTexture, speckleMap, EASE, clamp01 } from "./film-rig.js";
import { addCaptions } from "./captions.js";
import { LINES } from "./captions.generated.js";

const SAMPLES = 24;

const film = createFilm({
  canvas: document.getElementById("film"),
  width: 1920,
  height: 1080,
  fps: 30,
  samples: SAMPLES,
  background: 0x010405,
  environment: 0.06,
  bloom: { strength: 0.28, radius: 0.7, threshold: 0.95, tint: [1.0, 0.62, 0.3] },
});
const { scene, camera } = film;
camera.near = 0.004;

const std = (color, roughness = 0.5, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const add = (parent, mesh, x, y, z, ry = 0) => {
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  parent.add(mesh);
  return mesh;
};
const shadow = (m) => { m.castShadow = m.receiveShadow = true; return m; };

const outside = new THREE.Group();
const inside = new THREE.Group();
scene.add(outside, inside);

// ---------- Outside: the board. Metres, so a 5 cm chip gets real macro depth of field ----------
const BOARD = 0.6;
const PX = 2048;
const toPx = (m) => (m / BOARD + 0.5) * PX;
const r0 = rng(8);
const PATHS = [];
for (let i = 0; i < 90; i++) {
  // Each trace leaves an edge of the chip and turns in right angles and 45s, like real routing.
  const side = i % 4;
  const along = -0.03 + r0() * 0.06;
  const start = side === 0 ? [along, -0.036] : side === 1 ? [0.036, along] : side === 2 ? [along, 0.036] : [-0.036, along];
  const dir = side === 0 ? [0, -1] : side === 1 ? [1, 0] : side === 2 ? [0, 1] : [-1, 0];
  const pts = [start];
  let [x, z] = start;
  const steps = 2 + Math.floor(r0() * 3);
  for (let s = 0; s < steps; s++) {
    const len = 0.03 + r0() * 0.09;
    const turn = s % 2 ? (r0() > 0.5 ? 1 : -1) : 0;
    const dx = turn ? dir[1] * turn : dir[0];
    const dz = turn ? dir[0] * turn : dir[1];
    x += dx * len;
    z += dz * len;
    pts.push([x, z]);
  }
  PATHS.push(pts);
}
const pcbMap = canvasTexture(PX, PX, (g, w, h) => {
  g.fillStyle = "#04211f";
  g.fillRect(0, 0, w, h);
  const noise = rng(2);
  for (let i = 0; i < 9000; i++) {
    const v = noise();
    g.fillStyle = `rgba(${v > 0.5 ? "30,90,80" : "0,10,12"},0.1)`;
    g.fillRect(noise() * w, noise() * h, 2 + noise() * 12, 1 + noise() * 3);
  }
  g.lineJoin = "round";
  for (const pts of PATHS) {
    g.strokeStyle = "#c79a43";
    g.lineWidth = 2 + noise() * 3;
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(toPx(x), toPx(z)) : g.moveTo(toPx(x), toPx(z))));
    g.stroke();
    const [ex, ez] = pts[pts.length - 1];
    g.fillStyle = "#e0b65a";
    g.beginPath();
    g.arc(toPx(ex), toPx(ez), 6, 0, 7);
    g.fill();
    g.fillStyle = "#05201d";
    g.beginPath();
    g.arc(toPx(ex), toPx(ez), 2.4, 0, 7);
    g.fill();
  }
  g.fillStyle = "#d8e4dc";
  g.font = "700 15px monospace";
  for (let i = 0; i < 130; i++) {
    const label = `${"CRULQ"[Math.floor(noise() * 5)]}${Math.floor(noise() * 900)}`;
    g.fillText(label, noise() * w, noise() * h);
  }
});
pcbMap.wrapS = pcbMap.wrapT = THREE.ClampToEdgeWrapping;
const pcbMat = new THREE.MeshPhysicalMaterial({ map: pcbMap, roughness: 0.42, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.28, roughnessMap: speckleMap(4, { base: 0.5, spread: 0.2 }) });
const board = add(outside, new THREE.Mesh(new THREE.PlaneGeometry(BOARD, BOARD), pcbMat), 0, 0, 0);
board.rotation.x = -Math.PI / 2;
board.receiveShadow = true;

// Package: substrate, ring of tiny capacitors, brushed metal lid with etched marking.
add(outside, shadow(rbox(0.074, 0.003, 0.074, 0.0012, std(0x0f3a33, 0.4))), 0, 0.0015, 0);
const lidLabel = canvasTexture(1024, 1024, (g, w, h) => {
  g.fillStyle = "#9aa1a6";
  g.fillRect(0, 0, w, h);
  const brush = rng(6);
  for (let i = 0; i < 2600; i++) {
    const v = 120 + brush() * 90;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.22)`;
    g.fillRect(brush() * w, brush() * h, 60 + brush() * 260, 1);
  }
  g.fillStyle = "#23272a";
  g.textAlign = "center";
  g.font = "800 112px sans-serif";
  g.fillText("NEURON-9", w / 2, h * 0.46);
  g.font = "600 44px monospace";
  g.fillText("AI ACCELERATOR  4NM", w / 2, h * 0.56);
  g.fillText("SN 2026-0417-XK", w / 2, h * 0.62);
  g.beginPath();
  g.moveTo(70, 70);
  g.lineTo(150, 70);
  g.lineTo(70, 150);
  g.fill();
});
lidLabel.wrapS = lidLabel.wrapT = THREE.ClampToEdgeWrapping;
const lidTop = std(0xffffff, 0.3, { map: lidLabel, metalness: 0.92 });
const lidSide = std(0x8d9398, 0.28, { metalness: 0.95 });
const lid = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.005, 0.054), [lidSide, lidSide, lidTop, lidSide, lidSide, lidSide]));
add(outside, lid, 0, 0.0055, 0);
const capMat = std(0xb88a4a, 0.4);
for (let i = 0; i < 80; i++) {
  const a = i % 20;
  const edge = Math.floor(i / 20);
  const u = -0.031 + (a / 19) * 0.062;
  const x = edge === 0 ? u : edge === 1 ? 0.033 : edge === 2 ? u : -0.033;
  const z = edge === 0 ? -0.033 : edge === 1 ? u : edge === 2 ? 0.033 : u;
  add(outside, shadow(new THREE.Mesh(new THREE.BoxGeometry(0.0014, 0.0008, 0.0009), capMat)), x, 0.0034, z, edge % 2 ? Math.PI / 2 : 0);
}

// Memory modules, power stages, electrolytic capacitors, screws: the skyline around the hero.
const moduleTex = canvasTexture(256, 128, (g, w, h) => {
  g.fillStyle = "#0b0c0e";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#c4c8cc";
  g.font = "700 26px monospace";
  g.fillText("HBM 24GB", 28, 56);
  g.font = "18px monospace";
  g.fillText("9TA47 D8XL", 28, 88);
});
const moduleSide = std(0x0b0c0e, 0.4);
const moduleTop = std(0xffffff, 0.34, { map: moduleTex });
for (const [x, z, ry] of [[-0.066, -0.03, 0], [-0.066, 0.03, 0], [0.066, -0.03, 0], [0.066, 0.03, 0], [-0.02, 0.066, Math.PI / 2], [0.02, 0.066, Math.PI / 2], [-0.02, -0.066, Math.PI / 2], [0.02, -0.066, Math.PI / 2]]) {
  add(outside, shadow(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.0032, 0.042), [moduleSide, moduleSide, moduleTop, moduleSide, moduleSide, moduleSide])), x, 0.0016, z, ry);
}
const inductor = std(0x5e6266, 0.35, { metalness: 0.7 });
for (let i = 0; i < 9; i++) {
  add(outside, shadow(rbox(0.016, 0.013, 0.016, 0.0016, inductor)), -0.075 + i * 0.019, 0.0065, -0.125);
  add(outside, shadow(rbox(0.008, 0.0016, 0.012, 0.0006, std(0x101214, 0.4))), -0.075 + i * 0.019, 0.0008, -0.105);
}
const canTop = std(0xb9bec2, 0.3, { metalness: 0.95 });
const canBody = std(0x1c1f26, 0.4);
for (let i = 0; i < 10; i++) {
  const x = 0.13 + (i % 2) * 0.024;
  const z = -0.09 + i * 0.022;
  add(outside, shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0088, 0.0088, 0.021, 28), canBody)), x, 0.0105, z);
  add(outside, new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0008, 28), canTop), x, 0.0213, z);
}
for (let i = 0; i < 14; i++) {
  add(outside, shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.01, 18), std(0x8b6b2e, 0.3, { metalness: 0.7 }))), -0.13 + (i % 2) * 0.012, 0.005, -0.1 + i * 0.016);
}
for (const [x, z] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) {
  add(outside, shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 6), std(0xd2b36a, 0.3, { metalness: 0.95 }))), x, 0.0015, z);
  const ring = add(outside, new THREE.Mesh(new THREE.RingGeometry(0.0048, 0.0072, 28), std(0xc9a958, 0.3, { metalness: 0.9 })), x, 0.0004, z);
  ring.rotation.x = -Math.PI / 2;
}
// A big heatsink far behind gives the wide shots a dark, finned horizon.
for (let i = 0; i < 26; i++) add(outside, shadow(new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.09, 0.08), std(0x4a4f54, 0.4, { metalness: 0.8 }))), -0.2 + i * 0.016, 0.045, -0.23);

// Light travelling along the copper. Position is a pure function of time.
const PULSES = 70;
const pulses = film.sparks({ count: PULSES, size: 0.0014 });
outside.add(pulses.points);
function pointOnPath(pts, u) {
  const n = pts.length - 1;
  const f = Math.min(u, 0.9999) * n;
  const i = Math.floor(f);
  const a = pts[i];
  const b = pts[i + 1];
  const k = f - i;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
function updatePulses(t) {
  for (let i = 0; i < PULSES; i++) {
    const pts = PATHS[i % PATHS.length];
    // Inward, so data visibly runs to the chip.
    const u = 1 - (((t * (0.32 + (i % 5) * 0.06) + i * 0.137) % 1) + 1) % 1;
    const [x, z] = pointOnPath(pts, u);
    pulses.set(i, x, 0.0009, z);
  }
  pulses.commit();
}

// Questions float over the chip, then are pulled into it.
function bubble(text, color) {
  const tex = canvasTexture(512, 170, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "rgba(240,245,250,0.96)";
    g.beginPath();
    g.roundRect(4, 4, w - 8, h - 36, 40);
    g.fill();
    g.beginPath();
    g.moveTo(60, h - 36);
    g.lineTo(42, h - 4);
    g.lineTo(106, h - 36);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(62, 66, 32, 0, 7);
    g.fill();
    g.fillStyle = "#101820";
    g.font = "700 40px sans-serif";
    g.fillText(text, 112, 80);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.01), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
}
// Kept close to the lid and inside the frame: at macro distance a little size goes a long way.
const QUESTIONS = [
  ["fix this bug", "#e0653a", [-0.024, 0.027, 0.006], 3.4],
  ["write my essay", "#3a7be0", [0.016, 0.03, -0.006], 3.75],
  ["is this normal?", "#8c52d8", [-0.038, 0.014, 0.018], 4.05],
  ["make it shorter", "#2aa56a", [0.026, 0.017, 0.012], 4.35],
  ["what's for dinner", "#d9a030", [-0.006, 0.019, 0.02], 4.6],
  ["explain gravity", "#d9403a", [0.004, 0.0115, 0.03], 4.85],
].map(([text, color, pos, at], i) => {
  const mesh = bubble(text, color);
  outside.add(mesh);
  return { mesh, pos, at, i };
});

// ---------- Inside: a city of logic. A larger working scale, entered behind a flash ----------
const CELL = 0.06;
const GRID = 72;
const SPAN_HALF = (GRID * CELL) / 2;
const blockGeo = new THREE.BoxGeometry(1, 1, 1);
// Printed circuitry on every wall: thin traces that glow faintly, so no block reads as a plain box.
const wallTrace = canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  const rt = rng(19);
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = rt() > 0.8 ? "#ffb04a" : "#5fe0ff";
    g.lineWidth = 2 + rt() * 3;
    const x = rt() * w;
    const y = rt() * h;
    const l = 30 + rt() * 170;
    g.beginPath();
    g.moveTo(x, y);
    if (rt() > 0.5) g.lineTo(x + l, y);
    else g.lineTo(x, y + l);
    g.stroke();
  }
});
const wallAlbedo = canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = "#c8ced4";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(20,28,34,0.55)";
  g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * w;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, h);
    g.moveTo(0, p);
    g.lineTo(w, p);
    g.stroke();
  }
});
const blocks = new THREE.InstancedMesh(blockGeo, std(0xffffff, 0.34, { metalness: 0.72, map: wallAlbedo, emissive: 0xffffff, emissiveMap: wallTrace, emissiveIntensity: 0.42 }), GRID * GRID);
blocks.castShadow = blocks.receiveShadow = true;
const bm = new THREE.Matrix4();
const bc = new THREE.Color();
const rb = rng(31);
const PALETTE = [0x39424a, 0x2a3138, 0x4d5862, 0x7a5f33, 0x1f262c, 0x5c6a75];
const isRoad = (ix, iz) => ix % 9 === 4 || iz % 9 === 4;
const blockHeight = (ix, iz) => {
  const district = noise1(ix * 0.09, 3) + noise1(iz * 0.09, 7);
  return 0.018 + (0.06 + district * 0.05) * rb() + (rb() > 0.965 ? 0.16 + rb() * 0.14 : 0);
};
for (let ix = 0; ix < GRID; ix++) {
  for (let iz = 0; iz < GRID; iz++) {
    const i = ix * GRID + iz;
    if (isRoad(ix, iz)) {
      bm.makeScale(0.0001, 0.0001, 0.0001);
      blocks.setMatrixAt(i, bm);
      bc.setHex(0x000000);
    } else {
      const h = Math.max(0.012, blockHeight(ix, iz));
      const w = CELL * (0.62 + rb() * 0.28);
      const d = CELL * (0.62 + rb() * 0.28);
      bm.makeScale(w, h, d);
      bm.setPosition((ix - GRID / 2) * CELL, h / 2, (iz - GRID / 2) * CELL);
      blocks.setMatrixAt(i, bm);
      bc.setHex(PALETTE[Math.floor(rb() * PALETTE.length)]);
    }
    blocks.setColorAt(i, bc);
  }
}
inside.add(blocks);

// Metal layers overhead: a chip has no sky. Copper bars cross at two heights and vias drop to the floor.
const copper = std(0xb8743c, 0.32, { metalness: 0.95 });
const steel = std(0x7f8a92, 0.34, { metalness: 0.92 });
const BARS = 92;
const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), copper, BARS);
const barM = new THREE.Matrix4();
const rbar = rng(44);
for (let i = 0; i < BARS; i++) {
  const lower = i % 2 === 0;
  const offset = -SPAN_HALF + ((i >> 1) / (BARS / 2)) * SPAN_HALF * 2 + rbar() * 0.03;
  const w = 0.014 + rbar() * 0.03;
  if (lower) {
    barM.makeScale(SPAN_HALF * 2, 0.018, w);
    barM.setPosition(0, 0.74, offset);
  } else {
    barM.makeScale(w, 0.018, SPAN_HALF * 2);
    barM.setPosition(offset, 0.8, 0);
  }
  bars.setMatrixAt(i, barM);
}
bars.castShadow = true;
inside.add(bars);
const vias = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 14), steel, 70);
const viaM = new THREE.Matrix4();
for (let i = 0; i < 70; i++) {
  // Never on the avenue the camera flies down.
  let x = -SPAN_HALF + rbar() * SPAN_HALF * 2;
  if (Math.abs(x + 0.3) < 0.16) x += 0.34;
  // None in the near third of the city, where the words and the camera need open air.
  const z = -SPAN_HALF + rbar() * (SPAN_HALF + 0.55);
  viaM.makeScale(0.012, 0.74, 0.012);
  viaM.setPosition(x, 0.37, z);
  vias.setMatrixAt(i, viaM);
}
vias.castShadow = true;
inside.add(vias);

// Wafer floor with a fine printed circuit pattern.
const floorTex = canvasTexture(1024, 1024, (g, w, h) => {
  g.fillStyle = "#040a0d";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(60,150,170,0.5)";
  for (let i = 0; i <= 72; i++) {
    const p = (i / 72) * w;
    g.lineWidth = i % 9 === 4 ? 3 : 0.6;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, h);
    g.moveTo(0, p);
    g.lineTo(w, p);
    g.stroke();
  }
});
floorTex.wrapS = floorTex.wrapT = THREE.ClampToEdgeWrapping;
const floor = add(inside, new THREE.Mesh(new THREE.PlaneGeometry(GRID * CELL, GRID * CELL), std(0xffffff, 0.3, { map: floorTex, metalness: 0.6 })), -CELL / 2, 0, -CELL / 2);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;

// Data packets race down the avenues.
const ROADS = [];
for (let n = 4; n < GRID; n += 9) {
  ROADS.push({ axis: "x", offset: (n - GRID / 2) * CELL });
  ROADS.push({ axis: "z", offset: (n - GRID / 2) * CELL });
}
const PACKETS = 520;
const packetMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const packets = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), packetMat, PACKETS);
packets.frustumCulled = false;
const packetM = new THREE.Matrix4();
const pc = new THREE.Color();
for (let i = 0; i < PACKETS; i++) {
  pc.setRGB(...(i % 5 === 0 ? [5, 2.6, 0.7] : [0.4, 3.4, 4.6]));
  packets.setColorAt(i, pc);
}
inside.add(packets);
const SPAN = GRID * CELL;
function updatePackets(t) {
  for (let i = 0; i < PACKETS; i++) {
    const road = ROADS[i % ROADS.length];
    const speed = 0.55 + (i % 7) * 0.13;
    const lane = ((i % 3) - 1) * 0.012;
    const dirSign = i % 2 ? 1 : -1;
    const u = (((t * speed * dirSign + i * 1.618) % SPAN) + SPAN) % SPAN - SPAN / 2;
    const len = 0.03 + (i % 4) * 0.012;
    if (road.axis === "x") {
      packetM.makeScale(len, 0.005, 0.006);
      packetM.setPosition(u, 0.009, road.offset + lane);
    } else {
      packetM.makeScale(0.006, 0.005, len);
      packetM.setPosition(road.offset + lane, 0.009, u);
    }
    packets.setMatrixAt(i, packetM);
  }
  packets.instanceMatrix.needsUpdate = true;
}

// Words that turn into numbers as they ride the avenue.
function tokenTex(text, gold) {
  const tex = canvasTexture(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = gold ? "rgba(46,28,6,0.88)" : "rgba(4,28,38,0.88)";
    g.strokeStyle = gold ? "#ffcf72" : "#72e6ff";
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(8, 8, w - 16, h - 16, 26);
    g.fill();
    g.stroke();
    g.fillStyle = gold ? "#ffe3a6" : "#c8f4ff";
    g.font = "800 84px monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 4);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
const TOKENS = [["why", "4172"], ["is", "318"], ["the", "262"], ["sky", "6766"], ["blue", "4171"]].map(([word, number], i) => {
  const material = new THREE.MeshBasicMaterial({ map: tokenTex(word, false), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const mesh = add(inside, new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.0234), material), 0, 0.05, 0);
  return { mesh, word: tokenTex(word, false), number: tokenTex(number, true), i };
});
const ROAD_X = (4 + 9 * 4 - GRID / 2) * CELL;

// Chrome words for the explanation beat.
function chromeLabel(text) {
  const tex = canvasTexture(1024, 256, (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch);
    g.font = `italic 900 ${text.length > 6 ? 138 : 160}px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    const metal = g.createLinearGradient(0, 40, 0, 216);
    metal.addColorStop(0, "#ffffff");
    metal.addColorStop(0.46, "#bfe8ff");
    metal.addColorStop(0.5, "#27455a");
    metal.addColorStop(0.72, "#d8f2ff");
    metal.addColorStop(1, "#7fb6d6");
    g.lineWidth = 16;
    g.strokeStyle = "rgba(4,16,24,0.95)";
    g.strokeText(text, cw / 2, ch / 2);
    g.fillStyle = metal;
    g.fillText(text, cw / 2, ch / 2);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return add(inside, new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.065), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })), 0, 0, 0);
}
const WORDS = [
  // In front of the skyline, so no building cuts across a word.
  ["TOKENS", [-0.19, 0.5, 1.0], 17.5],
  ["WEIGHTS", [0.2, 0.5, 1.0], 18.02],
  ["MATH", [-0.19, 0.37, 1.0], 18.5],
  ["ANSWER", [0.2, 0.37, 1.0], 18.95],
].map(([text, pos, at]) => ({ mesh: chromeLabel(text), pos, at }));

// Closing badge, focused sharply against the blurred board behind it.
const badgeTex = canvasTexture(1024, 640, (g, w) => {
  g.clearRect(0, 0, 1024, 640);
  const body = g.createLinearGradient(0, 40, 0, 500);
  body.addColorStop(0, "#071a22");
  body.addColorStop(0.5, "#0c2c38");
  body.addColorStop(1, "#04110f");
  g.shadowColor = "rgba(90,220,255,0.55)";
  g.shadowBlur = 34;
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(46, 40, w - 92, 462, 96);
  g.fill();
  g.shadowBlur = 0;
  g.beginPath();
  g.moveTo(190, 492);
  g.lineTo(110, 626);
  g.lineTo(340, 496);
  g.fill();
  g.font = "italic 900 176px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (let i = 16; i > 0; i--) {
    g.fillStyle = i > 10 ? "#2c0f04" : "#b44a0c";
    g.fillText("ANSWER", w / 2 + i, 272 + i);
  }
  const gold = g.createLinearGradient(0, 170, 0, 372);
  gold.addColorStop(0, "#fffdf2");
  gold.addColorStop(0.44, "#ffe29c");
  gold.addColorStop(0.5, "#c2701a");
  gold.addColorStop(0.68, "#ffeec2");
  gold.addColorStop(1, "#ffa84a");
  g.fillStyle = gold;
  g.fillText("ANSWER", w / 2, 272);
});
badgeTex.wrapS = badgeTex.wrapT = THREE.ClampToEdgeWrapping;
const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.03125), new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
outside.add(badge);
const BADGE_POS = [0.046, 0.038, 0.078];

// ---------- Light ----------
const WARM = 15;
const warm = new THREE.SpotLight(0xffb26a, WARM, 0, 0.42, 0.6, 2);
warm.position.set(-0.75, 0.28, 0.5);
warm.target.position.set(0.02, 0, 0);
warm.castShadow = true;
warm.shadow.mapSize.set(2048, 2048);
warm.shadow.camera.near = 0.2;
warm.shadow.camera.far = 2;
warm.shadow.bias = -0.0003;
warm.shadow.normalBias = 0.0006;
warm.shadow.radius = 4;
warm.map = canvasTexture(1024, 1024, (g, w, h) => {
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  g.filter = "blur(10px)";
  g.fillStyle = "#000";
  for (let i = 0; i < 6; i++) g.fillRect(0, i * (h / 6), w, h / 14);
});
outside.add(warm, warm.target);
const COOL = 1.5;
const cool = new THREE.DirectionalLight(0x5fc8ff, COOL);
cool.position.set(0.6, 0.25, -0.6);
outside.add(cool);
// The hero's own key: a tight pool on the chip that makes the brushed lid read at any angle.
const LID_KEY = 2.4;
const lidKey = new THREE.SpotLight(0xffe4c4, LID_KEY, 0, 0.09, 0.9, 2);
lidKey.position.set(-0.28, 0.42, 0.24);
lidKey.target.position.set(0, 0, 0);
outside.add(lidKey, lidKey.target);
const flatHemi = new THREE.HemisphereLight(0xffffff, 0x8a8a84, 0);
scene.add(flatHemi);
const cityKey = new THREE.DirectionalLight(0x8fdcff, 5.2);
cityKey.position.set(-1.4, 1.1, 1.0);
cityKey.castShadow = true;
cityKey.shadow.mapSize.set(2048, 2048);
Object.assign(cityKey.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 0.1, far: 6 });
cityKey.shadow.bias = -0.0004;
inside.add(cityKey);
const cityWarm = new THREE.PointLight(0xffa84f, 0.9, 0, 2);
cityWarm.position.set(0.5, 0.68, 0.55);
inside.add(cityWarm);
const FOG = new THREE.FogExp2(0x0c4656, 0.34);

// ---------- Camera: an unbroken move; two flashes hide the change of scale ----------
const dustIn = film.dust({ center: [0, 0.35, 0], size: [3, 0.5, 3], count: 140, pointSize: 0.0013, color: [0.5, 1.6, 2.2] });
film.setKeys([
  { t: 0, pos: [0.24, 0.013, 0.2], look: [0.03, 0.009, 0.03], lens: 24, fstop: 4, roll: -9, shake: 0.0002 },
  { t: 2.9, pos: [0.13, 0.018, 0.135], look: [0, 0.007, 0], lens: 28, fstop: 4, ease: "inOutSine", roll: -4, shake: 0.0002 },
  { t: 3.3, pos: [0.075, 0.042, 0.115], look: [0, 0.012, 0], lens: 32, fstop: 16, ease: "inOutCubic", roll: -2, shake: 0.0002 },
  { t: 5.95, pos: [0.055, 0.052, 0.098], look: [0, 0.012, 0], lens: 36, fstop: 16, ease: "linear", roll: 1, shake: 0.0002 },
  { t: 6.35, pos: [0, 0.2, 0.2], look: [0, 0.004, 0.012], lens: 34, fstop: 16, ease: "inOutQuint", shake: 0.0001 },
  { t: 8.75, pos: [0, 0.19, 0.19], look: [0, 0.004, 0.012], lens: 34, fstop: 16, ease: "linear", shake: 0.0001 },
  { t: 9.27, pos: [0.0, 0.012, 0.012], look: [0, 0.006, 0], lens: 30, fstop: 11, ease: "inExpo", shake: 0 },
  { t: 9.3, pos: [-1.5, 0.7, 1.7], look: [0, 0.08, 0], lens: 24, fstop: 5.6, ease: "linear", shake: 0, focus: 2.1 },
  { t: 11.15, pos: [-0.95, 0.3, 1.05], look: [0.05, 0.06, -0.1], lens: 26, fstop: 5.6, ease: "outCubic", shake: 0.002, focus: 1.3, roll: -3 },
  { t: 11.55, pos: [-0.3, 0.07, 1.55], look: [-0.3, 0.05, 0.6], lens: 22, fstop: 14, ease: "inOutCubic", shake: 0.0015, roll: -2 },
  { t: 14.65, pos: [-0.3, 0.075, -0.15], look: [-0.3, 0.06, -1.1], lens: 22, fstop: 14, ease: "linear", shake: 0.0015, roll: 2 },
  { t: 15.0, pos: [ROAD_X + 0.28, 0.13, 0.56], look: [ROAD_X, 0.05, 0.22], lens: 35, fstop: 4, ease: "inOutQuint", shake: 0.001, roll: 2 },
  { t: 17.15, pos: [ROAD_X + 0.24, 0.12, 0.38], look: [ROAD_X, 0.05, 0.02], lens: 37, fstop: 4, ease: "linear", shake: 0.001, roll: 1 },
  { t: 17.5, pos: [0.0, 0.55, 1.75], look: [0, 0.28, 0.2], lens: 30, fstop: 8, ease: "inOutCubic", shake: 0.001, focus: 1.3 },
  { t: 20.0, pos: [0.1, 0.5, 1.62], look: [0, 0.27, 0.2], lens: 31, fstop: 8, ease: "linear", shake: 0.001, focus: 1.2 },
  { t: 22.2, pos: [-0.5, 0.42, 1.35], look: [0, 0.1, 0.1], lens: 29, fstop: 8, ease: "inOutSine", shake: 0.001, focus: 1.35 },
  { t: 22.43, pos: [0, 1.2, 0.05], look: [0, 0, 0], lens: 28, fstop: 8, ease: "inExpo", shake: 0 },
  { t: 22.46, pos: [0, 0.018, 0.018], look: [0, 0.005, 0], lens: 30, fstop: 11, ease: "linear", shake: 0 },
  // Sharp on the chip while it is the subject, then a quick rack to the badge as it arrives.
  { t: 23.75, pos: [0.1, 0.07, 0.17], look: [0.02, 0.012, 0.02], lens: 32, fstop: 11, ease: "outCubic", focusOn: [0, 0.008, 0], shake: 0.0002 },
  { t: 23.9, pos: [0.098, 0.069, 0.168], look: [0.02, 0.012, 0.02], lens: 32, fstop: 7, ease: "linear", focusOn: [0, 0.008, 0], shake: 0.0002, focus: 0.18 },
  { t: 24.15, pos: [0.095, 0.068, 0.165], look: [0.02, 0.012, 0.02], lens: 32, fstop: 7, ease: "inOutCubic", shake: 0.0002, focus: 0.107 },
  { t: 26, pos: [0.085, 0.065, 0.155], look: [0.02, 0.012, 0.02], lens: 33, fstop: 7, ease: "linear", focusOn: [0.046, 0.038, 0.078], shake: 0.0002 },
]);

// ---------- Events ----------
const exposure = track([[0, 0.4], [0.5, 1.05, "outCubic"], [9.25, 1.05], [9.3, 1.7, "inExpo"], [9.9, 1.05, "outCubic"], [22.38, 1.05], [22.45, 1.6, "inExpo"], [23.0, 1.05, "outCubic"]]);
const fade = track([[0, 1], [0.25, 0, "outCubic"], [25.65, 0], [26, 1, "inCubic"]]);
const flash = track([[9.2, 0], [9.3, 0.42, "inExpo"], [9.55, 0, "outCubic"], [22.36, 0], [22.45, 0.4, "inExpo"], [22.75, 0, "outCubic"]]);
const wireX = track([[20.2, -1.3, "linear"], [21.7, 1.3, "linear"]]);
const pop = (t, at, d = 0.24) => EASE.outBack(clamp01((t - at) / d));
const isInside = (T) => T >= 9.3 && T < 22.45;
const darkBg = new THREE.Color(0x010405);
const cityBg = new THREE.Color(0x0c4656);
const flatBg = new THREE.Color(0x8d8c86);

film.onFrame((T) => {
  const inCity = isInside(T);
  const isFlat = T >= 6.3 && T < 8.85;
  outside.visible = !inCity;
  inside.visible = inCity;
  dustIn.visible = inCity;
  scene.background = isFlat ? flatBg : inCity ? cityBg : darkBg;
  scene.fog = inCity ? FOG : null;
  flatHemi.intensity = isFlat ? 1.7 : 0;
  warm.intensity = isFlat ? 0 : WARM;
  cool.intensity = isFlat ? 0 : COOL;
  lidKey.intensity = isFlat ? 0 : LID_KEY;
  pulses.points.visible = !isFlat;
  pcbMat.clearcoat = isFlat ? 0 : 0.8;
  scene.environmentIntensity = isFlat ? 0.2 : inCity ? 0.5 : 0.28;

  const look = film.look;
  look.exposure = isFlat ? 0.85 : exposure(T);
  look.fade = fade(T);
  look.flash = flash(T);
  look.saturation = isFlat ? 0.42 : 1.12;
  look.contrast = isFlat ? 0.9 : 1.2;
  look.blackPoint = isFlat ? 0 : 0.01;
  look.shadowTint = isFlat ? [1, 1, 1] : [0.78, 0.96, 1.08];
  look.midTint = isFlat ? [1, 1, 1] : [1.04, 0.99, 0.92];
  look.highlightTint = isFlat ? [1, 1, 1] : [0.9, 0.98, 1.16];
  look.bloom = isFlat ? 0 : 0.3;
  look.vignette = isFlat ? 0.1 : 0.55;
  look.grain = isFlat ? 0.006 : 0.03;
  look.aberration = isFlat ? 0 : 0.0022;

  const glitch = T >= 20.2 && T < 21.7;
  film.wire.active = glitch;
  film.wire.x = glitch ? wireX(T) : 0;
  film.wire.band = 0.5;
  for (const token of TOKENS) token.mesh.material.map = T > 15.75 + token.i * 0.18 ? token.number : token.word;
});

film.onUpdate((t) => {
  if (!isInside(t)) updatePulses(t);
  else updatePackets(t);

  for (const q of QUESTIONS) {
    const shown = t >= q.at && t < 6.25;
    q.mesh.visible = shown;
    if (!shown) continue;
    const gather = EASE.inCubic(clamp01((t - (5.55 + q.i * 0.04)) / 0.55));
    const s = Math.max(pop(t, q.at) * (1 - gather), 0.001);
    q.mesh.scale.setScalar(s);
    q.mesh.position.set(
      q.pos[0] * (1 - gather) + noise1(t * 0.9, q.i + 1) * 0.0012,
      q.pos[1] * (1 - gather) + 0.008 * gather + noise1(t * 0.7, q.i + 5) * 0.001,
      q.pos[2] * (1 - gather),
    );
    q.mesh.rotation.y = 0.5;
  }
  for (const token of TOKENS) {
    const shown = t >= 14.9 && t < 17.45;
    token.mesh.visible = shown;
    if (!shown) continue;
    token.mesh.position.set(ROAD_X, 0.092 + noise1(t * 0.8, token.i) * 0.004, 0.27 - token.i * 0.1 - (t - 15) * 0.06);
    token.mesh.rotation.y = 0.6;
  }
  for (const word of WORDS) {
    const shown = t >= word.at && t < 20.05;
    word.mesh.visible = shown;
    if (!shown) continue;
    word.mesh.scale.setScalar(Math.max(pop(t, word.at) * (1 - clamp01((t - 19.92) / 0.13)), 0.001));
    word.mesh.position.set(word.pos[0], word.pos[1] + noise1(t * 0.8, word.at) * 0.008, word.pos[2]);
  }
  badge.visible = t >= 23.9;
  if (badge.visible) {
    badge.scale.setScalar(Math.max(pop(t, 23.9, 0.3), 0.001));
    badge.position.set(...BADGE_POS);
    badge.rotation.y = 0.5;
  }
});

const tl = gsap.timeline({ paused: true });
addCaptions(tl, document.getElementById("captions"), LINES);
window.__timelines["main"] = tl;

film.start();
