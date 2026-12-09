// materials.js: procedural PBR surfaces at real-world scale. No image files, no licences.
//
// Two rules keep surfaces believable:
//  1. Every surface has colour, roughness and normal detail that agree with each other.
//     A flat colour with a single roughness value is what makes CG look like plastic.
//  2. Texture density is set in metres (`tile`), never per object. Apply with `skinned(geometry, mat)`
//     or `boxUV`, so a brick is the same size on every wall and nothing stretches.
import * as THREE from "three";

const cache = new Map();
let anisotropy = 8;
export function setMaxAnisotropy(value) {
  anisotropy = value;
}

// ---------- fields ----------
function hashRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let z = a;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (x, y, s = 0) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// Tileable fractal noise in [0, 1]. `periodY` differing from `period` stretches it: long fibres, brush marks.
function field(size, period, octaves, seed, persistence = 0.5, periodY = period) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  let px = period;
  let py = periodY;
  for (let o = 0; o < octaves; o++) {
    const r = hashRng(seed * 131 + o * 17 + 3);
    const lattice = new Float32Array(px * py);
    for (let i = 0; i < lattice.length; i++) lattice[i] = r();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * py;
      const iy = Math.floor(fy);
      const ty = fy - iy;
      const sy = ty * ty * (3 - 2 * ty);
      const y0 = iy % py;
      const y1 = (iy + 1) % py;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * px;
        const ix = Math.floor(fx);
        const tx = fx - ix;
        const sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % px;
        const x1 = (ix + 1) % px;
        const a = lattice[y0 * px + x0] * (1 - sx) + lattice[y0 * px + x1] * sx;
        const b = lattice[y1 * px + x0] * (1 - sx) + lattice[y1 * px + x1] * sx;
        out[y * size + x] += (a * (1 - sy) + b * sy) * amp;
      }
    }
    total += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Scattered round spots in [0, 1], tileable: air holes in concrete. Thresholded noise makes worms, not holes.
function speckle(size, cells, chance, minRadius, maxRadius, seed) {
  const out = new Float32Array(size * size);
  const r = hashRng(seed * 977 + 5);
  const cell = size / cells;
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const hit = r() < chance;
      const px = (cx + r()) * cell;
      const py = (cy + r()) * cell;
      const radius = mix(minRadius, maxRadius, r() * r());
      if (!hit) continue;
      const reach = Math.ceil(radius + 1);
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const x = (Math.floor(px) + dx + size) % size;
          const y = (Math.floor(py) + dy + size) % size;
          const v = 1 - smooth(radius - 0.8, radius + 0.8, Math.hypot(dx + Math.floor(px) - px, dy + Math.floor(py) - py));
          out[y * size + x] = Math.max(out[y * size + x], v);
        }
      }
    }
  }
  return out;
}

// Turn a generator of per-pixel { r, g, b, h, rough, metal } into matched PBR maps.
function bake(size, gen, { normalStrength = 1, colorSpace = true } = {}) {
  const color = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const px = { r: 0, g: 0, b: 0, h: 0, rough: 0.8, metal: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      px.metal = 0;
      gen(x, y, px);
      const i = y * size + x;
      color[i * 4] = Math.min(255, Math.max(0, px.r * 255));
      color[i * 4 + 1] = Math.min(255, Math.max(0, px.g * 255));
      color[i * 4 + 2] = Math.min(255, Math.max(0, px.b * 255));
      color[i * 4 + 3] = 255;
      orm[i * 4] = 255;
      orm[i * 4 + 1] = Math.min(255, Math.max(0, px.rough * 255));
      orm[i * 4 + 2] = Math.min(255, Math.max(0, px.metal * 255));
      orm[i * 4 + 3] = 255;
      height[i] = px.h;
    }
  }
  const normal = new Uint8Array(size * size * 4);
  // Relief stays subtle: strong normals are the quickest way to make a surface look embossed.
  const scale = normalStrength * size * 0.0026;
  for (let y = 0; y < size; y++) {
    const up = ((y + 1) % size) * size;
    const dn = ((y - 1 + size) % size) * size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const l = (x - 1 + size) % size;
      const r = (x + 1) % size;
      const dx = (height[row + r] - height[row + l]) * scale;
      const dy = (height[up + x] - height[dn + x]) * scale;
      const len = Math.hypot(dx, dy, 1);
      const i = (row + x) * 4;
      normal[i] = (-dx / len) * 127.5 + 127.5;
      normal[i + 1] = (-dy / len) * 127.5 + 127.5;
      normal[i + 2] = (1 / len) * 127.5 + 127.5;
      normal[i + 3] = 255;
    }
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    if (srgb && colorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: tex(color, true), normalMap: tex(normal, false), roughnessMap: tex(orm, false), metalnessMap: tex(orm, false) };
}

const hex = (c) => {
  const col = new THREE.Color(c).convertLinearToSRGB();
  return [col.r, col.g, col.b];
};

function standard(maps, { tile = 1, normalScale = 1, metal = false, physical = null, ...rest } = {}) {
  const params = {
    map: maps.map,
    normalMap: maps.normalMap,
    roughnessMap: maps.roughnessMap,
    roughness: 1,
    metalness: metal ? 1 : 0,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    ...rest,
  };
  if (metal) params.metalnessMap = maps.metalnessMap;
  const material = physical ? new THREE.MeshPhysicalMaterial({ ...params, ...physical }) : new THREE.MeshStandardMaterial(params);
  material.userData.tile = tile;
  return material;
}

function once(key, build) {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key);
}

// ---------- ground ----------

// Asphalt with aggregate. wet: 0 dry to 1 soaked. puddles: 0 none to 1 many, mirror-flat water.
function asphalt({ wet = 0, puddles = 0, tile = 5, seed = 11, size = 1024 } = {}) {
  return once(`asphalt${wet}${puddles}${tile}${seed}`, () => {
    const broad = field(size, 5, 5, seed);
    const grit = field(size, 340, 2, seed + 1, 0.7);
    const patch = field(size, 3, 3, seed + 2);
    const pool = field(size, 4, 5, seed + 3, 0.55);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const stone = smooth(0.54, 0.66, grit[i]);
      let tone = 0.19 + broad[i] * 0.08 + stone * 0.07 + (hash2(x, y, seed) - 0.5) * 0.05;
      tone *= mix(0.82, 1.08, smooth(0.45, 0.55, patch[i]));
      const damp = wet * smooth(0.25, 0.65, broad[i] + 0.15);
      // Water level: a wide dark, damp margin leads into a soft-edged mirror.
      const level = 0.73 - puddles * 0.1;
      const margin = puddles > 0 ? smooth(level - 0.07, level, pool[i]) : 0;
      const water = puddles > 0 ? smooth(level, level + 0.018, pool[i]) : 0;
      tone *= mix(1, 0.52, Math.max(damp, margin));
      tone *= mix(1, 0.62, water);
      p.r = tone * 1.0;
      p.g = tone * 0.985;
      p.b = tone * 0.97;
      p.h = (grit[i] * 0.8 + broad[i] * 0.2) * (1 - margin * 0.75);
      p.rough = mix(mix(0.92 - stone * 0.12, 0.4, Math.max(damp, margin)), 0.035, water);
    }, { normalStrength: 0.8 });
    return standard(maps, { tile, normalScale: 0.9 });
  });
}

function concrete({ tint = 0x9a9690, tile = 3, seed = 21, wet = 0, size = 1024 } = {}) {
  return once(`concrete${tint}${tile}${seed}${wet}`, () => {
    const broad = field(size, 3, 6, seed, 0.55);
    const fine = field(size, 90, 2, seed + 1);
    const pits = speckle(size, 46, 0.16, size * 0.0012, size * 0.0034, seed + 2);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const pit = pits[i];
      const stain = smooth(0.42, 0.7, broad[i]);
      const damp = wet * smooth(0.35, 0.6, broad[i]);
      const tone = (0.78 + stain * 0.3 + fine[i] * 0.06 - pit * 0.08) * mix(1, 0.62, damp);
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = broad[i] * 0.25 + fine[i] * 0.3 - pit * 0.22;
      p.rough = mix(0.86 + pit * 0.1, 0.48, damp);
    });
    return standard(maps, { tile, normalScale: 0.45 });
  });
}

// Square pavers. `slabs` per tile, so tile 2.4 with 4 slabs gives 60 cm paving.
function pavers({ tint = 0xa39c92, tile = 2.4, slabs = 4, seed = 31, wet = 0, size = 1024 } = {}) {
  return once(`pavers${tint}${tile}${slabs}${seed}${wet}`, () => {
    const broad = field(size, 6, 5, seed);
    const fine = field(size, 120, 2, seed + 1);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const u = (x / size) * slabs;
      const v = (y / size) * slabs;
      const iu = Math.floor(u);
      const iv = Math.floor(v);
      const edge = Math.min(u - iu, iu + 1 - u, v - iv, iv + 1 - v);
      const groove = 1 - smooth(0.006, 0.022, edge);
      const bevel = smooth(0.012, 0.05, edge);
      const slabTone = 0.82 + hash2(iu % slabs, iv % slabs, seed) * 0.32;
      const damp = wet * smooth(0.3, 0.62, broad[i] + groove * 0.3);
      const tone = slabTone * (0.84 + broad[i] * 0.3) * (1 - groove * 0.72) * mix(1, 0.6, damp);
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = bevel * 0.85 + fine[i] * 0.15;
      p.rough = mix(0.88, 0.45, damp);
    }, { normalStrength: 1.2 });
    return standard(maps, { tile, normalScale: 1 });
  });
}

// ---------- walls ----------

// Running bond at true size: 24 courses over 1.8 m gives 7.5 cm courses.
function brick({ palette = [0x8f4a35, 0x7d3f2c, 0x9c5a42, 0x6e3a2a, 0xa2654c], mortar = 0xa89f92, tile = 1.8, seed = 41, soot = 0.25, size = 1024 } = {}) {
  return once(`brick${palette}${mortar}${tile}${seed}${soot}`, () => {
    const rows = 24;
    const cols = 8;
    const broad = field(size, 3, 5, seed);
    const fine = field(size, 64, 3, seed + 1, 0.6);
    const pal = palette.map(hex);
    const m = hex(mortar);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const v = (y / size) * rows;
      const row = Math.floor(v);
      const u = (x / size) * cols + (row % 2 ? 0.5 : 0);
      const col = Math.floor(u);
      const fu = u - col;
      const fv = v - row;
      const ew = 0.055 + (fine[i] - 0.5) * 0.03;
      const eh = 0.13 + (fine[i] - 0.5) * 0.06;
      const inside = smooth(0, ew, Math.min(fu, 1 - fu)) * smooth(0, eh, Math.min(fv, 1 - fv));
      const id = hash2(col % cols, row, seed);
      const b = pal[Math.floor(id * pal.length) % pal.length];
      const shade = 0.82 + hash2(col % cols, row, seed + 2) * 0.36;
      const grime = 1 - soot * smooth(0.45, 0.8, broad[i]);
      const mott = 0.86 + fine[i] * 0.28;
      p.r = mix(m[0] * 0.9, b[0] * shade * mott, inside) * grime;
      p.g = mix(m[1] * 0.9, b[1] * shade * mott, inside) * grime;
      p.b = mix(m[2] * 0.9, b[2] * shade * mott, inside) * grime;
      p.h = inside * (0.72 + id * 0.12) + fine[i] * 0.16 * inside;
      p.rough = mix(0.96, 0.84 - fine[i] * 0.12, inside);
    }, { normalStrength: 2.4 });
    return standard(maps, { tile, normalScale: 1.1 });
  });
}

function plaster({ tint = 0xd2c6b2, tile = 2.5, seed = 51, grime = 0.35, size = 1024 } = {}) {
  return once(`plaster${tint}${tile}${seed}${grime}`, () => {
    const broad = field(size, 3, 6, seed, 0.6);
    const fine = field(size, 110, 2, seed + 1);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const dirt = grime * smooth(0.4, 0.75, broad[i]) * (0.5 + (y / size) * 0.5);
      const tone = (0.92 + fine[i] * 0.14) * (1 - dirt * 0.55);
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = fine[i] * 0.8 + broad[i] * 0.2;
      p.rough = 0.92;
    });
    return standard(maps, { tile, normalScale: 0.55 });
  });
}

function wood({ tint = 0x7a4a26, tile = 1.2, planks = 6, seed = 61, gloss = 0.5, size = 1024 } = {}) {
  return once(`wood${tint}${tile}${planks}${seed}${gloss}`, () => {
    const c = hex(tint);
    // Grain runs along x: the warp bends the growth rings into cathedral arcs, fibres and pores are long and thin.
    const warp = field(size, 2, 3, seed, 0.5, 6);
    const fibre = field(size, 10, 3, seed + 1, 0.6, 220);
    const pores = field(size, 40, 1, seed + 2, 0.5, 512);
    const RINGS = 36;
    const maps = bake(size, (x, y, p) => {
      const row = Math.floor((y / size) * planks);
      const fy = (y / size) * planks - row;
      const groove = 1 - smooth(0, 0.02, Math.min(fy, 1 - fy));
      // Each plank is cut from a different place in the same log.
      const sx = (x + Math.floor(hash2(row, 1, seed) * size)) % size;
      const sy = (y + Math.floor(hash2(row, 2, seed) * size)) % size;
      const k = sy * size + sx;
      const s = Math.sin(((sy / size) * RINGS + warp[k] * 7) * Math.PI * 2) * 0.5 + 0.5;
      const late = s * s * s;
      const pore = smooth(0.66, 0.78, pores[k]);
      const tone = (0.82 + (1 - late) * 0.2 + (hash2(row, 7, seed) - 0.5) * 0.2) * (0.86 + fibre[k] * 0.28) * (1 - pore * 0.2) * (1 - groove * 0.72);
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = (1 - groove) * 0.75 + (1 - late) * 0.05 + fibre[k] * 0.07 - pore * 0.05;
      p.rough = mix(0.72, 0.28, gloss) + late * 0.06 + pore * 0.1;
    });
    return standard(maps, { tile, normalScale: 0.6 });
  });
}

// Painted steel: scratches, chips, slight orange peel. wear 0 to 1.
function paintedMetal({ tint = 0x2c4c3b, tile = 0.8, seed = 71, wear = 0.3, size = 512 } = {}) {
  return once(`paintedMetal${tint}${tile}${seed}${wear}`, () => {
    const c = hex(tint);
    const peel = field(size, 40, 2, seed);
    const chip = field(size, 12, 4, seed + 1, 0.6);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const bare = wear * smooth(0.68, 0.72, chip[i]);
      p.r = mix(c[0], 0.42, bare);
      p.g = mix(c[1], 0.4, bare);
      p.b = mix(c[2], 0.38, bare);
      p.h = peel[i] * 0.25 - bare * 0.5;
      p.rough = mix(0.38 + peel[i] * 0.1, 0.55, bare);
      p.metal = bare;
    });
    return standard(maps, { tile, metal: true, metalness: 1, normalScale: 0.5 });
  });
}

function brushedMetal({ tint = 0xb4b6b8, tile = 0.4, seed = 81, size = 512 } = {}) {
  return once(`brushedMetal${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const r = hashRng(seed);
    const streak = new Float32Array(size);
    for (let y = 0; y < size; y++) streak[y] = r();
    const maps = bake(size, (x, y, p) => {
      const s = streak[y];
      const tone = 0.9 + s * 0.14;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = s * 0.3;
      p.rough = 0.26 + s * 0.16;
      p.metal = 1;
    });
    return standard(maps, { tile, metal: true, metalness: 1, normalScale: 0.3 });
  });
}

// ---------- vehicles ----------

// Base colour with metallic flakes under a smooth clear coat, so reflections stay crisp.
function carPaint({ color = 0xd9a400, flake = 0.5, tile = 0.15, seed = 91, size = 512 } = {}) {
  return once(`carPaint${color}${flake}${tile}${seed}`, () => {
    const flakes = bake(size, (x, y, p) => {
      p.r = p.g = p.b = 1;
      p.h = hash2(x, y, seed);
      p.rough = 0.38;
    }, { normalStrength: 0.45 });
    const material = new THREE.MeshPhysicalMaterial({
      color,
      metalness: flake,
      roughness: 0.42,
      normalMap: flakes.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      clearcoat: 1,
      clearcoatRoughness: 0.035,
      envMapIntensity: 1.25,
    });
    material.userData.tile = tile;
    return material;
  });
}

function chrome({ tint = 0xe8e8ea, roughness = 0.06 } = {}) {
  return once(`chrome${tint}${roughness}`, () => new THREE.MeshStandardMaterial({ color: tint, metalness: 1, roughness, envMapIntensity: 1.4 }));
}

function glass({ tint = 0x1a2428, opacity = 0.45, roughness = 0.03 } = {}) {
  return once(`glass${tint}${opacity}${roughness}`, () => new THREE.MeshPhysicalMaterial({ color: tint, metalness: 0, roughness, transparent: opacity < 1, opacity, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: opacity >= 1 }));
}

function plastic({ tint = 0x151515, roughness = 0.55, tile = 0.1, seed = 101, size = 256 } = {}) {
  return once(`plastic${tint}${roughness}${tile}${seed}`, () => {
    const c = hex(tint);
    const grain = field(size, 64, 2, seed);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      p.r = c[0];
      p.g = c[1];
      p.b = c[2];
      p.h = grain[i] * 0.3;
      p.rough = roughness + grain[i] * 0.08;
    });
    return standard(maps, { tile, normalScale: 0.4 });
  });
}

// Tyre: u runs around the wheel, v across the tread. Blocks and grooves come from the height.
function tyre({ tile = 1, seed = 111, size = 512 } = {}) {
  return once(`tyre${tile}${seed}`, () => {
    const fine = field(size, 90, 2, seed);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const u = x / size;
      const v = y / size;
      const across = Math.abs(v - 0.5) * 2;
      const lat = Math.abs(((u * 60 + across * 3) % 1) - 0.5) * 2;
      const rib = Math.abs(((v * 5) % 1) - 0.5) * 2;
      const wall = across >= 0.82;
      const ring = wall ? Math.sin(across * 90) * 0.5 + 0.5 : 0;
      const block = wall ? 0.9 - ring * 0.14 : smooth(0.1, 0.18, lat) * smooth(0.06, 0.14, rib);
      // Rubber is dark grey, never black: pure black loses every bit of its tread and sidewall.
      const tone = 0.17 + fine[i] * 0.04 - (1 - block) * 0.09;
      p.r = p.g = p.b = tone;
      p.h = block * 0.9 + fine[i] * 0.1;
      p.rough = 0.68 + fine[i] * 0.15;
    }, { normalStrength: 2.2 });
    return standard(maps, { tile, normalScale: 0.9, envMapIntensity: 0.55 });
  });
}

// ---------- cloth, leather, skin, hair ----------

function denim({ tint = 0x2f4a70, tile = 0.09, seed = 121, fade = 0.05, size = 512 } = {}) {
  return once(`denim${tint}${tile}${seed}${fade}`, () => {
    const c = hex(tint);
    const blotch = field(size, 4, 4, seed);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const n = 28;
      const d = ((x + y) / size) * n;
      const twill = Math.sin(d * Math.PI * 2) * 0.5 + 0.5;
      const weft = Math.sin((y / size) * n * 4 * Math.PI * 2) * 0.5 + 0.5;
      const light = 1 + fade * smooth(0.45, 0.8, blotch[i]);
      const tone = (0.72 + twill * 0.42) * light;
      p.r = c[0] * tone + twill * 0.03;
      p.g = c[1] * tone + twill * 0.03;
      p.b = c[2] * tone + twill * 0.03;
      p.h = twill * 0.7 + weft * 0.2;
      p.rough = 0.88;
    }, { normalStrength: 1.1 });
    return standard(maps, { tile, normalScale: 0.65, physical: { sheen: 0.4, sheenRoughness: 0.7, sheenColor: new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.35) } });
  });
}

function knit({ tint = 0xb33a2e, tile = 0.06, seed = 131, size = 512 } = {}) {
  return once(`knit${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const fine = field(size, 40, 2, seed);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const cells = 12;
      const u = (x / size) * cells;
      const row = Math.floor((y / size) * cells);
      const v = (y / size) * cells - row;
      const fu = (u + (row % 2 ? 0.5 : 0)) % 1;
      const loop = Math.sin(fu * Math.PI) * Math.sin(v * Math.PI);
      const tone = (0.68 + loop * 0.48) * (0.94 + fine[i] * 0.12);
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = loop;
      p.rough = 0.95;
    }, { normalStrength: 1.3 });
    return standard(maps, { tile, normalScale: 0.9, physical: { sheen: 0.6, sheenRoughness: 0.8, sheenColor: new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.4) } });
  });
}

function cotton({ tint = 0xd6d2c8, tile = 0.05, seed = 141, size = 256 } = {}) {
  return once(`cotton${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const n = 22;
      const a = Math.sin((x / size) * n * Math.PI * 2);
      const b = Math.sin((y / size) * n * Math.PI * 2);
      const weave = (a * b) * 0.5 + 0.5;
      const tone = 0.86 + weave * 0.18;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = weave;
      p.rough = 0.92;
    }, { normalStrength: 0.8 });
    return standard(maps, { tile, normalScale: 0.5, physical: { sheen: 0.5, sheenRoughness: 0.8, sheenColor: new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.4) } });
  });
}

function nylon({ tint = 0x234b6e, tile = 0.08, seed = 151, size = 256 } = {}) {
  return once(`nylon${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const n = 26;
      const a = Math.abs(((x / size) * n) % 1 - 0.5) * 2;
      const b = Math.abs(((y / size) * n) % 1 - 0.5) * 2;
      const rip = Math.max(smooth(0.86, 0.96, a), smooth(0.86, 0.96, b));
      const tone = 0.94 + rip * 0.12;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = rip;
      p.rough = 0.42;
    }, { normalStrength: 0.5 });
    return standard(maps, { tile, normalScale: 0.4 });
  });
}

function leather({ tint = 0x4a2a18, tile = 0.12, seed = 161, size = 512 } = {}) {
  return once(`leather${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const coarse = field(size, 34, 3, seed, 0.6);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const crease = 1 - Math.abs(coarse[i] - 0.5) * 2;
      const pit = smooth(0.82, 0.96, crease);
      const tone = 0.92 + coarse[i] * 0.2 - pit * 0.28;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = 1 - pit;
      p.rough = 0.42 + pit * 0.3;
    }, { normalStrength: 0.9 });
    return standard(maps, { tile, normalScale: 0.6 });
  });
}

// Warm subsurface look: a slight red sheen in the falloff, soft broad highlights, fine pores.
function skin({ tint = 0xd9a07f, tile = 0.1, seed = 171, size = 256 } = {}) {
  return once(`skin${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const pores = field(size, 70, 2, seed);
    const blotch = field(size, 6, 3, seed + 1);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const flush = smooth(0.45, 0.8, blotch[i]) * 0.06;
      p.r = c[0] * (0.97 + blotch[i] * 0.06) + flush;
      p.g = c[1] * (0.97 + blotch[i] * 0.04);
      p.b = c[2] * (0.97 + blotch[i] * 0.04);
      p.h = pores[i] * 0.35;
      p.rough = 0.48 + pores[i] * 0.14;
    }, { normalStrength: 0.35 });
    return standard(maps, { tile, normalScale: 0.3, physical: { sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xff7d5c), specularIntensity: 0.55 } });
  });
}

function hair({ tint = 0x2a1a10, tile = 0.05, seed = 181, size = 256 } = {}) {
  return once(`hair${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const r = hashRng(seed);
    const strand = new Float32Array(size);
    for (let x = 0; x < size; x++) strand[x] = r();
    const maps = bake(size, (x, y, p) => {
      const s = strand[x];
      const tone = 0.62 + s * 0.68;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = s;
      p.rough = 0.38 + s * 0.2;
    }, { normalStrength: 1.2 });
    return standard(maps, { tile, normalScale: 0.8 });
  });
}

function rubberBall({ tint = 0xc8281e, tile = 0.08, seed = 191, size = 256 } = {}) {
  return once(`rubber${tint}${tile}${seed}`, () => {
    const c = hex(tint);
    const pebble = field(size, 60, 2, seed, 0.4);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      p.r = c[0] * (0.92 + pebble[i] * 0.14);
      p.g = c[1] * (0.92 + pebble[i] * 0.14);
      p.b = c[2] * (0.92 + pebble[i] * 0.14);
      p.h = pebble[i];
      p.rough = 0.42 + pebble[i] * 0.16;
    }, { normalStrength: 0.8 });
    return standard(maps, { tile, normalScale: 0.5 });
  });
}

function leafy({ tint = 0x4c6e2c, seed = 201 } = {}) {
  return once(`leafy${tint}${seed}`, () => new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, side: THREE.DoubleSide }));
}

// A pointed leaf with a crease down the middle. Square cards read as confetti against the sky.
export function leafGeometry(length = 0.15, width = 0.085) {
  const l = length / 2;
  const w = width / 2;
  const fold = w * 0.3;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-l, 0, 0, -l * 0.25, w, fold, l * 0.3, w * 0.8, fold, l, 0, 0, l * 0.3, -w * 0.8, fold, -l * 0.25, -w, fold, 0, 0, 0], 3));
  g.setIndex([6, 0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0]);
  g.computeVertexNormals();
  return g;
}

// Texture sizes at full quality. setTextureScale(0.5) quarters the baking time for look tests and
// revisions: every render worker bakes every surface when it starts, so this is most of the wait.
// ---------- nature ----------

// Fresh snow: soft wind drifts and fine grain. Bright but never pure white, so highlights keep detail.
function snow({ tint = 0xeef2f8, tile = 3, seed = 301, size = 1024 } = {}) {
  return once(`snow${tint}${tile}${seed}`, () => {
    const drift = field(size, 3, 4, seed, 0.5);
    const wind = field(size, 4, 3, seed + 1, 0.5, 14);
    const grain = field(size, 160, 2, seed + 2, 0.6);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const tone = 0.9 + drift[i] * 0.08 + grain[i] * 0.04;
      // Hollows lean blue: only the sky reaches into them.
      const hollow = 1 - smooth(0.3, 0.6, drift[i]);
      p.r = c[0] * tone * (1 - hollow * 0.05);
      p.g = c[1] * tone * (1 - hollow * 0.025);
      p.b = c[2] * tone;
      p.h = drift[i] * 0.6 + wind[i] * 0.3 + grain[i] * 0.12;
      p.rough = 0.82 + grain[i] * 0.12;
    }, { normalStrength: 0.7 });
    return standard(maps, { tile, normalScale: 0.5 });
  });
}

// Sea or lake ice: bare glossy patches between wind-packed snow. snow: 0 bare ice to 1 mostly covered.
// Only the bare patches are smooth enough to mirror (see film.mirrorFloor).
function ice({ tint = 0xa9cde0, snow: cover = 0.5, tile = 6, seed = 311, size = 1024 } = {}) {
  return once(`ice${tint}${cover}${tile}${seed}`, () => {
    const broad = field(size, 4, 5, seed, 0.55);
    const drift = field(size, 3, 4, seed + 1, 0.5, 10);
    const fine = field(size, 110, 2, seed + 2, 0.6);
    const deep = field(size, 6, 3, seed + 3);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const lie = smooth(0.56 - cover * 0.22, 0.66 - cover * 0.22, broad[i] * 0.55 + drift[i] * 0.45);
      const tone = 0.7 + deep[i] * 0.3;
      const white = 0.88 + fine[i] * 0.1;
      p.r = mix(c[0] * tone, 0.92 * white, lie);
      p.g = mix(c[1] * tone, 0.945 * white, lie);
      p.b = mix(c[2] * tone, 0.975 * white, lie);
      p.h = lie * 0.6 + fine[i] * 0.25 * lie;
      p.rough = mix(0.14 + fine[i] * 0.08, 0.9, lie);
    }, { normalStrength: 0.7 });
    return standard(maps, { tile, normalScale: 0.5 });
  });
}

// Open water: a long swell with fine ripples, dark and glossy. chop: 0.5 calm lake to 2 rough sea.
// Water is mostly reflection, so its look comes from the sky and from film.mirrorFloor.
function water({ tint = 0x0e3a4c, tile = 4, seed = 321, chop = 1, size = 512 } = {}) {
  return once(`water${tint}${tile}${seed}${chop}`, () => {
    const swell = field(size, 3, 4, seed, 0.6, 7);
    const ripple = field(size, 22, 3, seed + 1, 0.6);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const tone = 0.8 + swell[i] * 0.4;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = swell[i] * 0.7 + ripple[i] * 0.3;
      p.rough = 0.05 + ripple[i] * 0.06;
    }, { normalStrength: 1.3 * chop });
    return standard(maps, { tile, normalScale: 0.6, envMapIntensity: 1.5 });
  });
}

// Dry sand with wind ripples about 10 cm apart. ripples: 0 smooth beach to 1 dune.
function sand({ tint = 0xd8bd8c, tile = 2.5, seed = 331, ripples = 0.6, size = 1024 } = {}) {
  return once(`sand${tint}${tile}${seed}${ripples}`, () => {
    const broad = field(size, 3, 4, seed);
    const warp = field(size, 5, 3, seed + 1);
    const grain = field(size, 300, 2, seed + 2, 0.7);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      // Crests run across the wind; a slow warp keeps them from looking ruled. 26 whole waves per tile, so it repeats cleanly.
      const wave = 0.5 + 0.5 * Math.sin(((y / size) * 26 + warp[i] * 2.4 + broad[i] * 1.2) * Math.PI * 2);
      const crest = wave * wave * (3 - 2 * wave);
      const g = grain[i] + (hash2(x, y, seed) - 0.5) * 0.25;
      const tone = 0.86 + broad[i] * 0.12 + (g - 0.5) * 0.08 + (crest - 0.5) * 0.05 * ripples;
      p.r = c[0] * tone;
      p.g = c[1] * tone;
      p.b = c[2] * tone;
      p.h = crest * 0.55 * ripples + broad[i] * 0.3 + g * 0.08;
      p.rough = 0.9 + (g - 0.5) * 0.08;
    }, { normalStrength: 0.8 });
    return standard(maps, { tile, normalScale: 0.6 });
  });
}

// Mown grass from standing height: blade streaks, clumps and worn patches. dry: 0 lush to 1 straw.
// It is ground cover, not blades. For a shot at ground level, plant tufts of real geometry on top of it.
function grass({ tint = 0x4c7030, tile = 2, seed = 341, dry = 0.15, size = 1024 } = {}) {
  return once(`grass${tint}${tile}${seed}${dry}`, () => {
    const patch = field(size, 3, 4, seed, 0.55);
    const sunny = field(size, 5, 3, seed + 4, 0.5);
    const clump = field(size, 26, 3, seed + 1, 0.6);
    const bladesA = field(size, 220, 2, seed + 2, 0.6, 60);
    const bladesB = field(size, 70, 2, seed + 3, 0.6, 240);
    const c = hex(tint);
    const straw = hex(0xa89a56);
    const fresh = hex(0x86a044);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const blade = bladesA[i] * 0.55 + bladesB[i] * 0.45;
      const worn = dry * smooth(0.4, 0.75, patch[i] * 0.7 + clump[i] * 0.3 + dry * 0.25);
      const young = smooth(0.45, 0.8, sunny[i] * 0.6 + blade * 0.4) * 0.45;
      const tone = 0.46 + clump[i] * 0.34 + blade * 0.62 + (hash2(x, y, seed) - 0.5) * 0.12;
      p.r = mix(mix(c[0], fresh[0], young), straw[0], worn) * tone;
      p.g = mix(mix(c[1], fresh[1], young), straw[1], worn) * tone;
      p.b = mix(mix(c[2], fresh[2], young), straw[2], worn) * tone;
      p.h = blade * 0.7 + clump[i] * 0.3;
      p.rough = 0.78 + blade * 0.14;
    }, { normalStrength: 1.1 });
    return standard(maps, { tile, normalScale: 0.8 });
  });
}

// Weathered stone: colour drift, creases and chipped facets. strata: 0 massive boulder to 1 layered cliff.
function rock({ tint = 0x7f7a72, tile = 2, seed = 351, strata = 0.4, size = 1024 } = {}) {
  return once(`rock${tint}${tile}${seed}${strata}`, () => {
    const broad = field(size, 2, 5, seed, 0.6);
    const mid = field(size, 9, 4, seed + 1, 0.55);
    const small = field(size, 34, 3, seed + 4, 0.55);
    const fine = field(size, 120, 2, seed + 2, 0.6);
    const layer = field(size, 2, 3, seed + 3, 0.5, 18);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      // Ridged noise creases the face without the worm look a threshold gives.
      const crease = 1 - Math.abs(mid[i] * 2 - 1);
      const chip = 1 - Math.abs(small[i] * 2 - 1);
      const bed = (layer[i] - 0.5) * strata;
      const tone = 0.64 + broad[i] * 0.32 + (crease - 0.5) * 0.2 + (chip - 0.5) * 0.16 + bed * 0.25 + (fine[i] - 0.5) * 0.12;
      const warm = (mid[i] - 0.5) * 0.08;
      p.r = c[0] * tone * (1 + warm);
      p.g = c[1] * tone;
      p.b = c[2] * tone * (1 - warm);
      p.h = broad[i] * 0.4 + crease * 0.3 + chip * 0.25 + layer[i] * strata * 0.4 + fine[i] * 0.1;
      p.rough = 0.84 + fine[i] * 0.12;
    }, { normalStrength: 1.3 });
    return standard(maps, { tile, normalScale: 0.9 });
  });
}

// Bare earth: clods and small stones, darker where damp. wet: 0 dry to 1 mud.
function soil({ tint = 0x6a5038, tile = 2, seed = 361, wet = 0, size = 1024 } = {}) {
  return once(`soil${tint}${tile}${seed}${wet}`, () => {
    const broad = field(size, 3, 5, seed, 0.55);
    const clod = field(size, 36, 3, seed + 1, 0.6);
    const fine = field(size, 200, 2, seed + 2, 0.7);
    const stones = speckle(size, 14, 0.3, size * 0.004, size * 0.012, seed + 3);
    const c = hex(tint);
    const maps = bake(size, (x, y, p) => {
      const i = y * size + x;
      const damp = wet * smooth(0.3, 0.65, broad[i] + 0.15);
      const stone = stones[i] * 0.85;
      const tone = (0.7 + broad[i] * 0.3 + (clod[i] - 0.5) * 0.3 + (fine[i] - 0.5) * 0.14) * mix(1, 0.6, damp);
      const grey = 0.34 + fine[i] * 0.12;
      p.r = mix(c[0] * tone, grey, stone);
      p.g = mix(c[1] * tone, grey * 0.98, stone);
      p.b = mix(c[2] * tone, grey * 0.94, stone);
      p.h = clod[i] * 0.6 + broad[i] * 0.2 + fine[i] * 0.15 + stone * 0.4;
      p.rough = mix(0.94, 0.5, damp) - stone * 0.1;
    });
    return standard(maps, { tile, normalScale: 0.8 });
  });
}

// A surface of your own is written the same way as the ones above: fields in, `bake`, then `standard`.
export { field, speckle, bake, standard, hex };

const BASE_SIZE = { snow: 1024, ice: 1024, water: 512, sand: 1024, grass: 1024, rock: 1024, soil: 1024, asphalt: 1024, concrete: 1024, pavers: 1024, brick: 1024, plaster: 1024, wood: 1024, paintedMetal: 512, brushedMetal: 512, carPaint: 512, plastic: 256, tyre: 512, denim: 512, knit: 512, cotton: 256, nylon: 256, leather: 512, skin: 256, hair: 256, rubberBall: 256 };
let textureScale = 1;
export function setTextureScale(scale) {
  textureScale = scale;
}
const sized = (name, fn) => (options = {}) => fn(BASE_SIZE[name] ? { ...options, size: options.size ?? Math.round(BASE_SIZE[name] * textureScale) } : options);

export const M = Object.fromEntries(Object.entries({ asphalt, concrete, pavers, brick, plaster, wood, paintedMetal, brushedMetal, carPaint, chrome, glass, plastic, tyre, denim, knit, cotton, nylon, leather, skin, hair, rubberBall, leafy, snow, ice, water, sand, grass, rock, soil }).map(([name, fn]) => [name, sized(name, fn)]));

// ---------- mapping ----------

// World-scale box projection: each face takes the two axes it lies along, in metres over `tile`.
// Hard edges keep their own projection, so bricks never smear round a corner.
export function boxUV(geometry, tile = 1, offset = [0, 0, 0]) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.copy(b).sub(a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k) + offset[0];
      const y = pos.getY(i + k) + offset[1];
      const z = pos.getZ(i + k) + offset[2];
      let u;
      let v;
      if (ax >= ay && ax >= az) {
        u = z;
        v = y;
      } else if (ay >= az) {
        u = x;
        v = z;
      } else {
        u = x;
        v = y;
      }
      uv[(i + k) * 2] = u / tile;
      uv[(i + k) * 2 + 1] = v / tile;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

// A mesh with its material at true scale. Uses the material's own `tile`.
export function skinned(geometry, material, { offset, tile, shadow = true } = {}) {
  const mesh = new THREE.Mesh(boxUV(geometry, tile ?? material.userData.tile ?? 1, offset), material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}
