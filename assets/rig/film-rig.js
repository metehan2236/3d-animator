// film-rig.js: deterministic cinematography rig for Three.js inside HyperFrames.
//
// Core invariant: everything visible is a pure function of time. The rig renders
// several sub-frames per output frame (real motion blur + lens depth of field +
// anti-aliasing), so any update code that accumulates state between calls breaks.
//
// Requires an importmap that maps "three" and "three/addons/" to the same version.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// A soft-light sample should light surfaces, not draw a highlight of its own: averaged over the
// sub-frames, those highlights show up as a grid of dots on anything glossy. Lights marked with
// this shadow radius add only diffuse light. PCF soft shadows ignore the radius, so it is free.
export const DIFFUSE_ONLY = 7;
{
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const call = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  const start = chunk.indexOf("NUM_DIR_LIGHTS > 0");
  const at = chunk.indexOf(call, start);
  if (start < 0 || at < 0) {
    console.warn("film-rig: could not patch directional lights; glossy surfaces may show dotted highlights");
  } else {
    THREE.ShaderChunk.lights_fragment_begin =
      chunk.slice(0, at) +
      `{
        vec3 keepSpec = reflectedLight.directSpecular;
        #ifdef USE_CLEARCOAT
        vec3 keepCoat = clearcoatSpecularDirect;
        #endif
        #ifdef USE_SHEEN
        vec3 keepSheen = sheenSpecularDirect;
        #endif
        ${call}
        #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
        if ( directionalLightShadow.shadowRadius == ${DIFFUSE_ONLY.toFixed(1)} ) {
          reflectedLight.directSpecular = keepSpec;
          #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect = keepCoat;
          #endif
          #ifdef USE_SHEEN
          sheenSpecularDirect = keepSheen;
          #endif
        }
        #endif
      }` +
      chunk.slice(at + call.length);
  }
}

// ---------- time helpers ----------

export const clamp01 = (x) => Math.min(1, Math.max(0, x));

export const EASE = {
  linear: (u) => u,
  inOutSine: (u) => 0.5 - 0.5 * Math.cos(Math.PI * u),
  inCubic: (u) => u * u * u,
  outCubic: (u) => 1 - (1 - u) ** 3,
  inOutCubic: (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
  inOutQuint: (u) => (u < 0.5 ? 16 * u ** 5 : 1 - (-2 * u + 2) ** 5 / 2),
  outExpo: (u) => (u >= 1 ? 1 : 1 - 2 ** (-10 * u)),
  inExpo: (u) => (u <= 0 ? 0 : 2 ** (10 * u - 10)),
  outBack: (u) => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2,
};

// track([[t, value, easeName?], ...]) returns f(t). The ease applies to the segment
// arriving at that key. Values are numbers or equal-length arrays.
export function track(keys) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1, ease] = keys[i];
      if (t <= t1) {
        const [t0, v0] = keys[i - 1];
        const e = (EASE[ease] || EASE.inOutCubic)((t - t0) / (t1 - t0));
        return Array.isArray(v0) ? v0.map((a, n) => a + (v1[n] - a) * e) : v0 + (v1 - v0) * e;
      }
    }
    return keys[keys.length - 1][1];
  };
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let z = a;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

const hash1 = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

// Smooth value noise in [-1, 1]. Same input, same output, on every render.
export function noise1(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return (hash1(i + seed * 57.3) * (1 - u) + hash1(i + 1 + seed * 57.3) * u) * 2 - 1;
}

// ---------- geometry and material helpers ----------

export function rbox(w, h, d, r, material, segments = 4) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, Math.min(r, w / 2, h / 2, d / 2)), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function canvasTexture(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Roughness variation: the cheapest way to stop a surface looking like CG plastic.
export function speckleMap(seed = 1, { size = 512, base = 0.55, spread = 0.2 } = {}) {
  const r = rng(seed);
  return canvasTexture(size, size, (g, w, h) => {
    g.fillStyle = `rgb(${base * 255},${base * 255},${base * 255})`;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = (base + (r() - 0.5) * spread * 2) * 255;
      g.fillStyle = `rgba(${v},${v},${v},0.35)`;
      const s = 1 + r() * 7;
      g.fillRect(r() * w, r() * h, s, s * (0.3 + r()));
    }
  }, { srgb: false });
}

export function woodMaterial(seed = 1, { color = [84, 44, 26], streak = [46, 22, 12], repeat = [1, 1] } = {}) {
  const r = rng(seed);
  const draw = (g, w, h, dark, light, alpha) => {
    g.fillStyle = `rgb(${light})`;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const y = r() * h;
      g.strokeStyle = `rgba(${dark},${alpha * (0.2 + r() * 0.8)})`;
      g.lineWidth = 0.6 + r() * 3.5;
      g.beginPath();
      g.moveTo(0, y);
      const wob = 3 + r() * 12;
      for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * 0.006 + i) * wob);
      g.stroke();
    }
  };
  const map = canvasTexture(1024, 1024, (g, w, h) => draw(g, w, h, streak.join(","), color.join(","), 0.3));
  const roughnessMap = canvasTexture(1024, 1024, (g, w, h) => draw(g, w, h, "90,90,90", "165,165,165", 0.5), { srgb: false });
  map.repeat.set(...repeat);
  roughnessMap.repeat.set(...repeat);
  return new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0 });
}

// ---------- look passes ----------

const FS_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    exposure: { value: 1 },
    saturation: { value: 1 },
    contrast: { value: 1 },
    shadowTint: { value: new THREE.Color(1, 1, 1) },
    midTint: { value: new THREE.Color(1, 1, 1) },
    highlightTint: { value: new THREE.Color(1, 1, 1) },
    blackPoint: { value: 0 },
    lift: { value: 0 },
    flash: { value: 0 },
  },
  vertexShader: FS_VERT,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float exposure, saturation, contrast, flash, blackPoint, lift;
    uniform vec3 shadowTint, midTint, highlightTint; varying vec2 vUv;
    void main(){
      vec3 c = max(texture2D(tDiffuse, vUv).rgb * exposure - blackPoint, 0.0);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      float ws = 1.0 - smoothstep(0.0, 0.16, l);
      float wh = smoothstep(0.55, 1.7, l);
      c *= shadowTint * ws + midTint * max(1.0 - ws - wh, 0.0) + highlightTint * wh;
      c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(contrast));
      gl_FragColor = vec4(c + flash + lift * vec3(1.0, 0.72, 0.5), 1.0);
    }`,
};

const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    frame: { value: 0 },
    res: { value: new THREE.Vector2(1, 1) },
    grain: { value: 0.04 },
    vignette: { value: 0.3 },
    aberration: { value: 0.0012 },
    fade: { value: 0 },
    invert: { value: 0 },
    stylize: { value: 0 },
  },
  vertexShader: FS_VERT,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float frame, grain, vignette, aberration, fade, invert, stylize;
    uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float luma(vec2 uv){ return dot(texture2D(tDiffuse, uv).rgb, vec3(0.3333)); }
    void main(){
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 o = d * aberration * (0.4 + r2 * 4.0);
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      // Stutter styles for glitch cuts: 1 blue negative, 2 edge lines, 3 pale wash, 4 red tone.
      if (stylize > 0.5) {
        float l = dot(c, vec3(0.3333));
        if (stylize < 1.5) {
          c = mix(vec3(0.0, 0.14, 0.82), vec3(0.74, 0.95, 1.0), 1.0 - l);
        } else if (stylize < 2.5) {
          vec2 px = 1.5 / res;
          vec2 e = vec2(luma(vUv + vec2(px.x, 0.0)) - luma(vUv - vec2(px.x, 0.0)), luma(vUv + vec2(0.0, px.y)) - luma(vUv - vec2(0.0, px.y)));
          c = vec3(0.86, 0.95, 1.0) * smoothstep(0.05, 0.12, length(e));
        } else if (stylize < 3.5) {
          c = mix(c, vec3(0.72, 0.85, 0.95), 0.84);
        } else {
          c = mix(vec3(0.62, 0.0, 0.03), vec3(1.0, 0.9, 0.82), smoothstep(0.08, 0.8, l));
        }
      }
      c *= 1.0 - vignette * smoothstep(0.05, 0.55, r2);
      vec2 g = floor(vUv * res) + mod(frame, 97.0) * vec2(3.17, 5.31);
      float n = hash(g) + hash(g + 7.3) - 1.0;
      float l = dot(c, vec3(0.3333));
      c += n * grain * (1.0 - 0.6 * l);
      c = mix(c, 1.0 - c, invert);
      gl_FragColor = vec4(c * (1.0 - fade), 1.0);
    }`,
};

// ---------- the film ----------

export function createFilm({
  canvas,
  width,
  height,
  fps = 30,
  samples = 8,
  shutter = 0.5,
  background = 0x000000,
  environment = 0.2,
  bloom = { strength: 0.35, radius: 0.6, threshold: 1.0 },
  toneMapping = THREE.ACESFilmicToneMapping,
}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = toneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = environment;

  const camera = new THREE.PerspectiveCamera(35, width / height, 0.01, 60);
  camera.filmGauge = 35;

  let shots = [];
  // Every module of a film can register its own motion: the callbacks run in the order they were added.
  const updateFns = [];
  const frameFns = [];
  const ticks = [];
  const lensHooks = [];
  const screens = [];

  const toVec = (p) => new THREE.Vector3(...p);
  const makePath = (pts) => {
    const v = pts.map(toVec);
    if (v.length === 1) return () => v[0];
    if (v.length === 2) return (e) => new THREE.Vector3().lerpVectors(v[0], v[1], e);
    const curve = new THREE.CatmullRomCurve3(v, false, "centripetal");
    return (e) => curve.getPoint(e);
  };
  const scalar = (x) => (Array.isArray(x) ? (e) => x[0] + (x[1] - x[0]) * e : () => x);

  // Shot: { at, pos: [p0, p1, ...], look: [p0, p1, ...], lens: mm | [from, to], fstop,
  //         focus?: m | [from, to] (defaults to the look point), ease?, shake?, roll?: deg | [from, to] }
  function setShots(list) {
    shots = list.map((s, i) => ({
      ...s,
      end: i + 1 < list.length ? list[i + 1].at : Infinity,
      posAt: s.pos ? makePath(s.pos) : null,
      lookAt: s.look ? makePath(s.look) : null,
      lensAt: scalar(s.lens ?? 35),
      rollAt: scalar(s.roll ?? 0),
      focusAt: s.focus === undefined ? null : scalar(s.focus),
      easeFn: EASE[s.ease] || EASE.inOutSine,
    }));
  }
  // A fixed view from straight above: check paths, spacing and collisions before filming.
  // `height` also sets how much ground is seen: about 0.9 x height across at the default lens.
  function overhead({ center = [0, 0, 0], height = 20, lens = 40 } = {}) {
    setShots([{ at: 0, pos: [[center[0], center[1] + height, center[2] + height * 0.002]], look: [center], lens, fstop: 22, shake: 0 }]);
  }

  // Six one-second views of a model: front, front three-quarter, side, back three-quarter, back, top.
  // The subject faces +Z. Call it last in scene.js (it replaces the shot list), snapshot at
  // 0.5, 1.5, ... 5.5, look at every view, then remove the call.
  function turnaround({ center = [0, 0, 0], radius = 1.5, height = 0.25, lens = 50, step = 1 } = {}) {
    const [cx, cy, cz] = center;
    const views = [0, 45, 90, 135, 180].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return [cx + Math.sin(a) * radius, cy + height * radius, cz + Math.cos(a) * radius];
    });
    views.push([cx, cy + radius, cz + radius * 0.002]);
    setShots(views.map((pos, i) => ({ at: i * step, pos: [pos], look: [center], lens, fstop: 22, shake: 0 })));
  }

  // One unbroken camera: each key is where the camera arrives at time t. `ease` shapes the
  // move into that key, so a long ease is a glide and "inOutQuint" over 0.4 s is a whip.
  function setKeys(keys) {
    setShots(keys.slice(0, -1).map((k, i) => {
      const n = keys[i + 1];
      return {
        at: k.t,
        dur: n.t - k.t,
        pos: [k.pos, n.pos],
        look: [k.look, n.look],
        lens: [k.lens, n.lens],
        fstop: n.fstop ?? k.fstop,
        focus: k.focus !== undefined && n.focus !== undefined ? [k.focus, n.focus] : undefined,
        focusOn: n.focusOn,
        ease: n.ease,
        shake: n.shake ?? 0.001,
        roll: [k.roll ?? 0, n.roll ?? 0],
      };
    }));
  }

  const shotAt = (t) => {
    let found = shots[0];
    for (const s of shots) if (t + 1e-4 >= s.at) found = s;
    return found;
  };

  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const lens = { fstop: 2.8, focus: 1, mm: 35 };
  const focusPoint = new THREE.Vector3();

  function poseCamera(shot, t) {
    // A tracking shot asks where to be at time t: track(t) returns { pos, look, lens, fstop, focus, roll }.
    // Follow a moving subject this way, so the camera can never drift off it.
    if (shot.track) {
      const c = shot.track(t);
      const pos = new THREE.Vector3(...c.pos);
      const look = new THREE.Vector3(...c.look);
      const shake = c.shake ?? shot.shake ?? 0;
      if (shake) {
        pos.x += noise1(t * 1.3, 1) * shake;
        pos.y += noise1(t * 1.7, 2) * shake;
        look.x += noise1(t * 0.9, 3) * shake * 0.6;
        look.y += noise1(t * 1.1, 4) * shake * 0.6;
      }
      lens.mm = c.lens ?? shot.lensAt(0);
      lens.fstop = c.fstop ?? shot.fstop ?? 5.6;
      camera.setFocalLength(lens.mm);
      camera.position.copy(pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      camera.rotateZ(THREE.MathUtils.degToRad(c.roll ?? 0));
      camera.updateMatrixWorld(true);
      lens.focus = c.focus ?? pos.distanceTo(look);
      return;
    }
    const span = shot.dur ?? (Number.isFinite(shot.end) ? shot.end - shot.at : 1);
    const e = shot.easeFn(clamp01((t - shot.at) / span));
    const pos = shot.posAt(e).clone();
    const look = shot.lookAt(e).clone();
    const shake = shot.shake ?? 0;
    if (shake) {
      pos.x += noise1(t * 1.3, 1) * shake;
      pos.y += noise1(t * 1.7, 2) * shake;
      look.x += noise1(t * 0.9, 3) * shake * 0.6;
      look.y += noise1(t * 1.1, 4) * shake * 0.6;
    }
    lens.mm = shot.lensAt(e);
    lens.fstop = shot.fstop ?? 5.6;
    camera.setFocalLength(lens.mm);
    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    camera.rotateZ(THREE.MathUtils.degToRad(shot.rollAt(e)));
    camera.updateMatrixWorld(true);
    // focusOn tracks a point as the camera moves. Use it for anything closer than the look
    // point, such as a badge or label: a fixed distance goes soft as soon as either one moves.
    if (shot.focusOn) lens.focus = pos.distanceTo(focusPoint.set(...shot.focusOn));
    else lens.focus = shot.focusAt ? shot.focusAt(e) : pos.distanceTo(look);
  }

  // Thin-lens model: move the camera across the aperture and shear the projection so
  // the focal plane stays put. Scene units must be real metres for this to read right.
  function applyAperture(i, n, frameAngle) {
    if (n <= 1) return;
    const radius = lens.mm / 1000 / (2 * lens.fstop);
    const angle = i * 2.399963 + frameAngle;
    const rad = Math.sqrt((i + 0.5) / n) * radius;
    const dx = Math.cos(angle) * rad;
    const dy = Math.sin(angle) * rad;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, dx).addScaledVector(up, dy);
    camera.updateMatrixWorld(true);
    const P = camera.projectionMatrix.elements;
    const jx = ((hash1(i + 11.3) - 0.5) * 2) / width;
    const jy = ((hash1(i + 29.7) - 0.5) * 2) / height;
    P[8] = (-P[0] * dx) / lens.focus + jx;
    P[9] = (-P[5] * dy) / lens.focus + jy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  const sceneRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: samples >= 6 ? 0 : 4,
  });
  const blendMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: sceneRT.texture }, w: { value: 1 } },
    vertexShader: FS_VERT,
    fragmentShader: "uniform sampler2D t; uniform float w; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, w); }",
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const quad = new FullScreenQuad(blendMat);

  // Hooks that vary a light on every sub-frame. Averaged, they give true soft shadows.
  const sampleHooks = [];

  // ---------- planar mirror, for wet ground and water ----------
  const mirrors = { list: [], skip: [], rt: null, camera: null, matrix: new THREE.Matrix4(), height: 0 };
  const mirrorView = new THREE.Vector3();
  const mirrorTarget = new THREE.Vector3();
  const mirrorForward = new THREE.Vector3();
  const mirrorUp = new THREE.Vector3();
  const MIRROR_BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  function renderMirror(r) {
    if (!mirrors.list.length) return;
    const h = mirrors.height;
    camera.getWorldPosition(mirrorView);
    camera.getWorldDirection(mirrorForward);
    mirrorUp.setFromMatrixColumn(camera.matrixWorld, 1);
    mirrorTarget.copy(mirrorView).add(mirrorForward);
    const v = mirrors.camera;
    v.position.set(mirrorView.x, 2 * h - mirrorView.y, mirrorView.z);
    v.up.set(mirrorUp.x, -mirrorUp.y, mirrorUp.z);
    v.lookAt(mirrorTarget.x, 2 * h - mirrorTarget.y, mirrorTarget.z);
    v.fov = camera.fov;
    v.aspect = camera.aspect;
    v.near = camera.near;
    v.far = camera.far;
    v.updateProjectionMatrix();
    v.updateMatrixWorld(true);
    mirrors.matrix.copy(MIRROR_BIAS).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // The mirror is drawn once per frame, so things that exist one subframe at a time stay out of it.
    const hidden = [...mirrors.list, ...mirrors.skip].filter((m) => m.visible);
    for (const m of hidden) m.visible = false;
    const planes = r.clippingPlanes;
    r.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -h)];
    const prevTarget = r.getRenderTarget();
    r.setRenderTarget(mirrors.rt);
    r.clear();
    r.render(scene, v);
    r.setRenderTarget(prevTarget);
    r.clippingPlanes = planes;
    for (const m of hidden) m.visible = true;
  }

  // Add real reflections to a flat ground mesh. Smooth areas of its roughness map reflect
  // sharply and rough ones blur, so a puddle in the texture behaves like water by itself.
  function mirrorFloor(mesh, { height: planeY = 0, strength = 1, resolution = 0.5 } = {}) {
    if (!mirrors.rt) {
      mirrors.rt = new THREE.WebGLRenderTarget(Math.round(width * resolution), Math.round(height * resolution), {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      });
      mirrors.camera = new THREE.PerspectiveCamera();
      mirrors.height = planeY;
    }
    mirrors.list.push(mesh);
    const material = mesh.material;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMirrorTex = { value: mirrors.rt.texture };
      shader.uniforms.uMirrorMat = { value: mirrors.matrix };
      shader.uniforms.uMirrorAmount = { value: strength };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 uMirrorMat; varying vec4 vMirror;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvMirror = uMirrorMat * modelMatrix * vec4(transformed, 1.0);");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uMirrorTex; uniform float uMirrorAmount; varying vec4 vMirror;")
        .replace(
          "#include <opaque_fragment>",
          `{
            vec3 mN = normalize(normal);
            vec3 mV = normalize(vViewPosition);
            float mF = 0.04 + 0.96 * pow(1.0 - clamp(dot(mN, mV), 0.0, 1.0), 5.0);
            float mWet = smoothstep(0.62, 0.06, roughnessFactor);
            vec2 mUv = vMirror.xy / vMirror.w + mN.xy * 0.012 * roughnessFactor;
            vec3 mCol = textureLod(uMirrorTex, mUv, roughnessFactor * 6.0).rgb;
            outgoingLight = mix(outgoingLight, mCol, clamp(mWet * (mF + 0.28) * uMirrorAmount, 0.0, 0.92));
          }
          #include <opaque_fragment>`,
        );
    };
    material.needsUpdate = true;
    return mesh;
  }

  // ---------- natural light ----------
  const r2 = (i, offset = 0) => {
    const g = 1.32471795724;
    return [(0.5 + i / g + offset) % 1, (0.5 + i / (g * g) + offset * 1.7) % 1];
  };

  // A shadowed light that moves over the sky each sub-frame. Averaged over the sub-frames this
  // gives real sky light: soft shadows and contact darkening under cars and in every corner.
  // It needs 16 or more `samples`; at 1 it reads as a single hard light.
  function skyDome({ zenith = 0x7fa8e0, horizon = 0xffc89a, intensity = 1.6, center = [0, 0, 0], radius = 30, mapSize = 2048, minElevation = 0.14 } = {}) {
    const light = new THREE.DirectionalLight(0xffffff, intensity);
    light.castShadow = true;
    light.shadow.mapSize.set(mapSize, mapSize);
    Object.assign(light.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: Math.min(0.5, radius * 0.1), far: radius * 5 });
    // Bias follows the shadow texel, so a tabletop subject keeps its contact shadow as a street does.
    const fine = Math.min(1, radius / 30);
    light.shadow.bias = -0.0006 * fine;
    light.shadow.normalBias = 0.03 * fine;
    light.shadow.radius = DIFFUSE_ONLY;
    const zen = new THREE.Color(zenith);
    const hor = new THREE.Color(horizon);
    const c = new THREE.Vector3(...center);
    light.target.position.copy(c);
    scene.add(light, light.target);
    sampleHooks.push((i) => {
      const [u, v] = r2(i, 0.37);
      const sinEl = minElevation + (1 - minElevation) * u;
      const cosEl = Math.sqrt(1 - sinEl * sinEl);
      const phi = v * Math.PI * 2;
      light.position.set(c.x + cosEl * Math.cos(phi) * radius * 2, c.y + sinEl * radius * 2, c.z + cosEl * Math.sin(phi) * radius * 2);
      light.color.copy(hor).lerp(zen, Math.sqrt(sinEl));
    });
    return light;
  }

  // Sun or lamp with a real size. The sub-frames spread its shadow edge by distance from the caster.
  // Its highlight comes from the sun in the sky or environment, so give that a bright disc.
  function softLight(light, size = 0.4) {
    if (light.isDirectionalLight && light.castShadow) light.shadow.radius = DIFFUSE_ONLY;
    const home = light.position.clone();
    sampleHooks.push((i) => {
      const [u, v] = r2(i, 0.71);
      const rad = Math.sqrt(u) * size;
      const a = v * Math.PI * 2;
      light.position.set(home.x + Math.cos(a) * rad, home.y + Math.sin(a) * rad * 0.7, home.z - Math.cos(a) * rad);
    });
    return light;
  }

  // Graded sky with soft cloud bands. Fills the background and any later bakeEnvironment.
  function skyBackdrop({ zenith = 0x4f7fc0, horizon = 0xffc48a, low = 0x8a7a70, sunDir = [-0.6, 0.25, 0.7], sunColor = 0xfff0d0, clouds = 0.5, radius = 400 } = {}) {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zen: { value: new THREE.Color(zenith) },
        hor: { value: new THREE.Color(horizon) },
        low: { value: new THREE.Color(low) },
        sun: { value: new THREE.Vector3(...sunDir).normalize() },
        sunCol: { value: new THREE.Color(sunColor) },
        cloud: { value: clouds },
      },
      vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        uniform vec3 zen, hor, low, sun, sunCol; uniform float cloud; varying vec3 vDir;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize(vDir);
          float e = max(d.y, 0.0);
          vec3 c = mix(hor, zen, pow(e, 0.55));
          if (d.y < 0.0) c = mix(hor, low, min(-d.y * 6.0, 1.0));
          float s = max(dot(d, sun), 0.0);
          c += sunCol * (smoothstep(0.9994, 0.9998, s) * 40.0 + pow(s, 200.0) * 1.2 + pow(s, 24.0) * 0.5);
          if (d.y > 0.01) {
            vec2 q = d.xz / (d.y + 0.18) * vec2(0.9, 2.2);
            float f = smoothstep(0.48, 0.78, fbm(q));
            c = mix(c, mix(vec3(0.95, 0.72, 0.62), vec3(1.25, 1.1, 0.98), s * 0.8 + 0.2), f * cloud * smoothstep(0.01, 0.16, d.y));
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    scene.add(mesh);
    // The camera sees 60 m by default: a backdrop beyond that would be clipped away.
    if (camera.far < radius * 1.5) camera.far = radius * 1.5;
    return mesh;
  }

  const wire = { active: false, x: 0, band: 0.35 };
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x06331a, wireframe: true, toneMapped: false });
  const wireSolid = new THREE.MeshStandardMaterial({ color: 0x18c24e, roughness: 0.55 });

  let frameT = 0;
  class AccumulatePass extends Pass {
    constructor() {
      super();
      this.needsSwap = false;
    }
    render(r, _write, read) {
      const shot = shotAt(frameT);
      const frameIndex = Math.round(frameT * fps);
      const frameAngle = hash1(frameIndex + 3.1) * Math.PI * 2;
      const prevClear = r.autoClear;
      const softShadows = sampleHooks.length > 0;
      for (let i = 0; i < samples; i++) {
        const t = frameT + (i / Math.max(samples, 1)) * (shutter / fps);
        for (const update of updateFns) update(t);
        for (const tick of ticks) tick(t);
        for (const hook of sampleHooks) hook(i, samples);
        poseCamera(shot, t);
        const apertureRadius = samples > 1 ? lens.mm / 1000 / (2 * lens.fstop) : 0;
        for (const hook of lensHooks) hook(lens.focus, apertureRadius);
        if (i === 0) {
          // Shadow maps first: the mirror pass needs them too.
          r.shadowMap.needsUpdate = true;
          renderMirror(r);
        }
        applyAperture(i, samples, frameAngle);
        r.shadowMap.needsUpdate = i === 0 || softShadows;
        r.autoClear = true;
        r.setRenderTarget(sceneRT);
        if (wire.active) {
          // Wireframe band sweeping along +x: the set outside it renders normally.
          r.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -wire.x)];
          r.render(scene, camera);
          r.autoClear = false;
          // A colour background always clears, so it may only draw on the first pass.
          const background = scene.background;
          scene.background = null;
          r.clippingPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), wire.x - wire.band)];
          r.render(scene, camera);
          const override = scene.overrideMaterial;
          r.clippingPlanes = [
            new THREE.Plane(new THREE.Vector3(-1, 0, 0), wire.x),
            new THREE.Plane(new THREE.Vector3(1, 0, 0), wire.band - wire.x),
          ];
          scene.overrideMaterial = wireSolid;
          r.render(scene, camera);
          scene.overrideMaterial = wireMat;
          r.render(scene, camera);
          scene.overrideMaterial = override;
          scene.background = background;
          r.clippingPlanes = [];
        } else {
          r.render(scene, camera);
        }
        r.autoClear = false;
        r.setRenderTarget(read);
        blendMat.uniforms.w.value = 1 / (i + 1);
        quad.render(r);
      }
      r.autoClear = prevClear;
    }
  }

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(width, height);
  composer.addPass(new AccumulatePass());
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), bloom.strength, bloom.radius, bloom.threshold);
  // Tinting the wide bloom levels gives film halation: bright edges burn warm.
  if (bloom.tint) bloomPass.bloomTintColors.forEach((v, i) => { if (i >= 1) v.set(...bloom.tint); });
  composer.addPass(bloomPass);
  const gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());
  const filmPass = new ShaderPass(FilmShader);
  filmPass.uniforms.res.value.set(width, height);
  composer.addPass(filmPass);

  // Set these freely inside onFrame(T); they are read once per output frame.
  const look = {
    get exposure() { return gradePass.uniforms.exposure.value; },
    set exposure(v) { gradePass.uniforms.exposure.value = v; },
    get saturation() { return gradePass.uniforms.saturation.value; },
    set saturation(v) { gradePass.uniforms.saturation.value = v; },
    get contrast() { return gradePass.uniforms.contrast.value; },
    set contrast(v) { gradePass.uniforms.contrast.value = v; },
    get flash() { return gradePass.uniforms.flash.value; },
    set flash(v) { gradePass.uniforms.flash.value = v; },
    set shadowTint(rgb) { gradePass.uniforms.shadowTint.value.setRGB(...rgb); },
    set midTint(rgb) { gradePass.uniforms.midTint.value.setRGB(...rgb); },
    set highlightTint(rgb) { gradePass.uniforms.highlightTint.value.setRGB(...rgb); },
    get lift() { return gradePass.uniforms.lift.value; },
    set lift(v) { gradePass.uniforms.lift.value = v; },
    get stylize() { return filmPass.uniforms.stylize.value; },
    set stylize(v) { filmPass.uniforms.stylize.value = v; },
    get blackPoint() { return gradePass.uniforms.blackPoint.value; },
    set blackPoint(v) { gradePass.uniforms.blackPoint.value = v; },
    get grain() { return filmPass.uniforms.grain.value; },
    set grain(v) { filmPass.uniforms.grain.value = v; },
    get vignette() { return filmPass.uniforms.vignette.value; },
    set vignette(v) { filmPass.uniforms.vignette.value = v; },
    get aberration() { return filmPass.uniforms.aberration.value; },
    set aberration(v) { filmPass.uniforms.aberration.value = v; },
    get fade() { return filmPass.uniforms.fade.value; },
    set fade(v) { filmPass.uniforms.fade.value = v; },
    get invert() { return filmPass.uniforms.invert.value; },
    set invert(v) { filmPass.uniforms.invert.value = v; },
    get bloom() { return bloomPass.strength; },
    set bloom(v) { bloomPass.strength = v; },
  };

  // Low sun through window blinds: one motivated key light with a projected pattern.
  function sunThroughBlinds({
    from,
    to,
    color = 0xffb066,
    intensity = 60,
    angle = 0.35,
    penumbra = 0.25,
    slats = 13,
    slatFill = 0.46,
    mullions = 1,
    soft = 12,
    mapSize = 2048,
  }) {
    const light = new THREE.SpotLight(color, intensity, 0, angle, penumbra, 2);
    light.position.set(...from);
    light.target.position.set(...to);
    light.castShadow = true;
    light.shadow.mapSize.set(mapSize, mapSize);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.006;
    light.shadow.radius = 5;
    light.shadow.camera.near = 0.2;
    light.shadow.camera.far = 12;
    light.map = canvasTexture(1024, 1024, (g, w, h) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, w, h);
      g.filter = `blur(${soft}px)`; // A hard pattern reads as a graphic, not as sunlight.
      g.fillStyle = "#000";
      const step = h / slats;
      for (let i = 0; i < slats; i++) g.fillRect(0, i * step, w, step * slatFill);
      for (let m = 1; m <= mullions; m++) g.fillRect((w * m) / (mullions + 1) - 14, 0, 28, h);
    });
    scene.add(light, light.target);
    return light;
  }

  // Dust caught in the light. Drift comes from the shader's time uniform, so it stays seekable.
  function dust({ count = 320, center = [0, 0.3, 0], size = [1.4, 0.8, 1], seed = 7, pointSize = 0.0035, color = [1.6, 1.15, 0.8] }) {
    const r = rng(seed);
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = center[k] + (r() - 0.5) * size[k];
        seeds[i * 3 + k] = r();
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("seed", new THREE.BufferAttribute(seeds, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        frameHeight: { value: height },
        ps: { value: pointSize },
        color: { value: new THREE.Vector3(...color) },
        aperture: { value: 0 },
        focus: { value: 1 },
        spread: { value: Math.min(1, 3.4 / Math.sqrt(Math.max(samples, 1))) },
      },
      // Out-of-focus points must grow and dim like real bokeh. A fixed size would show
      // each aperture sample as a separate dot, which reads as a small spiral.
      vertexShader: `
        attribute vec3 seed; uniform float time, frameHeight, ps, aperture, focus, spread; varying float tw;
        void main(){
          vec3 p = position;
          p.x += sin(time * 0.17 + seed.x * 6.28) * 0.05;
          p.y += sin(time * 0.11 + seed.y * 6.28) * 0.04 + time * 0.002;
          p.z += cos(time * 0.13 + seed.z * 6.28) * 0.05;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(-mv.z, 0.001);
          float px = projectionMatrix[1][1] * frameHeight * 0.5;
          float sharp = max(1.0, ps * px / dist * (0.5 + seed.z));
          float blur = 2.0 * (aperture * abs(dist - focus) / focus) * px / dist * spread;
          float size = max(sharp, blur);
          gl_PointSize = size;
          float twinkle = sin(time * 0.6 + seed.y * 40.0);
          tw = (0.35 + 0.65 * twinkle * twinkle) * (sharp / size) * (sharp / size);
        }`,
      fragmentShader: `
        uniform vec3 color; varying float tw;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(color * tw * smoothstep(1.0, 0.1, d), 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    ticks.push((t) => { mat.uniforms.time.value = t; });
    lensHooks.push((focus, radius) => {
      mat.uniforms.focus.value = focus;
      mat.uniforms.aperture.value = radius;
    });
    return points;
  }

  // Small bright moving points. Use these instead of tiny meshes: a mesh that small shows every
  // aperture sample when out of focus, as a flower of dots. These grow and dim like real bokeh.
  function sparks({ count, color = [4.4, 2.9, 1.2], size = 0.001 }) {
    const positions = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        frameHeight: { value: height },
        ps: { value: size },
        color: { value: new THREE.Vector3(...color) },
        aperture: { value: 0 },
        focus: { value: 1 },
        // Each splat must be wider than the gap between aperture samples, or the disc breaks into dots.
        spread: { value: Math.min(1, 3.4 / Math.sqrt(Math.max(samples, 1))) },
      },
      vertexShader: `
        uniform float frameHeight, ps, aperture, focus, spread; varying float energy;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(-mv.z, 0.001);
          float px = projectionMatrix[1][1] * frameHeight * 0.5;
          float sharp = max(1.4, ps * px / dist);
          float blur = 2.0 * (aperture * abs(dist - focus) / focus) * px / dist * spread;
          float size = max(sharp, blur);
          gl_PointSize = size;
          energy = pow(sharp / size, 2.0) * (1.0 / spread);
        }`,
      fragmentShader: `
        uniform vec3 color; varying float energy;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(color * energy * smoothstep(1.0, 0.45, d), 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    lensHooks.push((focus, radius) => {
      mat.uniforms.focus.value = focus;
      mat.uniforms.aperture.value = radius;
    });
    return {
      points,
      set(i, x, y, z) {
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
      },
      commit() {
        geo.attributes.position.needsUpdate = true;
      },
    };
  }

  // Thrown droplets, sparks or debris. Each piece is a pure ballistic curve from `at`.
  function burst({ at, origin, count = 40, seed = 1, speed = [1, 3], up = [0.8, 2.4], dir = [0, 0], spread = 1, gravity = 9.8, life = 0.8, stagger = 0.05, floor = 0, color = [1.3, 1.35, 1.4], size = 0.014 }) {
    const fx = sparks({ count, color, size });
    const r = rng(seed);
    const items = [];
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const sp = speed[0] + r() * (speed[1] - speed[0]);
      items.push({
        vx: Math.cos(a) * sp * spread + dir[0],
        vz: Math.sin(a) * sp * spread + dir[1],
        vy: up[0] + r() * (up[1] - up[0]),
        delay: r() * stagger,
        ox: (r() - 0.5) * 0.08,
        oz: (r() - 0.5) * 0.08,
      });
    }
    const origins = typeof origin === "function" ? origin : () => origin;
    ticks.push((t) => {
      const o = origins(t);
      items.forEach((p, i) => {
        const dt = t - at - p.delay;
        const y = o[1] + p.vy * dt - 0.5 * gravity * dt * dt;
        if (dt < 0 || dt > life || y < floor) fx.set(i, 0, -500, 0);
        else fx.set(i, o[0] + p.ox + p.vx * dt, y, o[2] + p.oz + p.vz * dt);
      });
      fx.commit();
    });
    return fx;
  }

  // Visible light beam: crossed additive planes that fade along their length.
  // A steady flow of particles: rain, falling snow, embers, a fountain, bubbles, exhaust sparks.
  // Each particle is born inside `area` around `origin`, flies for `life` seconds and starts again.
  // `origin` may be a function of time: particles then stay where they were born, like a trail.
  // The flow runs between `from` and `to`. Particles are light, like burst: they show against
  // something darker than themselves. `streak: true` draws each one as a thin line along what it
  // travels while the shutter is open, which is how fast things (rain, sparks from a grinder) look.
  function stream({ origin = [0, 0, 0], area = [0, 0, 0], count = 200, life = 1.5, velocity = [0, 1, 0], spread = 0.3, gravity = 0, sway = 0, from = 0, to = Infinity, floor = -Infinity, seed = 1, color = [1.3, 1.35, 1.4], size = 0.01, streak = false }) {
    const r = rng(seed);
    const phases = Array.from({ length: count }, () => r());
    const originAt = typeof origin === "function" ? origin : () => origin;
    const p = [0, 0, 0];
    // Where particle i is at time t, `ahead` seconds further along the same flight. False when it is not flying.
    const locate = (i, t, ahead) => {
      const loops = Math.floor((t - from) / life - phases[i]);
      const flown = t - from - (loops + phases[i]) * life;
      const born = t - flown;
      if (loops < 0 || born > to) return false;
      const age = flown + ahead;
      // Each flight of each particle draws its own numbers, so the flow never repeats.
      // An integer hash: sums of sines line particles up in columns.
      const pick = (k) => {
        let n = (Math.imul(i + 1, 374761393) + Math.imul(loops + 7, 668265263) + Math.imul(k * 97 + Math.round(seed * 131) + 1, 1274126177)) | 0;
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296 - 0.5;
      };
      const o = originAt(born);
      const turn = pick(6) * Math.PI * 2;
      p[0] = o[0] + pick(0) * area[0] + (velocity[0] + pick(3) * 2 * spread) * age + (sway ? sway * Math.sin(age * 1.7 + turn) : 0);
      p[1] = o[1] + pick(1) * area[1] + (velocity[1] + pick(4) * 2 * spread) * age - 0.5 * gravity * age * age;
      p[2] = o[2] + pick(2) * area[2] + (velocity[2] + pick(5) * 2 * spread) * age + (sway ? sway * Math.cos(age * 1.3 + turn) : 0);
      return p[1] >= floor;
    };
    if (!streak) {
      const fx = sparks({ count, color, size });
      ticks.push((t) => {
        for (let i = 0; i < count; i++) {
          if (locate(i, t, 0)) fx.set(i, p[0], p[1], p[2]);
          else fx.set(i, 0, -500, 0);
        }
        fx.commit();
      });
      return fx;
    }
    const positions = new Float32Array(count * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    // Each subframe draws the piece the particle travels until the next one, so the pieces join
    // into one streak that also follows the camera's own motion. A pixel of the streak is lit in
    // one subframe out of all of them: the color is raised to make up for it.
    const pieces = Math.max(samples, 1);
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: new THREE.Color(color[0] * pieces, color[1] * pieces, color[2] * pieces), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    lines.frustumCulled = false;
    scene.add(lines);
    mirrors.skip.push(lines);
    const exposure = shutter / fps / pieces;
    ticks.push((t) => {
      for (let i = 0; i < count; i++) {
        const shown = locate(i, t, 0);
        positions[i * 6] = shown ? p[0] : 0;
        positions[i * 6 + 1] = shown ? p[1] : -500;
        positions[i * 6 + 2] = shown ? p[2] : 0;
        const end = shown && locate(i, t, exposure);
        positions[i * 6 + 3] = end ? p[0] : positions[i * 6];
        positions[i * 6 + 4] = end ? p[1] : positions[i * 6 + 1];
        positions[i * 6 + 5] = end ? p[2] : positions[i * 6 + 2];
      }
      geo.attributes.position.needsUpdate = true;
    });
    return { lines };
  }

  function shaft({ from, to, width = 0.7, color = 0xffa45c, opacity = 0.3 }) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const tex = canvasTexture(64, 256, (g, w, h) => {
      const v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, "rgba(255,255,255,0.9)");
      v.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = v;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "destination-in";
      const u = g.createLinearGradient(0, 0, w, 0);
      u.addColorStop(0, "rgba(0,0,0,0)");
      u.addColorStop(0.5, "rgba(0,0,0,1)");
      u.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = u;
      g.fillRect(0, 0, w, h);
    });
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const length = a.distanceTo(b);
    for (let i = 0; i < 3; i++) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
      plane.rotation.y = (i * Math.PI) / 3;
      group.add(plane);
    }
    group.position.copy(a).add(b).multiplyScalar(0.5);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize());
    scene.add(group);
    return { group, material };
  }

  // A glowing display: draw(ctx, T, w, h) runs once per output frame.
  // Unlit on purpose: sun on a lit material washes the display out and makes it unreadable.
  function screen(w, h, draw, { glow = 0.9 } = {}) {
    const tex = canvasTexture(w, h, (g) => draw(g, 0, w, h));
    const material = new THREE.MeshBasicMaterial({ map: tex });
    material.color.setScalar(glow);
    screens.push((T) => {
      draw(tex.image.getContext("2d"), T, w, h);
      tex.needsUpdate = true;
    });
    return { material, texture: tex };
  }

  // Reflections of the actual set instead of a generic studio. Call once, after building it.
  // Captures what lies within `far` meters of `position`. Raise `far` past the sky backdrop
  // (400 by default) when reflections should show the sky and distant hills.
  function bakeEnvironment(position, intensity = 0.25, { far = 30 } = {}) {
    const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const probe = new THREE.CubeCamera(0.05, far, target);
    probe.position.set(...position);
    renderer.shadowMap.needsUpdate = true;
    const previous = scene.environmentIntensity;
    probe.update(renderer, scene);
    scene.environment = pmrem.fromCubemap(target.texture).texture;
    scene.environmentIntensity = intensity ?? previous;
    target.dispose();
  }

  function renderAt(time) {
    frameT = Math.max(0, time);
    for (const frame of frameFns) frame(frameT);
    for (const s of screens) s(frameT);
    filmPass.uniforms.frame.value = Math.round(frameT * fps);
    composer.render(1 / fps);
  }

  function start() {
    window.addEventListener("hf-seek", (event) => renderAt(event.detail.time));
    renderAt(window.__hfThreeTime || 0);
  }

  return {
    THREE,
    renderer,
    scene,
    camera,
    look,
    setShots,
    setKeys,
    overhead,
    turnaround,
    bakeEnvironment,
    wire,
    shaft,
    onUpdate: (fn) => { updateFns.push(fn); },
    onFrame: (fn) => { frameFns.push(fn); },
    sunThroughBlinds,
    skyDome,
    softLight,
    skyBackdrop,
    mirrorFloor,
    burst,
    stream,
    sparks,
    dust,
    screen,
    renderAt,
    start,
  };
}
