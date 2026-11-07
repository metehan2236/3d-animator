// Worked example with moving people, vehicles and objects: a ball, a street and a hard stop.
// Metres throughout. Everything visible is a function of time. Copy the structure, not the story:
// set, actors, choreography (who is where and when), camera, then look.
import * as THREE from "three";
import { createFilm, track, rng, noise1, rbox, canvasTexture, EASE, clamp01 } from "./film-rig.js";
import { M, skinned, setMaxAnisotropy, setTextureScale, leafGeometry } from "./materials.js";
import { speedProfile, groundPath, bounces, smoothstep } from "./motion.js";
import { createCharacter, walker, createCar, driver, createBicycle, rider } from "./actors.js";
import { addCaptions } from "./captions.js";
import { LINES } from "./captions.generated.js";

// Look test: 1 to 4. Final: 24 to 32. Sky light and soft sun need 16 or more to read properly.
const SAMPLES = 24;
setTextureScale(SAMPLES < 16 ? 0.5 : 1);

const film = createFilm({
  canvas: document.getElementById("film"),
  width: 1920,
  height: 1080,
  fps: 30,
  samples: SAMPLES,
  background: 0xc8a98e,
  environment: 0.4,
  bloom: { strength: 0.16, radius: 0.7, threshold: 1.05, tint: [1.0, 0.72, 0.46] },
});
const { scene } = film;
setMaxAnisotropy(film.renderer.capabilities.getMaxAnisotropy());
film.camera.far = 900;

// ---------- Light: golden hour after rain ----------
const SUN_DIR = new THREE.Vector3(-0.72, 0.42, -0.55).normalize();
film.skyBackdrop({ zenith: 0x5f8cc6, horizon: 0xffc99a, low: 0x8a7468, sunDir: SUN_DIR.toArray(), clouds: 0.62 });
const sun = new THREE.DirectionalLight(0xffd3ac, 4.0);
sun.position.copy(SUN_DIR).multiplyScalar(90).add(new THREE.Vector3(-4, 0, 1));
sun.target.position.set(-4, 0, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 5, far: 220 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.022;
scene.add(sun, sun.target);
film.softLight(sun, 0.7);
film.skyDome({ zenith: 0x8fb3e6, horizon: 0xffd4ac, intensity: 2.6, center: [-4, 0, 1], radius: 52, mapSize: 2048 });
scene.fog = new THREE.FogExp2(0xd7b598, 0.0085);

// ---------- Set ----------
const city = new THREE.Group();
scene.add(city);
const R0 = rng(5);
const STREET = 170;
const ROAD_Z = 4.2;
const WALK_Y = 0.14;
const FACADE_Z = 8.2;

const roadMat = M.asphalt({ wet: 0.75, puddles: 0.3, tile: 5.5 });
const road = skinned(new THREE.PlaneGeometry(STREET * 2, ROAD_Z * 2 + 0.2).rotateX(-Math.PI / 2), roadMat, { shadow: false });
city.add(road);
film.mirrorFloor(road, { strength: 1, resolution: 0.6 });

// The hero puddle the ball lands in: a real shape with its own mirror, not left to chance.
{
  const r = rng(3);
  const shape = new THREE.Shape();
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const rad = (0.78 + r() * 0.3) * (1 + Math.sin(a * 3 + 1) * 0.14);
    const x = Math.cos(a) * rad * 1.5;
    const y = Math.sin(a) * rad;
    if (i) shape.lineTo(x, y);
    else shape.moveTo(x, y);
  }
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x1d1c1b, roughness: 0.04, metalness: 0 });
  const puddle = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8).rotateX(-Math.PI / 2), puddleMat);
  puddle.position.set(0.55, 0.003, 2.55);
  puddle.receiveShadow = true;
  city.add(puddle);
  film.mirrorFloor(puddle, { strength: 1.2, resolution: 0.6 });
}

// Paint on the road: worn, so it reads as paint and not as a graphic overlay.
function roadPaint(w, h, draw) {
  const tex = canvasTexture(1024, Math.max(32, Math.round((1024 * h) / w)), (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch);
    draw(g, cw, ch);
    g.globalCompositeOperation = "destination-out";
    const r = rng(Math.round(w * 13 + h * 7));
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(0,0,0,${0.12 + r() * 0.5})`;
      g.fillRect(r() * cw, r() * ch, 1 + r() * 7, 1 + r() * 5);
    }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.receiveShadow = true;
  return mesh;
}
{
  const centre = roadPaint(STREET * 2, 0.34, (g, cw, ch) => {
    g.fillStyle = "#d9b24a";
    g.fillRect(0, ch * 0.02, cw, ch * 0.34);
    g.fillRect(0, ch * 0.64, cw, ch * 0.34);
  });
  centre.position.set(0, 0.006, 0);
  city.add(centre);
  for (const x of [-34, 26]) {
    const cross = roadPaint(4.2, ROAD_Z * 2, (g, cw, ch) => {
      g.fillStyle = "#d8d4c8";
      const bars = 14;
      for (let i = 0; i < bars; i++) g.fillRect(0, ((i + 0.2) / bars) * ch, cw, (0.55 / bars) * ch);
    });
    cross.position.set(x, 0.007, 0);
    city.add(cross);
  }
}
// Kerbs, sidewalks.
const kerbMat = M.concrete({ tint: 0x96928a, tile: 1.6, wet: 0.5, seed: 22 });
const walkMat = M.pavers({ tile: 2.4, slabs: 4, wet: 0.55, tint: 0xa8a196 });
for (const sgn of [1, -1]) {
  const walk = skinned(new THREE.BoxGeometry(STREET * 2, WALK_Y, FACADE_Z - ROAD_Z), walkMat, { shadow: false, offset: [0, 0, 0.3] });
  walk.position.set(0, WALK_Y / 2, sgn * (ROAD_Z + FACADE_Z) * 0.5);
  city.add(walk);
  const kerb = skinned(new THREE.BoxGeometry(STREET * 2, WALK_Y + 0.02, 0.24), kerbMat);
  kerb.position.set(0, WALK_Y / 2 + 0.01, sgn * (ROAD_Z + 0.03));
  city.add(kerb);
}
// Manholes and drains.
{
  const iron = M.paintedMetal({ tint: 0x26241f, wear: 0.6, tile: 0.6, seed: 73 });
  for (const [x, z] of [[-9, -1.5], [6, 2.2], [31, -1.4], [-28, 1.2]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.02, 36), iron);
    m.position.set(x, 0.008, z);
    m.receiveShadow = true;
    city.add(m);
  }
  for (const x of [-18, 12, 40]) {
    const grate = skinned(new THREE.BoxGeometry(0.9, 0.02, 0.42), iron);
    grate.position.set(x, 0.008, ROAD_Z - 0.3);
    city.add(grate);
  }
}

// Buildings. Facades carry their own windows as instances, so the street stays cheap to render.
const brickSets = [
  M.brick({ seed: 41 }),
  M.brick({ seed: 42, palette: [0x6f3a2b, 0x5d3024, 0x7a4231, 0x553026], mortar: 0x8f8678, soot: 0.4 }),
  M.brick({ seed: 43, palette: [0xa8704a, 0x96603f, 0xb98155, 0x8a5636], mortar: 0xbcb2a2, soot: 0.2 }),
  M.plaster({ seed: 51, tint: 0xcdb99a }),
  M.plaster({ seed: 52, tint: 0xb98a6e, grime: 0.5 }),
];
const trimMat = M.concrete({ tint: 0xc8c0ae, tile: 2, seed: 23 });
const frameMat = M.paintedMetal({ tint: 0x1e2422, wear: 0.15, tile: 0.8, seed: 74 });
// Window glass mostly mirrors the sky. Pure black panes make a facade look like a game level.
const glassDark = new THREE.MeshPhysicalMaterial({ color: 0x5a6a78, roughness: 0.07, metalness: 0.72, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2 });
const glassLit = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffb873, emissiveIntensity: 1.4, roughness: 0.2 });
const glassBlind = new THREE.MeshStandardMaterial({ color: 0xd8cdb8, emissive: 0x4a3a28, emissiveIntensity: 0.35, roughness: 0.75 });

const windowFrames = [];
const windowDark = [];
const windowLit = [];
const windowBlind = [];
const shopSigns = ["BOOKS", "RECORDS", "COFFEE", "HARDWARE", "GROCER", "CAFE", "PHARMACY", "DELI", "STATIONERY", "TOYS"];

function signTexture(text, bg, fg) {
  const t = canvasTexture(1024, 128, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = "800 84px serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 4);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Shop interiors are painted, then lit from inside. A pane of flat colour reads as a wall;
// shelves, lamps and depth falling into shadow read as a room behind the glass.
function shopInterior(seed) {
  const r = rng(seed * 19 + 3);
  const tex = canvasTexture(1024, 512, (g, w, h) => {
    const wall = g.createLinearGradient(0, 0, 0, h);
    wall.addColorStop(0, "#2c1f16");
    wall.addColorStop(0.5, "#57402c");
    wall.addColorStop(1, "#150f0a");
    g.fillStyle = wall;
    g.fillRect(0, 0, w, h);
    for (let s = 0; s < 3; s++) {
      const x = (w * (s + 0.5)) / 3;
      const pool = g.createRadialGradient(x, 30, 8, x, 130, 230);
      pool.addColorStop(0, "rgba(255,214,150,0.95)");
      pool.addColorStop(1, "rgba(255,190,120,0)");
      g.fillStyle = pool;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#ffe9c4";
      g.fillRect(x - 26, 10, 52, 8);
    }
    const palette = ["#7a2b22", "#2f5a44", "#c08a3a", "#20467c", "#d8c8a4", "#8c5a2e", "#3c3c44"];
    if (seed % 2 === 0) {
      for (let row = 0; row < 3; row++) {
        const y = 170 + row * 104;
        g.fillStyle = "#1a120c";
        g.fillRect(40, y + 72, w - 80, 10);
        for (let x = 56; x < w - 70; ) {
          const pw = 18 + r() * 48;
          const ph = 30 + r() * 42;
          g.fillStyle = palette[Math.floor(r() * palette.length)];
          g.fillRect(x, y + 72 - ph, pw, ph);
          x += pw + 3 + (r() > 0.8 ? 26 : 0);
        }
      }
    } else {
      // A cafe or showroom: tables, pendant lamps and a long counter, instead of more shelves.
      g.fillStyle = "#1c130d";
      g.fillRect(0, h * 0.55, w, h * 0.45);
      g.fillStyle = "#3a2618";
      g.fillRect(40, h * 0.58, w - 80, 24);
      for (let x = 80; x < w - 60; x += 130 + r() * 70) {
        const top = 150 + r() * 70;
        g.fillStyle = palette[Math.floor(r() * palette.length)];
        g.fillRect(x, top, 44 + r() * 30, h * 0.58 - top);
        g.fillStyle = "#120b07";
        g.fillRect(x - 12, h * 0.74, 90, 10);
        g.fillRect(x + 28, h * 0.74, 8, h * 0.2);
      }
    }
    const floor = g.createLinearGradient(0, h * 0.84, 0, h);
    floor.addColorStop(0, "rgba(0,0,0,0)");
    floor.addColorStop(1, "rgba(0,0,0,0.9)");
    g.fillStyle = floor;
    g.fillRect(0, 0, w, h);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
const shopInteriors = [0, 1, 2, 3].map(shopInterior);

function building(x, width, height, side, material, index, { shop = true } = {}) {
  const faceZ = side * FACADE_Z;
  const depth = 16;
  const shell = skinned(new THREE.BoxGeometry(width, height, depth), material, { offset: [x, height / 2, faceZ + side * depth * 0.5] });
  shell.position.set(x, height / 2, faceZ + side * depth * 0.5);
  city.add(shell);
  // Cornice and floor bands catch the low sun in long lines.
  const cornice = skinned(new THREE.BoxGeometry(width + 0.3, 0.42, 0.42), trimMat);
  cornice.position.set(x, height - 0.2, faceZ + side * -0.1);
  city.add(cornice);
  const floors = Math.floor((height - 4.6) / 3.2);
  const across = Math.max(2, Math.floor(width / 2.5));
  const stepX = width / across;
  const dummy = new THREE.Object3D();
  const rw = rng(index * 37 + 11);
  for (let f = 0; f < floors; f++) {
    const y = 4.9 + f * 3.2 + 1.05;
    if (f % 2 === 0) {
      const band = skinned(new THREE.BoxGeometry(width, 0.14, 0.07), trimMat);
      band.position.set(x, y - 1.28, faceZ - side * 0.02);
      city.add(band);
    }
    for (let a = 0; a < across; a++) {
      const wx = x - width / 2 + stepX * (a + 0.5);
      windowFrames.push([wx, y, faceZ, side]);
      const kind = rw();
      (kind < 0.12 ? windowLit : kind < 0.34 ? windowBlind : windowDark).push([wx, y, faceZ, side]);
    }
  }
  if (!shop) {
    // A residential ground floor: windows either side of the door, on the raised floor.
    for (const wx of [x - width * 0.32, x + width * 0.32, x - width * 0.18, x + width * 0.18]) {
      if (Math.abs(wx) < 1.2) continue;
      windowFrames.push([wx, 2.75, faceZ, side]);
      windowDark.push([wx, 2.75, faceZ, side]);
    }
    return;
  }
  // Shopfront: dark pier, glass, door, sign, awning.
  const shopH = 3.6;
  const fascia = skinned(new THREE.BoxGeometry(width - 0.5, 0.68, 0.18), M.paintedMetal({ tint: [0x20382c, 0x3a1e1a, 0x1c2a3c, 0x362a18][index % 4], wear: 0.25, tile: 0.8, seed: 75 + (index % 4) }));
  fascia.position.set(x, shopH + 0.3, faceZ - side * 0.1);
  city.add(fascia);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(width * 0.7, 6), 0.48), new THREE.MeshStandardMaterial({ map: signTexture(shopSigns[index % shopSigns.length], "#17130f", "#e8c98c"), roughness: 0.45 }));
  sign.position.set(x, shopH + 0.3, faceZ - side * 0.2);
  sign.rotation.y = side > 0 ? Math.PI : 0;
  city.add(sign);
  const panes = Math.max(1, Math.floor(width / 3.4));
  const paneW = (width - 1.1) / panes;
  for (let p = 0; p < panes; p++) {
    const px = x - width / 2 + 0.55 + paneW * (p + 0.5);
    const inside = shopInteriors[(index + p) % shopInteriors.length];
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(paneW - 0.14, shopH - 0.72), new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, emissive: 0xffffff, emissiveMap: inside, emissiveIntensity: 0.62, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.9 }));
    pane.position.set(px, 0.56 + (shopH - 0.72) / 2 + WALK_Y, faceZ - side * 0.05);
    pane.rotation.y = side > 0 ? Math.PI : 0;
    city.add(pane);
    const stall = skinned(new THREE.BoxGeometry(0.1, shopH, 0.2), frameMat);
    stall.position.set(px + paneW / 2, shopH / 2 + WALK_Y, faceZ - side * 0.06);
    city.add(stall);
    const base = skinned(new THREE.BoxGeometry(paneW, 0.5, 0.16), frameMat);
    base.position.set(px, 0.25 + WALK_Y, faceZ - side * 0.06);
    city.add(base);
  }
  if (index % 2 === 0) {
    const fabric = M.cotton({ tint: [0x7a2b22, 0x2f5a44, 0x2a4464][index % 3], seed: 143 + (index % 3), tile: 0.5 });
    const awning = skinned(new THREE.BoxGeometry(width - 0.8, 0.05, 1.4), fabric);
    awning.rotation.x = side * -0.42;
    awning.position.set(x, shopH - 0.32, faceZ - side * 0.62);
    city.add(awning);
  }
  // Roof clutter makes the wide shots read as a city, not a row of boxes.
  if (index % 3 === 0) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.4, 16), M.wood({ tint: 0x5c3f28, tile: 1.4, seed: 62 }));
    tank.castShadow = true;
    tank.position.set(x - width * 0.2, height + 2.6, faceZ + side * 4);
    city.add(tank);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.9, 16), M.paintedMetal({ tint: 0x35302a, wear: 0.4, tile: 1, seed: 76 }));
    cone.position.set(x - width * 0.2, height + 4.25, faceZ + side * 4);
    cone.castShadow = true;
    city.add(cone);
    for (const dx of [-0.8, 0.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.1), frameMat);
      leg.position.set(x - width * 0.2 + dx, height + 0.7, faceZ + side * 4);
      city.add(leg);
    }
  }
  dummy.position.set(0, 0, 0);
}

// North side, continuous. The hero stoop sits on building index 7, at x = 0.
let bx = -STREET;
let bi = 0;
const northLots = [];
while (bx < STREET) {
  const w = 9 + R0() * 7;
  northLots.push([bx + w / 2, w, 14 + R0() * 15]);
  bx += w;
}
// Pull one lot exactly onto the stoop so the door centres on it.
northLots.forEach(([x, w, h], i) => {
  if (Math.abs(x) < w / 2 + 1) {
    building(x, w, 15, 1, brickSets[0], 2, { shop: false });
  } else {
    building(x, w, h, 1, brickSets[i % brickSets.length], i);
  }
  bi++;
});
// South side: a pocket park in the middle lets the low sun reach the road.
bx = -STREET;
while (bx < STREET) {
  const w = 9 + R0() * 6;
  const cx = bx + w / 2;
  if (Math.abs(cx) > 27) building(cx, w, Math.abs(cx) < 50 ? 8.5 + R0() * 3 : 12 + R0() * 10, -1, brickSets[(bi++ + 2) % brickSets.length], bi);
  bx += w;
}
// Window instances.
{
  const frameGeo = (() => {
    const parts = [];
    const add = (w, h, d, x, y, z) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      parts.push(g);
    };
    add(1.5, 0.09, 0.14, 0, 1.0, 0);
    add(1.5, 0.09, 0.14, 0, -1.0, 0);
    add(0.09, 2.08, 0.14, -0.75, 0, 0);
    add(0.09, 2.08, 0.14, 0.75, 0, 0);
    add(1.46, 0.05, 0.07, 0, 0.1, 0);
    add(1.7, 0.08, 0.22, 0, -1.09, 0.06);
    add(1.72, 0.14, 0.12, 0, 1.12, 0.02);
    return mergeBoxes(parts);
  })();
  const placeAll = (geo, mat, list, zOffset) => {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const d = new THREE.Object3D();
    list.forEach(([x, y, z, side], i) => {
      d.position.set(x, y, z - side * zOffset);
      d.rotation.y = side > 0 ? Math.PI : 0;
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    });
    inst.castShadow = geo === frameGeo;
    inst.receiveShadow = true;
    city.add(inst);
  };
  placeAll(frameGeo, frameMat, windowFrames, 0.03);
  const paneGeo = new THREE.PlaneGeometry(1.42, 2);
  placeAll(paneGeo, glassDark, windowDark, 0.016);
  placeAll(paneGeo, glassLit, windowLit, 0.016);
  placeAll(paneGeo, glassBlind, windowBlind, 0.016);
}
function mergeBoxes(list) {
  const total = list.reduce((sum, g) => sum + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const idx = [];
  let off = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    uv.set(g.attributes.uv.array, off * 2);
    for (const i of g.index.array) idx.push(i + off);
    off += g.attributes.position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  merged.setIndex(idx);
  return merged;
}

// The stoop.
const STOOP = { x: 0, width: 2.2, topY: 1.12, topZ: 7.0, steps: 6, riser: (1.12 - WALK_Y) / 6, tread: 0.3 };
{
  const stone = M.concrete({ tint: 0xb2a892, tile: 1.4, seed: 24, wet: 0.2 });
  const landing = skinned(new THREE.BoxGeometry(STOOP.width + 0.6, STOOP.topY - WALK_Y, FACADE_Z - STOOP.topZ), stone);
  landing.position.set(0, (STOOP.topY + WALK_Y) / 2, (FACADE_Z + STOOP.topZ) / 2);
  city.add(landing);
  for (let i = 0; i < STOOP.steps; i++) {
    const h = STOOP.topY - STOOP.riser * (i + 1) - WALK_Y;
    if (h <= 0.001) continue;
    const step = skinned(new THREE.BoxGeometry(STOOP.width, h, STOOP.tread), stone);
    step.position.set(0, WALK_Y + h / 2, STOOP.topZ - STOOP.tread * (i + 0.5));
    city.add(step);
    const nose = skinned(new THREE.BoxGeometry(STOOP.width + 0.03, 0.03, 0.03), stone);
    nose.position.set(0, WALK_Y + h - 0.015, STOOP.topZ - STOOP.tread * (i + 1) - 0.01);
    city.add(nose);
  }
  const rail = M.paintedMetal({ tint: 0x14171a, wear: 0.3, tile: 0.5, seed: 77 });
  for (const sgn of [1, -1]) {
    const x = sgn * (STOOP.width / 2 + 0.06);
    const a = new THREE.Vector3(x, STOOP.topY + 0.92, STOOP.topZ + 0.3);
    const b = new THREE.Vector3(x, WALK_Y + 0.92 + 0.02, STOOP.topZ - STOOP.tread * STOOP.steps - 0.1);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, a.distanceTo(b), 10), rail);
    bar.position.copy(a).add(b).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    bar.castShadow = true;
    city.add(bar);
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const px = x;
      const pz = a.z + (b.z - a.z) * u;
      const top = a.y + (b.y - a.y) * u;
      const floorAt = pz > STOOP.topZ ? STOOP.topY : WALK_Y + Math.max(0, STOOP.topY - WALK_Y - STOOP.riser * Math.ceil((STOOP.topZ - pz) / STOOP.tread));
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, top - floorAt, 8), rail);
      post.position.set(px, (top + floorAt) / 2, pz);
      post.castShadow = true;
      city.add(post);
    }
  }
  const door = skinned(new THREE.BoxGeometry(1.2, 2.4, 0.06), M.wood({ tint: 0x3e2414, tile: 1, planks: 3, seed: 63, gloss: 0.7 }));
  door.position.set(0, STOOP.topY + 1.2, FACADE_Z - 0.03);
  city.add(door);
  const doorFrame = skinned(new THREE.BoxGeometry(1.6, 2.8, 0.1), trimMat);
  doorFrame.position.set(0, STOOP.topY + 1.4, FACADE_Z - 0.008);
  city.add(doorFrame);
}

// Pocket park: low wall, grass, benches and trees throwing dappled shade over the road.
{
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(52, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4d6b2c, roughness: 0.95 }));
  lawn.position.set(0, WALK_Y + 0.004, -17);
  lawn.receiveShadow = true;
  city.add(lawn);
  const wallStone = M.concrete({ tint: 0x8e8a7e, tile: 1.5, seed: 25 });
  const wall = skinned(new THREE.BoxGeometry(52, 0.62, 0.4), wallStone);
  wall.position.set(0, WALK_Y + 0.31, -FACADE_Z);
  city.add(wall);
  const back = skinned(new THREE.BoxGeometry(60, 3.2, 1), M.brick({ seed: 44, palette: [0x7a4632, 0x6c3e2c, 0x88503a], soot: 0.3 }));
  back.position.set(0, 1.6, -28);
  city.add(back);
  // A hazy skyline behind the park gives the low angles a real distance.
  const hazeMat = new THREE.MeshStandardMaterial({ color: 0x8a7468, roughness: 0.95 });
  const rs = rng(29);
  for (let i = 0; i < 18; i++) {
    const h = 14 + rs() * 34;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(8 + rs() * 12, h, 12), hazeMat);
    tower.position.set(-90 + i * 11 + rs() * 4, h / 2, -62 - rs() * 26);
    city.add(tower);
  }
}
const leafGeo = leafGeometry();
const trees = [];
function tree(x, z, height, seed) {
  const r = rng(seed);
  const trunkMat = M.wood({ tint: 0x3a2c20, tile: 0.8, planks: 2, seed: 64, gloss: 0 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, height * 0.55, 14), trunkMat);
  trunk.position.set(x, WALK_Y + height * 0.275, z);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  city.add(trunk);
  const crown = new THREE.Group();
  crown.position.set(x, WALK_Y + height * 0.62, z);
  city.add(crown);
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, height * 0.3, 8), trunkMat);
    branch.position.set(Math.cos(a) * height * 0.07, height * 0.05, Math.sin(a) * height * 0.07);
    branch.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
    branch.castShadow = true;
    crown.add(branch);
  }
  const palette = [0x5a7a2f, 0x4a6a2a, 0x6e8c36, 0x7f8f30, 0x3f5c28];
  const count = 5200;
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide }), count);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const clump = Math.floor(r() * 7);
    const ca = (clump / 7) * Math.PI * 2 + 0.4;
    const cx = Math.cos(ca) * height * 0.16;
    const cz = Math.sin(ca) * height * 0.16;
    const cy = height * (0.05 + (clump % 3) * 0.1);
    const u = r() * Math.PI * 2;
    const v = Math.acos(2 * r() - 1);
    const out = Math.cbrt(r());
    const rad = height * 0.2 * out;
    d.position.set(cx + rad * Math.sin(v) * Math.cos(u), cy + rad * Math.cos(v) * 0.8, cz + rad * Math.sin(v) * Math.sin(u));
    d.rotation.set(r() * 3, r() * 3, r() * 3);
    const s = 0.7 + r() * 0.8;
    d.scale.set(s, s, s);
    d.updateMatrix();
    leaves.setMatrixAt(i, d.matrix);
    // Leaves deep in the crown get less light. This is what gives a tree its volume.
    col.setHex(palette[Math.floor(r() * palette.length)]).multiplyScalar(0.3 + out * out * 0.7);
    leaves.setColorAt(i, col);
  }
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  crown.add(leaves);
  trees.push({ crown, seed });
}
[[-16, -10.4, 8.5, 1], [-5, -12, 9.5, 2], [7, -10.6, 8.2, 3], [18, -12.5, 9, 4], [-46, 6.9, 6.8, 5], [-23, 6.9, 7, 6], [15, 6.9, 6.6, 7], [37, 6.9, 7, 8], [-40, -6.8, 6.5, 9], [44, -6.8, 6.4, 10]].forEach((t) => tree(...t));
function swayTrees(t) {
  for (const tr of trees) {
    tr.crown.rotation.z = noise1(t * 0.45, tr.seed) * 0.018;
    tr.crown.rotation.x = noise1(t * 0.37, tr.seed + 4) * 0.014;
  }
}

// Street furniture.
{
  const pole = M.paintedMetal({ tint: 0x1b2428, wear: 0.35, tile: 0.6, seed: 78 });
  for (const [x, z, flip] of [[-30, 4.75, 1], [-11, 4.75, 1], [9, 4.75, 1], [29, 4.75, 1], [-20, -4.75, -1], [3, -4.75, -1], [21, -4.75, -1]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6.4, 12), pole);
    post.position.set(x, WALK_Y + 3.2, z);
    post.castShadow = true;
    city.add(post);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.8, 10), pole);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(x, WALK_Y + 6.3, z - flip * 0.9);
    arm.castShadow = true;
    city.add(arm);
    const head = skinned(new THREE.BoxGeometry(0.26, 0.09, 0.6), pole);
    head.position.set(x, WALK_Y + 6.28, z - flip * 1.8);
    city.add(head);
  }
  const hydrant = M.paintedMetal({ tint: 0xa8281a, wear: 0.45, tile: 0.3, seed: 79 });
  const hBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 16), hydrant);
  hBase.position.set(3.4, WALK_Y + 0.31, 4.72);
  hBase.castShadow = true;
  city.add(hBase);
  const hCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 10), hydrant);
  hCap.position.set(3.4, WALK_Y + 0.64, 4.72);
  hCap.castShadow = true;
  city.add(hCap);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 10), hydrant);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(3.4, WALK_Y + 0.42, 4.72);
  nozzle.castShadow = true;
  city.add(nozzle);
  const bench = M.wood({ tint: 0x6a4526, tile: 0.8, planks: 4, seed: 65, gloss: 0.3 });
  for (const x of [-9, 11]) {
    const seat = skinned(new THREE.BoxGeometry(1.8, 0.06, 0.46), bench);
    seat.position.set(x, WALK_Y + 0.46, -6.8);
    city.add(seat);
    const back = skinned(new THREE.BoxGeometry(1.8, 0.42, 0.05), bench);
    back.position.set(x, WALK_Y + 0.72, -7.04);
    city.add(back);
    for (const dx of [-0.75, 0.75]) {
      const leg = skinned(new THREE.BoxGeometry(0.06, 0.46, 0.4), pole);
      leg.position.set(x + dx, WALK_Y + 0.23, -6.84);
      city.add(leg);
    }
  }
  const binMat = M.paintedMetal({ tint: 0x25402f, wear: 0.4, tile: 0.5, seed: 80 });
  for (const [x, z] of [[-7.5, 4.8], [14, -4.9]]) {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.9, 20), binMat);
    bin.position.set(x, WALK_Y + 0.45, z);
    bin.castShadow = true;
    city.add(bin);
  }
}

// ---------- Actors ----------
const CAR_PARKED = [
  [-6.2, 3.28, 0xb9bcc0, "sedan", 0],
  [6.4, 3.28, 0x8c2024, "sedan", 0],
  [14.5, 3.28, 0x2b3a4c, "van", 0],
  [-14.5, 3.28, 0x3c4a44, "sedan", 0],
  [-12.5, -3.28, 0xd2d0c8, "van", Math.PI],
  // Parked well clear of the braking zone, where the side-on tyre shot looks across the road.
  [27, -3.28, 0x1b2230, "sedan", Math.PI],
];
for (const [x, z, color, type, yaw] of CAR_PARKED) {
  const parked = createCar({ color, type, plate: `NY ${Math.round(Math.abs(x * 137)) % 9000}` });
  parked.group.position.set(x, 0, z);
  parked.group.rotation.y = yaw;
  scene.add(parked.group);
}

const R_BALL = 0.11;
const ballTex = canvasTexture(1024, 512, (g, w, h) => {
  g.fillStyle = "#d42a1e";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#7a120c";
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(0, h / 2);
  g.lineTo(w, h / 2);
  g.stroke();
  for (const x of [w * 0.25, w * 0.5, w * 0.75, w * 0.999]) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, h);
    g.stroke();
  }
});
const ballMat = M.rubberBall();
const ball = new THREE.Mesh(new THREE.SphereGeometry(R_BALL, 48, 32), new THREE.MeshStandardMaterial({ map: ballTex, normalMap: ballMat.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.42, envMapIntensity: 1.3 }));
ball.castShadow = true;
ball.receiveShadow = true;
scene.add(ball);

const cast = {
  kid: createCharacter({ height: 1.2, build: 0.84, head: 1.32, skinTone: 0xc78a60, hairColor: 0x201208, hairStyle: "curly", top: M.knit({ tint: 0xe0a428, seed: 132, tile: 0.05 }), bottom: M.denim({ tint: 0x3a5a86, seed: 122, tile: 0.07 }), shoes: 0xc73a2a, seed: 3 }),
  runner: createCharacter({ height: 1.7, build: 0.92, skinTone: 0xa66b45, hairColor: 0x15100c, hairStyle: "bun", top: M.nylon({ tint: 0x128a86, seed: 152 }), bottom: M.cotton({ tint: 0x15181c, seed: 144 }), legs: "long", sleeves: "short", shoes: 0xf04e30, seed: 4 }),
  courier: createCharacter({ height: 1.78, skinTone: 0xe0b08c, hairColor: 0x3a2412, hairStyle: "short", top: M.nylon({ tint: 0xc8481e, seed: 153 }), bottom: M.denim({ tint: 0x1d2d44, seed: 123 }), shoes: 0x202020, hat: "helmet", backpack: M.nylon({ tint: 0x1a7a4a, seed: 154, tile: 0.1 }), seed: 5 }),
  cabbie: createCharacter({ height: 1.75, skinTone: 0xd9a07f, hairColor: 0x3a3a38, hairStyle: "short", top: M.cotton({ tint: 0x5f6a5a, seed: 145 }), bottom: M.denim({ tint: 0x2a2a30, seed: 124 }), hat: "cap", seed: 6 }),
};
const WALKER_LOOKS = [
  { height: 1.8, hairStyle: "short", hairColor: 0x201208, skinTone: 0xe0b08c, top: M.denim({ tint: 0x4a5a3a, seed: 125, tile: 0.1 }), bottom: M.cotton({ tint: 0x2c2c30, seed: 146 }), shoes: 0x3a2a1c },
  { height: 1.66, build: 0.9, hairStyle: "long", hairColor: 0x5a3216, skinTone: 0xd9a07f, top: M.knit({ tint: 0xb33a2e }), bottom: M.denim(), shoes: 0xe8e4dc, backpack: M.leather({ tint: 0x6a3e1c }) },
  { height: 1.74, hairStyle: "curly", hairColor: 0x120c08, skinTone: 0x7a4c2c, top: M.cotton({ tint: 0xd6d2c8 }), bottom: M.cotton({ tint: 0x5a4a32, seed: 147 }), shoes: 0x202020 },
  { height: 1.62, build: 0.9, hairStyle: "bob", hairColor: 0x1a1412, skinTone: 0xe6c0a0, top: M.nylon({ tint: 0x283c6a, seed: 155 }), bottom: M.cotton({ tint: 0xc0b89c, seed: 148 }), shoes: 0x8c2024 },
  { height: 1.84, hairStyle: "short", hairColor: 0x8a8a84, skinTone: 0xc78a60, top: M.leather({ tint: 0x2a1c14, seed: 162 }), bottom: M.denim({ tint: 0x202a3a, seed: 126 }), shoes: 0x1a1a1a, hat: "cap" },
  { height: 1.7, build: 0.94, hairStyle: "bun", hairColor: 0x7a5024, skinTone: 0xe0b08c, top: M.knit({ tint: 0x3f6a54, seed: 133 }), bottom: M.cotton({ tint: 0x22242a, seed: 149 }), shoes: 0xd8d4c8 },
];
for (const key of ["kid", "runner"]) scene.add(cast[key].root);
// The driver's phone: a small prop with its own lit screen, carried by the hand bone.
{
  const body = rbox(0.012, 0.15, 0.075, 0.005, M.plastic({ tint: 0x111114, roughness: 0.3 }));
  body.position.set(0, -0.1, 0.02);
  cast.cabbie.handBone("R").add(body);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.25, 1.5) }));
  glow.rotation.y = Math.PI / 2;
  glow.position.set(0.0072, -0.1, 0.02);
  cast.cabbie.handBone("R").add(glow);
  // The screen lights the driver's face, which is what lets you read the glance down.
  const screenLight = new THREE.PointLight(0xbcd6ff, 0.55, 0, 2);
  screenLight.position.set(0.05, -0.1, 0.02);
  cast.cabbie.handBone("R").add(screenLight);
}

// North sidewalk: walkers pass the stoop. South: a few more, for the wide shots.
const walkers = [
  // Everyone on the north side steps round the stoop, which sticks out to z = 5.2.
  [0, [[-30, WALK_Y, 5.6], [-3.2, WALK_Y, 5.6], [-1.5, WALK_Y, 4.82], [1.5, WALK_Y, 4.82], [3.2, WALK_Y, 5.6], [35, WALK_Y, 5.6]], 1.45, 0, 0],
  [1, [[-28.9, WALK_Y, 4.9], [35, WALK_Y, 4.9]], 1.32, 0, 0.3],
  [2, [[27, WALK_Y, 6.4], [3.4, WALK_Y, 6.3], [1.5, WALK_Y, 4.9], [-1.5, WALK_Y, 4.9], [-3.4, WALK_Y, 6.3], [-50, WALK_Y, 6.3]], 1.5, 0, 0.6],
  [3, [[-21, WALK_Y, 6.6], [-3.4, WALK_Y, 6.6], [-1.5, WALK_Y, 4.7], [1.5, WALK_Y, 4.7], [3.4, WALK_Y, 6.6], [40, WALK_Y, 6.8]], 1.26, 0, 0.1],
  [4, [[-30, WALK_Y, -6.0], [40, WALK_Y, -6.1]], 1.55, 0, 0.45],
  [5, [[30, WALK_Y, -5.2], [-40, WALK_Y, -5.3]], 1.36, 0, 0.8],
  [1, [[34, WALK_Y, 4.9], [-40, WALK_Y, 5.0]], 1.42, 0, 0.2],
  [3, [[-42, WALK_Y, -5.6], [30, WALK_Y, -5.5]], 1.3, 1, 0.5],
].map(([look, pts, speed, start, offset], i) => {
  const person = createCharacter({ ...WALKER_LOOKS[look], seed: 10 + i });
  scene.add(person.root);
  return walker(person, groundPath(pts), [[0, speed], [40, speed]], { startAt: Math.max(0, start), phaseOffset: offset });
});
const hero = walkers[0];

// Moving traffic. Each car has its own path and speed profile.
const blue = createCar({ color: 0x20457c, seed: 3, plate: "NY 77C1" });
const van = createCar({ color: 0xd8d4c8, type: "van", plate: "VAN 118" });
const taxi = createCar({ color: 0xe0a400, taxi: true, driver: cast.cabbie, plate: "TAXI 28" });
scene.add(blue.group, van.group, taxi.group);
const STOP_X = 3.28;
const BRAKE_T = 18.72;
const STOP_T = 20.2;
const CRUISE = 12;
const brakeDist = (CRUISE / 2) * (STOP_T - BRAKE_T);
const TAXI_START = 13;
const taxiX0 = STOP_X + brakeDist + CRUISE * (BRAKE_T - TAXI_START);
const taxiPath = groundPath([[taxiX0, 0, -2.1], [-170, 0, -2.1]]);
const taxiDrive = driver(taxi, taxiPath, [[TAXI_START, CRUISE], [BRAKE_T, CRUISE], [STOP_T, 0], [27.2, 0], [28.6, 6], [30, 9]], { from: 12, to: 31, lockBelow: { at: BRAKE_T + 0.06 } });
const blueDrive = driver(blue, groundPath([[-90, 0, 2.05], [170, 0, 2.05]]), [[0, 10.5], [40, 10.5]], { from: -1, to: 31 });
const vanDrive = driver(van, groundPath([[70, 0, -2.1], [-170, 0, -2.1]]), [[0, 8.5], [40, 8.5]], { from: -1, to: 31 });

// The courier swerves around the ball. All the risk in the film comes from these curves meeting.
const COURIER_AT_BALL = 12.72;
const bike = createBicycle({ color: 0x1e6a8c });
scene.add(bike.group);
const COURIER_SPEED = 6.4;
const bikePath = groundPath([[-92, 0, 2.55], [-6, 0, 2.55], [-1.6, 0, 2.62], [0.9, 0, 3.05], [3.4, 0, 2.7], [8, 0, 2.5], [90, 0, 2.5]]);
const bikeStart = -(COURIER_SPEED * COURIER_AT_BALL) + 92;
const bikeRide = rider(bike, cast.courier, bikePath, [[0, COURIER_SPEED], [40, COURIER_SPEED]], { startAt: Math.max(0, 92 - 0.9 - COURIER_SPEED * COURIER_AT_BALL) });

// The ball's story: dropped, down the stairs, through the puddle, into the taxi's lane.
const BX = 0.1;
const stepY = (k) => STOOP.topY - STOOP.riser * (k + 1) + R_BALL;
const stepZ = (k) => STOOP.topZ - STOOP.tread * (k + 0.5);
const DROP_T = 9.72;
const CONTACTS = [
  [DROP_T, [0.12, 1.12 + 0.72, 7.3]],
  [10.1, [0.14, STOOP.topY + R_BALL, 7.02]],
  [10.44, [0.16, stepY(1), stepZ(1)]],
  [10.74, [0.2, stepY(3), stepZ(3)]],
  [11.02, [0.24, stepY(5), stepZ(5)]],
  [11.36, [0.32, WALK_Y + R_BALL, 4.72]],
  [11.86, [0.46, R_BALL, 3.05]],
  [12.15, [0.52, R_BALL, 2.5]],
  [12.34, [0.55, R_BALL, 2.12]],
  [12.46, [0.56, R_BALL, 1.92]],
];
const bounceStory = bounces(CONTACTS);
const ROLL_T = 12.46;
const REST_POS = [0.7, R_BALL, -1.42];
const rollDistance = Math.hypot(REST_POS[0] - 0.56, REST_POS[2] - 1.92);
const ROLL_END = 18.3;
const rollEase = (t) => {
  const u = clamp01((t - ROLL_T) / (ROLL_END - ROLL_T));
  return 2 * u - u * u;
};
const PICK_T = 24.18;
const THROW_T = 25.38;
const CATCH_T = 26.42;
function ballPos(t, runnerHand) {
  if (t < DROP_T) return kidHoldPos;
  if (t < ROLL_T) return bounceStory.at(t);
  if (t < PICK_T) {
    const u = rollEase(t);
    return [0.56 + (REST_POS[0] - 0.56) * u, R_BALL, 1.92 + (REST_POS[2] - 1.92) * u];
  }
  if (t < THROW_T) return runnerHand;
  if (t < CATCH_T) {
    const u = (t - THROW_T) / (CATCH_T - THROW_T);
    const d = CATCH_T - THROW_T;
    const from = runnerHand;
    const to = kidHoldPos;
    return [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u + 0.5 * 9.8 * d * d * u * (1 - u), from[2] + (to[2] - from[2]) * u];
  }
  return kidHoldPos;
}
const kidHoldPos = [0.02, STOOP.topY + 0.66, 7.42];
const ballSpin = (t) => {
  if (t < DROP_T) return 0;
  if (t < ROLL_T) return (t - DROP_T) * 7;
  if (t < ROLL_END) return (ROLL_T - DROP_T) * 7 + (rollEase(t) * rollDistance) / R_BALL;
  return (ROLL_T - DROP_T) * 7 + rollDistance / R_BALL;
};

// Water thrown by what touches it. Pure ballistic curves, so they sit on the right frame.
const SPRAY = [0.34, 0.36, 0.39];
film.burst({ at: 12.15, origin: [0.52, 0.02, 2.5], count: 180, seed: 2, speed: [0.3, 1.5], up: [0.6, 2.2], life: 0.7, size: 0.007, color: SPRAY });
film.burst({ at: 11.86, origin: [0.46, 0.02, 3.05], count: 50, seed: 4, speed: [0.2, 0.8], up: [0.3, 1.1], life: 0.42, size: 0.006, color: SPRAY });
const frontTyre = (t, sign = 1) => {
  const a = taxiPath.at(Math.max(0, taxiDrive.profile.s(t)));
  return [a.pos[0] - taxi.axleFront, 0.02, -2.1 + sign * taxi.wheels[0].steer.position.z];
};
// Tyre spray stays dim: bright droplets blur into white lines that look like scratches on the road.
const TYRE_SPRAY = [0.17, 0.18, 0.2];
film.burst({ at: BRAKE_T, origin: (t) => frontTyre(t, -1), count: 420, seed: 7, speed: [0.2, 1.1], dir: [-5, -0.4], up: [0.3, 1.5], stagger: STOP_T - BRAKE_T - 0.3, life: 0.36, size: 0.008, color: TYRE_SPRAY });
film.burst({ at: BRAKE_T, origin: (t) => frontTyre(t, 1), count: 420, seed: 8, speed: [0.2, 1.1], dir: [-5, 0.4], up: [0.3, 1.5], stagger: STOP_T - BRAKE_T - 0.3, life: 0.36, size: 0.008, color: TYRE_SPRAY });

// Pigeons on the park wall take off at the brake.
const FLOCK_T = 19.08;
const birds = (() => {
  const body = new THREE.SphereGeometry(1, 10, 8);
  const wing = new THREE.BoxGeometry(0.17, 0.008, 0.075);
  wing.translate(0.085, 0, 0);
  const featherMat = new THREE.MeshStandardMaterial({ color: 0x6f747c, roughness: 0.8 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x4f5560, roughness: 0.75, side: THREE.DoubleSide });
  const r = rng(14);
  const list = [];
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(body, featherMat);
    torso.scale.set(0.05, 0.05, 0.11);
    torso.castShadow = true;
    g.add(torso);
    const headB = new THREE.Mesh(body, featherMat);
    headB.scale.setScalar(0.03);
    headB.position.set(0, 0.04, 0.1);
    g.add(headB);
    const wl = new THREE.Mesh(wing, wingMat);
    const wr = new THREE.Mesh(wing, wingMat);
    wr.scale.x = -1;
    wl.castShadow = wr.castShadow = true;
    g.add(wl, wr);
    scene.add(g);
    list.push({ g, wl, wr, x: -7 + r() * 13, z: -6.1 - r() * 1.2, delay: r() * 0.35, vx: (r() - 0.5) * 5, vz: -2 - r() * 3, vy: 4 + r() * 2.4, flap: 13 + r() * 6, yaw: r() * 6.28, seed: i });
  }
  return list;
})();
function updateBirds(t) {
  for (const b of birds) {
    const dt = t - FLOCK_T - b.delay;
    if (dt <= 0) {
      const peck = Math.max(0, Math.sin(t * 2.4 + b.seed * 2)) ** 8;
      b.g.position.set(b.x + noise1(t * 0.3, b.seed) * 0.25, WALK_Y + 0.06, b.z);
      b.g.rotation.set(peck * 0.6, b.yaw, 0);
      b.wl.rotation.z = 0.1;
      b.wr.rotation.z = -0.1;
    } else {
      const u = 1 - Math.exp(-dt * 0.8);
      b.g.position.set(b.x + (b.vx * u) / 0.8, WALK_Y + 0.06 + (b.vy * u) / 0.8, b.z + (b.vz * u) / 0.8);
      b.g.rotation.set(-0.5, Math.atan2(b.vx, b.vz), 0);
      const flap = Math.sin(dt * b.flap) * 0.95;
      b.wl.rotation.z = flap;
      b.wr.rotation.z = -flap;
    }
  }
}

// The runner cuts off the pavement to the ball, picks it up, throws it back and runs on.
const STAND = [0.72, 0, -0.98];
const runnerPath = groundPath([
  [-44, WALK_Y, 5.9], [-10, WALK_Y, 5.9], [-2.6, WALK_Y, 5.6], [-1.4, WALK_Y, 4.9], [-0.8, 0.02, 3.6], [0.1, 0, 1.2], STAND,
  [1.3, 0, -0.1], [1.8, 0, 1.2], [3.0, 0.02, 3.2], [5.0, WALK_Y, 4.75], [9, WALK_Y, 5.2], [40, WALK_Y, 5.3],
]);
const RUN = 3.9;
const ARRIVE_T = 23.3;
const standS = (() => {
  // Find how far along the path the stand point is.
  let best = 0;
  let bestD = 1e9;
  for (let s = 0; s <= runnerPath.length; s += 0.02) {
    const a = runnerPath.at(s);
    const d = Math.hypot(a.pos[0] - STAND[0], a.pos[2] - STAND[2]);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
})();
const runnerKeys = [[0, RUN], [ARRIVE_T - 0.8, RUN], [ARRIVE_T, 0], [26.2, 0], [27.2, RUN], [31, RUN]];
const runnerStart = standS - speedProfile(runnerKeys).s(ARRIVE_T);
const runner = walker(cast.runner, runnerPath, runnerKeys, { startAt: 0 });
// startAt must be set from the arrival time, so recompute with an offset path reader.
const runnerAt = (t) => runnerPath.at(runnerStart + speedProfile(runnerKeys).s(t));
const runnerProfile = speedProfile(runnerKeys);

function toBody(world, rootPos, yaw) {
  const dx = world[0] - rootPos[0];
  const dz = world[2] - rootPos[2];
  const c = Math.cos(-yaw);
  const s = Math.sin(-yaw);
  return [dx * c + dz * s, world[1] - rootPos[1], -dx * s + dz * c];
}
function toWorld(body, rootPos, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [rootPos[0] + body[0] * c + body[2] * s, rootPos[1] + body[1], rootPos[2] - body[0] * s + body[2] * c];
}
const crouchTrack = track([[23.2, 0], [23.95, 0.5, "inOutCubic"], [24.3, 0.5], [24.95, 0, "inOutCubic"], [25.1, 0.03], [25.38, 0.1, "outCubic"], [25.7, 0, "inOutCubic"]]);
const leanTrack = track([[23.2, 0], [23.95, 0.82, "inOutCubic"], [24.3, 0.82], [24.95, -0.04, "inOutCubic"], [25.2, -0.2, "outCubic"], [25.42, 0.3, "outCubic"], [25.8, 0.05, "inOutCubic"]]);
const reachW = track([[23.35, 0], [23.95, 1, "inOutCubic"], [25.42, 1], [25.56, 0, "outCubic"]]);
const handBody = (t) => {
  // Hand path in body space: down to the ball, up to the chest, back and up for the throw.
  const down = smoothstep(23.35, 24.0, t);
  const up = smoothstep(24.3, 24.95, t);
  const cock = smoothstep(24.95, 25.22, t);
  const release = smoothstep(25.22, 25.42, t);
  const rest = [0, R_BALL + 0.02, 0.44];
  const chest = [-0.08, 1.2, 0.34];
  const back = [-0.28, 1.46, -0.24];
  const fwd = [-0.16, 1.62, 0.5];
  const mix3 = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
  let p = mix3([-0.2, 0.9, 0.2], rest, down);
  p = mix3(p, chest, up);
  p = mix3(p, back, cock);
  return mix3(p, fwd, release);
};
let runnerHandWorld = [0, 0, 0];

// Kid on the top step: holds the ball, then it slips, then a throw comes back.
const kidBase = [0.02, STOOP.topY, 7.65];
const kidArmsUp = track([[DROP_T - 0.3, 1], [DROP_T + 0.08, 1], [DROP_T + 0.42, 0, "outCubic"], [25.7, 0], [26.3, 1, "inOutCubic"], [29, 1]]);
const kidFlinch = track([[DROP_T + 0.2, 0], [DROP_T + 0.6, 0.14, "outCubic"], [12.5, 0.05]]);

// ---------- Environment and camera ----------
film.bakeEnvironment([0, 2.2, 1.2], 0.42);

const ballAt = (t) => ballPos(t, runnerHandWorld);
const carFront = (t) => taxiPath.at(Math.max(0, taxiDrive.profile.s(t)));
const heroAt = (t) => hero.at(t).pos;
const courierAt = (t) => bikeRide.update ? bikePath.at(Math.max(0, 92 - 0.9 - COURIER_SPEED * COURIER_AT_BALL) + COURIER_SPEED * t).pos : [0, 0, 0];

film.setShots([
  // Wide: the street at rush hour, sinking from roof height into the action.
  { at: 0, pos: [[-22, 13, -5.6], [-15, 7.2, -6.2], [-9.2, 2.9, -6.6]], look: [[3, 2.4, 4], [3.8, 1.6, 2.6]], lens: 26, fstop: 16, ease: "inOutSine", shake: 0.008 },
  // Alongside the commuters, the parked cars passing in the foreground.
  { at: 3.3, track: (t) => { const p = heroAt(t); return { pos: [p[0] - 1.0, 1.02, 0.95], look: [p[0] + 0.3, 1.02, 5.4], lens: 36, fstop: 4, focus: 4.6, shake: 0.006 }; } },
  // The courier at speed: the street streaks past behind.
  { at: 6.3, track: (t) => { const p = courierAt(t); return { pos: [p[0] + 1.0, 0.92, p[2] - 3.7], look: [p[0] + 0.05, 0.86, p[2]], lens: 32, fstop: 3.2, shake: 0.012, roll: -1.2 }; } },
  // The kid on the top step. The ball slips.
  { at: 9.1, pos: [[1.9, 1.08, 3.75], [1.72, 1.12, 3.98]], look: [[0.04, 1.72, 7.4]], lens: 46, fstop: 3.2, ease: "linear", shake: 0.003 },
  // Low and close, following the ball down the stairs.
  { at: 10.18, track: (t) => { const p = ballAt(t); return { pos: [p[0] + 1.62, Math.max(0.3, p[1] * 0.7 + 0.2), p[2] - 1.3], look: [p[0], p[1] + 0.04, p[2]], lens: 36, fstop: 3.5, shake: 0.006 }; } },
  // On the road surface, between the parked cars. The ball lands; the courier swerves past.
  { at: 11.6, pos: [[3.3, 0.16, -0.25], [3.05, 0.17, -0.1]], look: [[0.4, 0.18, 2.7], [0.4, 0.2, 2.4]], lens: 28, fstop: 4.5, ease: "linear", shake: 0.003 },
  // Rolling, slower and slower. Far off, a yellow speck.
  { at: 13.5, track: (t) => { const p = ballAt(t); return { pos: [p[0] - 1.05, 0.2, p[2] + 0.78], look: [p[0] + 0.25, 0.14, p[2] - 0.3], lens: 32, fstop: 3.5, shake: 0.004 }; } },
  // In the cab: paint, glass and a driver looking at a phone.
  { at: 15.6, track: (t) => { const a = carFront(t); return { pos: [a.pos[0] - 4.2, 1.2, a.pos[2] + 1.15], look: [a.pos[0] - 0.4, 1.12, a.pos[2] + 0.34], lens: 50, fstop: 3.5, shake: 0.008, focus: 3.95 }; } },
  // Long lens, ball sharp, taxi growing in the soft background.
  { at: 17.4, pos: [[-4.6, 0.26, -1.34]], look: [[0.7, 0.18, -1.45]], lens: 88, fstop: 4, focus: 5.32, shake: 0.003 },
  // Tyre on the wet road as it locks up.
  { at: BRAKE_T, track: (t) => { const a = carFront(t); const x = a.pos[0] - taxi.axleFront; return { pos: [x - 0.5, 0.34, -2.1 - 3.05], look: [x, 0.36, -2.1 - 0.8], lens: 46, fstop: 3.2, shake: 0.009, focus: 2.3 }; } },
  // Head on: the nose dives and stops a hand from the ball.
  { at: 19.34, pos: [[-1.15, 0.24, -1.42]], look: [[3.2, 0.5, -1.75]], lens: 26, fstop: 8, shake: 0.006, focus: 1.9 },
  // Quiet. Nothing moves but the pigeons, and the ball settling.
  { at: 20.72, pos: [[-0.42, 0.2, -1.0], [-0.34, 0.18, -1.06]], look: [[0.72, 0.2, -1.44]], lens: 52, fstop: 2.8, ease: "linear", shake: 0.002 },
  // The runner comes off the kerb, gets the ball and throws it home.
  { at: 22.46, pos: [[-3.2, 1.0, -3.6], [-2.9, 0.95, -3.45]], look: [[0.5, 0.8, -0.6], [0.72, 0.72, -0.95]], lens: 32, fstop: 5.6, ease: "linear", shake: 0.005 },
  // Caught.
  { at: 25.86, pos: [[1.5, 1.28, 4.5], [1.38, 1.3, 4.7]], look: [[0.02, 1.9, 7.4]], lens: 48, fstop: 3.5, ease: "linear", shake: 0.003 },
  // Back up and away. The city carries on as if nothing happened.
  { at: 27.06, dur: 2.94, pos: [[-3.5, 1.4, -6.8], [-6, 4.2, -6.9], [-13, 11, -6.6]], look: [[3, 1.2, 1], [4, 2, 2.2]], lens: 28, fstop: 14, ease: "inOutSine", shake: 0.006 },
]);

// ---------- Choreography ----------
film.onUpdate((t) => {
  swayTrees(t);
  updateBirds(t);
  blueDrive.update(t);
  vanDrive.update(t);
  for (const w of walkers) w.update(t, { headYaw: noise1(t * 0.3, w.character.height * 10) * 0.35 });

  // Taxi and its driver.
  taxiDrive.update(t);
  const looksUp = smoothstep(17.9, 18.3, t);
  const bracing = smoothstep(BRAKE_T, BRAKE_T + 0.2, t) * (1 - smoothstep(STOP_T, STOP_T + 1.2, t));
  cast.cabbie.pose({
    yaw: Math.PI / 2, // pose() sets the yaw on every call: the driver faces the car's front.
    amp: 0,
    // Feet stay on the car floor, inside the shell; anything lower pokes out under the body.
    hipsOffset: [0, 0.52, -0.08],
    footL: { pos: [0.1, 0.44, 0.42], pitch: 0.2 },
    footR: { pos: [-0.1, 0.44, 0.42], pitch: 0.2 },
    handL: { pos: [0.15, 1.04, 0.33 + bracing * 0.03], w: 1, pitch: -1.2 },
    // Phone held up above the door line, where the windscreen shot can see it.
    handR: { pos: [-0.1 - looksUp * 0.05, 1.06 - looksUp * 0.02, 0.22 + looksUp * 0.12], w: 1, pitch: -1.2 },
    headPitch: (1 - looksUp) * 0.5,
    lean: bracing * 0.14,
  });

  // Courier.
  const nearBall = smoothstep(11.9, 12.5, t) * (1 - smoothstep(12.9, 13.4, t));
  bikeRide.update(t, { headYaw: -nearBall * 0.7 });

  // Kid.
  const up = kidArmsUp(t);
  const kid = cast.kid;
  const holdBody = toBody(kidHoldPos, kidBase, Math.PI);
  kid.pose({
    pos: kidBase,
    yaw: Math.PI,
    amp: 0,
    crouch: 0.02 + kidFlinch(t),
    lean: 0.1 + kidFlinch(t) * 2,
    breathe: Math.sin(t * 2.2),
    handL: { pos: [holdBody[0] + 0.115, holdBody[1] + 0.03, holdBody[2] - 0.02], w: up, pitch: -1.1 },
    handR: { pos: [holdBody[0] - 0.115, holdBody[1] + 0.03, holdBody[2] - 0.02], w: up, pitch: -1.1 },
    headPitch: 0.26 + (t > DROP_T && t < 18 ? 0.25 : 0),
  });

  // Runner, who brings her own timeline.
  const a = runnerAt(t);
  const v = runnerProfile.v(t);
  const s = runnerStart + runnerProfile.s(t);
  const rp = a.pos;
  // Rotate to face the ball while standing, then ease back onto the path heading.
  const toBall = Math.atan2(REST_POS[0] - rp[0], REST_POS[2] - rp[2]);
  const standing = smoothstep(ARRIVE_T - 0.6, ARRIVE_T - 0.05, t) * (1 - smoothstep(25.7, 26.5, t));
  let yawDelta = toBall - a.yaw;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  const yaw = a.yaw + yawDelta * standing;
  const w = runner.at(0);
  const phase = (runnerProfile.s(t) / 2.9) % 1;
  const gait = gaitLike(v);
  const hand = handBody(t);
  const wReach = reachW(t);
  const lookAtBall = t > 21.8 && t < 25.9 ? 0 : 0;
  cast.runner.pose({
    pos: rp,
    yaw,
    phase,
    amp: smoothstep(0.02, 0.6, v),
    gait,
    crouch: crouchTrack(t),
    lean: leanTrack(t),
    handR: wReach > 0 ? { pos: hand, w: wReach, pitch: -0.7 } : null,
    handL: t > 23.6 && t < 25.0 ? { pos: [hand[0] + 0.2, hand[1], hand[2]], w: reachW(t), pitch: -0.7 } : null,
    headPitch: (t > 22.6 && t < 24.5 ? 0.42 : 0) + lookAtBall,
  });
  runnerHandWorld = toWorld([hand[0], hand[1] - 0.1, hand[2] + 0.04], rp, yaw);

  // Ball.
  const bp = ballPos(t, runnerHandWorld);
  ball.position.set(bp[0], bp[1], bp[2]);
  ball.rotation.x = -ballSpin(t);
  const squash = t > DROP_T && t < ROLL_T + 0.1 ? bounceStory.impact(t) * 0.22 : 0;
  ball.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
});
const gaitLike = (v) => {
  const run = smoothstep(1.9, 3.2, v);
  const mix = (a, b) => a + (b - a) * run;
  return { stride: mix(0.95 + 0.42 * v, 1.4 + 0.42 * v), beta: mix(0.62, 0.3), lift: mix(0.07, 0.26), stance: mix(0.078, 0.05), bob: mix(0.018, 0.04), crouch: mix(0.02, 0.06), lean: mix(0.03, 0.2), armSwing: mix(0.36, 0.86), elbow: mix(0.28, 1.62), sway: mix(0.012, 0.006), twist: mix(0.1, 0.2) };
};

// ---------- Look ----------
const fade = track([[0, 1], [0.35, 0, "outCubic"], [29.3, 0], [30, 1, "inCubic"]]);
const exposure = track([[0, 0.98], [BRAKE_T - 0.1, 0.98], [BRAKE_T + 0.1, 1.08, "outCubic"], [STOP_T + 0.6, 0.96, "inOutCubic"]]);
film.look.saturation = 1.06;
film.look.contrast = 1.12;
film.look.blackPoint = 0.004;
film.look.shadowTint = [0.84, 0.9, 1.08];
film.look.midTint = [1.04, 1.0, 0.95];
film.look.highlightTint = [1.02, 0.98, 0.94];
film.look.vignette = 0.28;
film.look.grain = 0.022;
film.look.aberration = 0.0012;
film.onFrame((T) => {
  film.look.fade = fade(T);
  film.look.exposure = exposure(T);
});

const tl = gsap.timeline({ paused: true });
addCaptions(tl, document.getElementById("captions"), LINES);
window.__timelines["main"] = tl;

film.start();
