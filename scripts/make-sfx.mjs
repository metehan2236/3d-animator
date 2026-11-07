#!/usr/bin/env node
// Synthesises a small, licence-free sound kit as 48 kHz stereo WAV files.
// Usage: node make-sfx.mjs <output-dir> [room-seconds]
// Seeded PRNG: the same command always produces the same files.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SR = 48000;
const outDir = process.argv[2];
if (!outDir) {
  console.error("Usage: node make-sfx.mjs <output-dir> [room-seconds]");
  process.exit(2);
}
const roomSeconds = Number(process.argv[3] ?? 20);
if (!Number.isFinite(roomSeconds) || roomSeconds <= 0) {
  console.error("room-seconds must be a positive number");
  process.exit(2);
}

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

// State-variable filter, so band and cutoff can move while the sound plays.
function svf() {
  let low = 0;
  let band = 0;
  return (input, cutoff, q) => {
    const f = Math.min(0.99, 2 * Math.sin((Math.PI * Math.min(cutoff, SR / 6)) / SR));
    low += f * band;
    const high = input - low - q * band;
    band += f * high;
    return { low, band, high };
  };
}

function writeWav(name, left, right = left) {
  let peak = 1e-6;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = Math.min(0.89 / peak, 40);
  const fade = Math.min(240, Math.floor(left.length / 4));
  const data = Buffer.alloc(left.length * 4);
  for (let i = 0; i < left.length; i++) {
    const edge = Math.min(1, i / fade, (left.length - 1 - i) / fade);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i] * gain * edge)) * 32767), i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i] * gain * edge)) * 32767), i * 4 + 2);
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
  writeFileSync(join(outDir, name), Buffer.concat([h, data]));
}

const buffer = (seconds) => new Float32Array(Math.floor(seconds * SR));

// Air moving past the lens. Place it so the swell peaks on the cut.
function whoosh(seconds = 0.7, seed = 11) {
  const n = prng(seed);
  const fL = svf();
  const fR = svf();
  const L = buffer(seconds);
  const R = buffer(seconds);
  for (let i = 0; i < L.length; i++) {
    const u = i / L.length;
    const env = Math.sin(Math.PI * u ** 1.6) ** 2;
    const cutoff = 300 + 3600 * Math.sin(Math.PI * u) ** 2;
    L[i] = fL(n(), cutoff, 0.7).band * env;
    R[i] = fR(n(), cutoff * 1.08, 0.7).band * env;
  }
  return [L, R];
}

// Low-end weight that lands with a cut or an object settling.
function thud(seconds = 0.8, seed = 21) {
  const n = prng(seed);
  const f = svf();
  const L = buffer(seconds);
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    const pitch = 48 + 70 * Math.exp(-t * 32);
    const body = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 6);
    const hit = f(n(), 900, 0.8).low * Math.exp(-t * 60) * 0.7;
    L[i] = body + hit;
  }
  return [L, L];
}

// A mechanical switch: a sharp tick, then a small plastic body resonance.
function click(seconds = 0.14, seed = 31) {
  const n = prng(seed);
  const f = svf();
  const L = buffer(seconds);
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    const tick = f(n(), 5200, 0.6).band * Math.exp(-t * 320);
    const body = Math.sin(2 * Math.PI * 720 * t) * Math.exp(-t * 90) * 0.28;
    const second = t > 0.045 ? Math.sin(2 * Math.PI * 1150 * t) * Math.exp(-(t - 0.045) * 240) * 0.2 : 0;
    L[i] = tick + body + second;
  }
  return [L, L];
}

// Small interface confirmation tone.
function blip(seconds = 0.2) {
  const L = buffer(seconds);
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    const tone = t < 0.07 ? 880 : 1320;
    L[i] = Math.sin(2 * Math.PI * tone * t) * Math.exp(-(t < 0.07 ? t : t - 0.07) * 22);
  }
  return [L, L];
}

// Tension up to a reveal. Ends on its peak so the hit can land immediately after.
function riser(seconds = 2.4, seed = 41) {
  const n = prng(seed);
  const fL = svf();
  const fR = svf();
  const L = buffer(seconds);
  const R = buffer(seconds);
  let phase = 0;
  for (let i = 0; i < L.length; i++) {
    const u = i / L.length;
    phase += (2 * Math.PI * (90 + 380 * u * u)) / SR;
    const tone = Math.sin(phase) * 0.28 + Math.sin(phase * 1.503) * 0.14;
    const cutoff = 400 + 6000 * u * u;
    const env = u ** 2.2;
    L[i] = (fL(n(), cutoff, 0.9).band * 0.8 + tone) * env;
    R[i] = (fR(n(), cutoff * 1.05, 0.9).band * 0.8 + tone) * env;
  }
  return [L, R];
}

// Quiet room: mains hum plus soft air. Silence between effects reads as a mistake.
function room(seconds, seed = 51) {
  const n = prng(seed);
  const m = prng(seed + 1);
  const fL = svf();
  const fR = svf();
  const L = buffer(seconds);
  const R = buffer(seconds);
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    const hum = Math.sin(2 * Math.PI * 50 * t) * 0.05 + Math.sin(2 * Math.PI * 100 * t) * 0.022 + Math.sin(2 * Math.PI * 150 * t) * 0.008;
    L[i] = fL(n(), 420, 1.1).low * 0.6 + hum;
    R[i] = fR(m(), 460, 1.1).low * 0.6 + hum;
  }
  return [L, R];
}

// Very short transient that marks each caption word.
function tick(seconds = 0.05, seed = 61) {
  const n = prng(seed);
  const f = svf();
  const L = buffer(seconds);
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    L[i] = f(n(), 6500, 0.5).band * Math.exp(-t * 170);
  }
  return [L, L];
}

// Rounded bubble pop for things appearing in space.
function pop(seconds = 0.16) {
  const L = buffer(seconds);
  let phase = 0;
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    phase += (2 * Math.PI * (260 + 620 * Math.min(t / 0.05, 1))) / SR;
    L[i] = Math.sin(phase) * Math.exp(-t * 32);
  }
  return [L, L];
}

mkdirSync(outDir, { recursive: true });
const kit = {
  "tick.wav": tick(),
  "pop.wav": pop(),
  "whoosh.wav": whoosh(),
  "whoosh-long.wav": whoosh(1.3, 12),
  "thud.wav": thud(),
  "click.wav": click(),
  "blip.wav": blip(),
  "riser.wav": riser(),
  "room.wav": room(roomSeconds),
};
for (const [name, [l, r]] of Object.entries(kit)) writeWav(name, l, r);
console.log(JSON.stringify({ outDir, files: Object.keys(kit) }));
