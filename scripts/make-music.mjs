#!/usr/bin/env node
// Writes a licence-free music bed made entirely in code: house pulse, bass, stabs and pad.
// Usage: node make-music.mjs <project-dir>     (reads "music" from <project>/script.json)
//
// "music": {
//   "bpm": 115, "root": "A", "seed": 3, "downbeatAt": 13.2,
//   "energy": [[0, 0.4], [13.2, 1]],     level per section: <.3 pad, .3 hats, .5 half-time kick, .7 bass+clap, .9 stabs+full kick
//   "gain": 0.5, "duck": 0.5, "stops": [13.2]     read by build-audio.mjs
// }
// The same settings always give the same file. Writes <project>/assets/music.wav.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const project = process.argv[2];
if (!project) {
  console.error("Usage: node make-music.mjs <project-dir>");
  process.exit(2);
}
const script = JSON.parse(readFileSync(join(project, "script.json"), "utf8"));
const cfg = script.music;
if (!cfg) {
  console.error('script.json has no "music" block');
  process.exit(2);
}

const SR = 48000;
const duration = script.duration;
const N = Math.ceil(duration * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);
const bpm = cfg.bpm ?? 115;
const beat = 60 / bpm;
const bar = beat * 4;
// The grid is shifted so a bar starts exactly on the film's biggest moment.
const origin = ((cfg.downbeatAt ?? 0) % bar) - bar;
const ROOTS = { C: 48, "C#": 49, D: 50, "D#": 51, E: 52, F: 41, "F#": 42, G: 43, "G#": 44, A: 45, "A#": 46, B: 47 };
const root = ROOTS[cfg.root ?? "A"] ?? 45;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let z = a;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return (((z ^ (z >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}
const noise = prng((cfg.seed ?? 3) * 7919 + 11);

const energyKeys = cfg.energy ?? [[0, 1]];
function energyAt(t) {
  let e = energyKeys[0][1];
  for (const [at, value] of energyKeys) if (t >= at) e = value;
  return e;
}

function svf() {
  let low = 0;
  let band = 0;
  return (input, cutoff, q) => {
    const f = Math.min(0.95, 2 * Math.sin((Math.PI * Math.min(cutoff, SR / 6)) / SR));
    low += f * band;
    const high = input - low - q * band;
    band += f * high;
    return { low, band, high };
  };
}
function add(i, l, r = l) {
  if (i >= 0 && i < N) {
    L[i] += l;
    R[i] += r;
  }
}
const saw = (phase) => 2 * (phase - Math.floor(phase + 0.5));

// i-VI-III-VII, four bars: a common, unassuming minor loop.
const CHORDS = [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 10]];
const chordAt = (barIndex) => CHORDS[((barIndex % 4) + 4) % 4];

const kickTimes = [];
const bars = Math.ceil((duration - origin) / bar) + 1;

// ---------- pulse: kick, clap, hats ----------
for (let b = 0; b < bars; b++) {
  for (let s = 0; s < 16; s++) {
    const t = origin + b * bar + s * (beat / 4);
    if (t < -0.2 || t >= duration) continue;
    const e = energyAt(Math.max(0, t));
    const start = Math.round(t * SR);
    // Full four-on-the-floor only at the top level. Below that the kick plays half time,
    // so a section under the voice does not turn into a constant stream of hits.
    if (s % 4 === 0 && e >= 0.5 && (e >= 0.9 || s % 8 === 0)) {
      kickTimes.push(t);
      let phase = 0;
      const len = Math.floor(0.26 * SR);
      for (let i = 0; i < len; i++) {
        const k = i / SR;
        phase += (2 * Math.PI * (46 + 125 * Math.exp(-k * 42))) / SR;
        const s0 = Math.sin(phase) * Math.exp(-k * 13) * 0.95 + (k < 0.004 ? noise() * 0.2 : 0);
        add(start + i, s0);
      }
    }
    if ((s === 4 || s === 12) && e >= 0.7) {
      const f = svf();
      const len = Math.floor(0.2 * SR);
      for (let i = 0; i < len; i++) {
        const k = i / SR;
        const burst = k < 0.024 ? 0.7 + 0.3 * Math.sin(k * 1400) : 1;
        const v = f(noise(), 1900, 0.8).band * burst * Math.exp(-k * 24) * 0.55;
        add(start + i, v * 0.9, v * 1.1);
      }
    }
    if (e >= 0.3 && s % 2 === 0) {
      const open = s % 4 === 2 && e >= 0.5;
      const f = svf();
      const len = Math.floor((open ? 0.17 : 0.045) * SR);
      const amp = (open ? 0.2 : 0.12) * (s % 4 === 2 ? 1 : 0.65);
      for (let i = 0; i < len; i++) {
        const k = i / SR;
        const v = f(noise(), 7600, 0.7).high * Math.exp(-k * (open ? 22 : 90)) * amp;
        add(start + i, v * 0.8, v * 1.2);
      }
    }
  }
}

// Kick-triggered ducking of the harmonic layers gives the pumping feel of house music.
const side = new Float32Array(N).fill(1);
for (const t of kickTimes) {
  const start = Math.round(t * SR);
  const len = Math.floor(beat * SR);
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= N) continue;
    side[idx] = Math.min(side[idx], 1 - 0.72 * Math.exp(-(i / SR) * 11));
  }
}

// ---------- harmony: pad, bass, stabs ----------
const padL = svf();
const padR = svf();
const padPh = new Array(8).fill(0).map((_, i) => (i * 0.137) % 1);
const bassF = svf();
let bassPh = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const barIndex = Math.floor((t - origin) / bar);
  const within = (t - origin - barIndex * bar) / bar;
  const chord = chordAt(barIndex);
  const e = energyAt(t);
  // Pad: detuned saws through a slowly breathing filter.
  let l = 0;
  let r = 0;
  for (let v = 0; v < 8; v++) {
    const note = root + 12 + chord[v % 4];
    const detune = (v - 3.5) * 0.0018;
    padPh[v] = (padPh[v] + (hz(note) * (1 + detune)) / SR) % 1;
    const s0 = saw(padPh[v]);
    if (v % 2) l += s0;
    else r += s0;
  }
  const cutoff = 520 + 700 * e + 240 * Math.sin(t * 0.7);
  const swell = Math.min(1, within * 12) * Math.min(1, (1 - within) * 24);
  L[i] += padL(l, cutoff, 0.85).low * 0.05 * swell * side[i];
  R[i] += padR(r, cutoff, 0.85).low * 0.05 * swell * side[i];

  // Offbeat bass, one octave note per eighth, silent on the kick.
  if (e >= 0.7) {
    const step = Math.floor(within * 16);
    const onStep = (within * 16) % 1;
    const pattern = [0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1][step];
    const note = root - 12 + chord[0] + (step === 14 ? 7 : 0);
    bassPh = (bassPh + hz(note) / SR) % 1;
    const gate = pattern ? Math.exp(-onStep * 2.2) : 0;
    const s0 = bassF(saw(bassPh), 240 + 760 * gate, 0.55).low * gate * 0.5 * side[i];
    L[i] += s0;
    R[i] += s0;
  }
}

// Stabs: short filtered chords on a syncopated rhythm, with a little stereo echo.
const STAB_STEPS = [3, 6, 11, 14];
for (let b = 0; b < bars; b++) {
  for (const s of STAB_STEPS) {
    const t = origin + b * bar + s * (beat / 4);
    if (t < 0 || t >= duration || energyAt(t) < 0.9) continue;
    const chord = chordAt(b);
    const start = Math.round(t * SR);
    const len = Math.floor(0.34 * SR);
    const fl = svf();
    const fr = svf();
    const ph = chord.map((_, i) => (i * 0.21) % 1);
    for (let i = 0; i < len; i++) {
      const k = i / SR;
      let x = 0;
      chord.forEach((n, v) => {
        ph[v] = (ph[v] + hz(root + 24 + n) / SR) % 1;
        x += saw(ph[v]);
      });
      const env = Math.exp(-k * 13);
      const cut = 700 + 2400 * Math.exp(-k * 22);
      const vl = fl(x, cut, 0.6).low * env * 0.055;
      const vr = fr(x, cut * 1.04, 0.6).low * env * 0.055;
      const sc = side[Math.min(start + i, N - 1)] * 0.4 + 0.6;
      add(start + i, vl * sc, vr * sc);
      const echo = start + i + Math.round(beat * 0.75 * SR);
      add(echo, vr * sc * 0.28, vl * sc * 0.28);
    }
  }
}

// Soft saturation glues the layers together and keeps peaks in check.
let peak = 1e-6;
for (let i = 0; i < N; i++) {
  L[i] = Math.tanh(L[i] * 1.25);
  R[i] = Math.tanh(R[i] * 1.25);
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const norm = 0.89 / peak;
const data = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(L[i] * norm * 32767), i * 4);
  data.writeInt16LE(Math.round(R[i] * norm * 32767), i * 4 + 2);
}
const h = Buffer.alloc(44);
h.write("RIFF", 0);
h.writeUInt32LE(36 + data.length, 4);
h.write("WAVEfmt ", 8);
h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20);
h.writeUInt16LE(2, 22);
h.writeUInt32LE(SR, 24);
h.writeUInt32LE(SR * 4, 28);
h.writeUInt16LE(4, 32);
h.writeUInt16LE(16, 34);
h.writeUInt32LE(data.length, 40);
h.write("data", 36);
mkdirSync(join(project, "assets"), { recursive: true });
writeFileSync(join(project, "assets", "music.wav"), Buffer.concat([h, data]));
console.log(JSON.stringify({ file: "assets/music.wav", bpm, seconds: duration, kicks: kickTimes.length }));
