#!/usr/bin/env node
// Turns a film's script into voiceover, word-timed captions and one mixed soundtrack.
// Usage: node build-audio.mjs <project-dir> [--skip-missing]   (run make-sfx.mjs into assets/sfx first)
// --skip-missing mixes without the recordings script.json names but the project does not have yet.
//
// Reads <project>/script.json:
// {
//   "duration": 29, "voice": "am_michael", "speed": 1,
//   "lines": [{ "at": 0.6, "text": "...", "hot": ["word"], "hold": 0.4, "place": "top" }],
//   "sfx": [{ "file": "whoosh.wav", "at": 2.0, "gain": 0.5 }],
//   "wordTick": 0.1, "room": 0.1
// }
// Writes: voice/NN.wav, captions.generated.js, assets/soundtrack.wav
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const project = process.argv.slice(2).find((a) => !a.startsWith("--"));
const skipMissing = process.argv.includes("--skip-missing");
if (!project) {
  console.error("Usage: node build-audio.mjs <project-dir> [--skip-missing]");
  process.exit(2);
}
const script = JSON.parse(readFileSync(join(project, "script.json"), "utf8"));
script.lines ??= [];

// Recordings are never shipped with an example: say which ones are missing, all at once.
const soundPath = (file) => [join(project, "assets", "sfx", file), join(project, "assets", file), join(project, file)].find((c) => existsSync(c));
{
  const named = [...(script.beds ?? []), ...(script.sfx ?? [])].map((cue) => cue.file).filter((file) => !soundPath(file));
  const musicFile = script.music ? script.music.file ?? "assets/music.wav" : null;
  if (musicFile && !existsSync(join(project, musicFile))) named.push(musicFile);
  const missing = [...new Set(named)];
  if (missing.length) {
    console.error(`${missing.length} sound file(s) named in script.json are not in the project:\n  ${missing.join("\n  ")}`);
    if (!skipMissing) {
      console.error("Add them (an example's SOURCES.md lists where its recordings come from), point script.json at sounds you have\n(make-sfx.mjs and make-music.mjs generate some), or pass --skip-missing to mix without them.");
      process.exit(1);
    }
    console.error("--skip-missing: mixing without them.");
    script.beds = (script.beds ?? []).filter((cue) => !missing.includes(cue.file));
    script.sfx = (script.sfx ?? []).filter((cue) => !missing.includes(cue.file));
  }
}
const SR = 48000;

function readWav(path) {
  const b = readFileSync(path);
  if (b.toString("ascii", 0, 4) !== "RIFF") throw new Error(`Not a WAV file: ${path}`);
  let at = 12;
  let fmt;
  while (at + 8 <= b.length) {
    const id = b.toString("ascii", at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === "fmt ") {
      fmt = { code: b.readUInt16LE(at + 8), channels: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
    } else if (id === "data") {
      if (!fmt) throw new Error(`WAV has no fmt chunk: ${path}`);
      const bytes = fmt.bits / 8;
      const frames = Math.floor(Math.min(size, b.length - at - 8) / (bytes * fmt.channels));
      const read = (i) => {
        const p = at + 8 + i * bytes;
        if (fmt.code === 3 && fmt.bits === 32) return b.readFloatLE(p);
        if (fmt.code === 1 && fmt.bits === 16) return b.readInt16LE(p) / 32768;
        throw new Error(`Unsupported WAV format ${fmt.code}/${fmt.bits}: ${path}`);
      };
      const L = new Float32Array(frames);
      const R = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        L[i] = read(i * fmt.channels);
        R[i] = fmt.channels > 1 ? read(i * fmt.channels + 1) : L[i];
      }
      return { L, R, rate: fmt.rate, seconds: frames / fmt.rate };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error(`WAV has no data chunk: ${path}`);
}

// ---------- voice ----------
mkdirSync(join(project, "voice"), { recursive: true });
const voiced = script.lines.map((line, i) => {
  const name = String(i).padStart(2, "0");
  const txt = join(project, "voice", `${name}.txt`);
  const wav = join(project, "voice", `${name}.wav`);
  const cached = existsSync(txt) && existsSync(wav) && readFileSync(txt, "utf8") === line.text;
  if (!cached) {
    writeFileSync(txt, line.text);
    // Paths and settings only: the spoken text stays in a file, never on the command line.
    const command = `npx --yes hyperframes tts "${txt}" -v ${script.voice ?? "am_michael"} -s ${Number(script.speed ?? 1)} -o "${wav}"`;
    const r = spawnSync(command, { shell: true, encoding: "utf8" });
    if (r.status !== 0 || !existsSync(wav)) {
      console.error(r.stdout, r.stderr);
      console.error(
        `Voice generation failed for line ${i}: "${line.text}"\n` +
          "`hyperframes tts` needs Python with kokoro-onnx: see \"Sound first, then picture\" in SKILL.md and set HYPERFRAMES_PYTHON.\n" +
          `Or record the line yourself as voice/${name}.wav (its text is already in voice/${name}.txt), or use "lines": [] for a film with no voiceover.`,
      );
      rmSync(txt, { force: true });
      process.exit(1);
    }
  }
  return { ...line, wav, audio: readWav(wav) };
});

// ---------- captions ----------
// Word times are proportional to word length inside the real spoken duration.
// A line with "caption": false is spoken but not shown, for moments the picture already says.
const LINES = voiced.map((line) => {
  const tokens = line.text.split(/\s+/).filter(Boolean);
  const weight = tokens.map((w) => w.length + 2);
  const total = weight.reduce((a, b) => a + b, 0);
  let cursor = line.at;
  const clean = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const hot = new Set((line.hot ?? []).map(clean));
  const words = tokens.map((w, i) => {
    const entry = { w, t: +cursor.toFixed(3), hot: hot.has(clean(w)) };
    cursor += (weight[i] / total) * line.audio.seconds;
    return entry;
  });
  return { at: line.at, end: +(line.at + line.audio.seconds + (line.hold ?? 0.45)).toFixed(3), place: line.place ?? "top", show: line.caption !== false, words };
});
writeFileSync(join(project, "captions.generated.js"), `export const LINES = ${JSON.stringify(LINES.filter((l) => l.show), null, 1)};\n`);

// ---------- mix ----------
const frames = Math.ceil(script.duration * SR);
const mixL = new Float32Array(frames);
const mixR = new Float32Array(frames);
function place(audio, at, gain) {
  const step = audio.rate / SR;
  const start = Math.round(at * SR);
  const count = Math.floor(audio.L.length / step);
  for (let i = 0; i < count; i++) {
    const out = start + i;
    if (out < 0 || out >= frames) continue;
    const p = i * step;
    const a = Math.floor(p);
    const f = p - a;
    const b = Math.min(a + 1, audio.L.length - 1);
    mixL[out] += (audio.L[a] * (1 - f) + audio.L[b] * f) * gain;
    mixR[out] += (audio.R[a] * (1 - f) + audio.R[b] * f) * gain;
  }
}
// Any audio file ffmpeg can read works: wav, ogg, mp3, flac. Decoded once into assets/.decoded.
const decodedDir = join(project, "assets", ".decoded");
function decode(path) {
  mkdirSync(decodedDir, { recursive: true });
  const out = join(decodedDir, `${path.replace(/[^a-z0-9]+/gi, "_").slice(-90)}.wav`);
  if (!existsSync(out)) {
    const r = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", path, "-ar", String(SR), "-ac", "2", "-c:a", "pcm_s16le", out], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`Could not decode ${path}: ${r.stderr}`);
  }
  return readWav(out);
}
const cache = new Map();
const sfx = (file) => {
  if (!cache.has(file)) {
    const hit = soundPath(file);
    if (!hit) throw new Error(`Sound not found: ${file}. Run make-sfx.mjs into assets/sfx first.`);
    cache.set(file, /\.wav$/i.test(hit) ? (() => { try { return readWav(hit); } catch { return decode(hit); } })() : decode(hit));
  }
  return cache.get(file);
};
// Cut a piece out of a recording, with short fades so the edges never click.
function slice(audio, { trim, fade = [0.004, 0.012], rate = 1, pan = 0, loopTo = null }) {
  const from = Math.round((trim?.[0] ?? 0) * audio.rate);
  const to = Math.min(audio.L.length, Math.round((trim?.[1] ?? audio.seconds) * audio.rate));
  let n = Math.max(0, to - from);
  const wanted = loopTo ? Math.round(loopTo * audio.rate) : n;
  const outN = Math.max(1, Math.floor(wanted / rate));
  const L = new Float32Array(outN);
  const R = new Float32Array(outN);
  const fi = Math.max(1, Math.round(fade[0] * audio.rate));
  const fo = Math.max(1, Math.round(fade[1] * audio.rate));
  const gl = Math.min(1, Math.SQRT2 * Math.cos(((pan + 1) * Math.PI) / 4));
  const gr = Math.min(1, Math.SQRT2 * Math.sin(((pan + 1) * Math.PI) / 4));
  for (let i = 0; i < outN; i++) {
    const p = (i * rate) % n;
    const a = from + Math.floor(p);
    const b = Math.min(audio.L.length - 1, a + 1);
    const f = p - Math.floor(p);
    const env = Math.min(1, (i * rate) / fi, ((outN - 1 - i) * rate) / fo);
    L[i] = (audio.L[a] * (1 - f) + audio.L[b] * f) * env * gl;
    R[i] = (audio.R[a] * (1 - f) + audio.R[b] * f) * env * gr;
  }
  return { L, R, rate: audio.rate, seconds: outN / audio.rate };
}
// Music runs under the whole film. It dips under the voice, and drops away just before a big hit
// so the hit lands in space, instead of competing with the bed.
let voiceToMusicDb = null;
const musicPath = script.music?.file ? join(project, script.music.file) : join(project, "assets", "music.wav");
if (script.music && existsSync(musicPath)) {
  const raw = /\.wav$/i.test(musicPath) ? readWav(musicPath) : decode(musicPath);
  const offset = Math.round((script.music.offset ?? 0) * raw.rate);
  const music = { L: raw.L.subarray(offset), R: raw.R.subarray(offset), rate: raw.rate };
  const gain = script.music.gain ?? 0.5;
  const duck = script.music.duck ?? 0.5;
  const stops = script.music.stops ?? [];
  const silences = script.music.silence ?? [];
  const target = new Float64Array(frames).fill(1);
  for (const line of voiced) {
    const from = Math.round(line.at * SR);
    const to = Math.round((line.at + line.audio.seconds) * SR);
    for (let i = Math.max(0, from); i < Math.min(frames, to); i++) target[i] = duck;
  }
  for (const stop of stops) {
    const to = Math.round(stop * SR);
    for (let i = Math.max(0, to - Math.round(0.36 * SR)); i < Math.min(frames, to); i++) target[i] = Math.min(target[i], 0.12);
  }
  // A silence holds the music out entirely: the film's quietest moment.
  for (const [a, b] of silences) {
    for (let i = Math.max(0, Math.round(a * SR)); i < Math.min(frames, Math.round(b * SR)); i++) target[i] = 0;
  }
  // Fast down, slow up: 40 ms attack, 280 ms release.
  const down = 1 - Math.exp(-1 / (0.04 * SR));
  const up = 1 - Math.exp(-1 / (0.28 * SR));
  let g = target[0];
  let musicPower = 0;
  let voicePower = 0;
  let voiceSamples = 0;
  const stepM = music.rate / SR;
  for (let i = 0; i < frames; i++) {
    g += (target[i] - g) * (target[i] < g ? down : up);
    const a = Math.min(Math.floor(i * stepM), music.L.length - 1);
    const ml = music.L[a] * gain * g;
    const mr = music.R[a] * gain * g;
    mixL[i] += ml;
    mixR[i] += mr;
    if (target[i] === duck) {
      musicPower += ml * ml;
      voiceSamples++;
    }
  }
  for (const line of voiced) {
    for (let i = 0; i < line.audio.L.length; i++) voicePower += line.audio.L[i] ** 2 * (SR / line.audio.rate) * (line.gain ?? 1) ** 2;
  }
  if (voiceSamples) voiceToMusicDb = +(10 * Math.log10((voicePower / voiceSamples + 1e-12) / (musicPower / voiceSamples + 1e-12))).toFixed(1);
}
if (script.room) place(sfx("room.wav"), 0, script.room);
for (const bed of script.beds ?? []) {
  const span = (bed.to ?? script.duration) - (bed.from ?? 0);
  place(slice(sfx(bed.file), { trim: bed.trim, fade: bed.fade ?? [0.5, 0.5], loopTo: span }), bed.from ?? 0, bed.gain ?? 0.2);
}
for (const cue of script.sfx ?? []) {
  const audio = cue.trim || cue.pan || cue.rate || cue.fade ? slice(sfx(cue.file), cue) : sfx(cue.file);
  place(audio, cue.at, (cue.gain ?? 0.5) * (script.sfxGain ?? 1));
}
for (const line of LINES) for (const word of line.words) place(sfx("tick.wav"), word.t, script.wordTick ?? 0.08);
for (const line of voiced) place(line.audio, line.at, line.gain ?? 1);

let peak = 1e-6;
for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(mixL[i]), Math.abs(mixR[i]));
const norm = Math.min(0.89 / peak, 1.6);
const data = Buffer.alloc(frames * 4);
for (let i = 0; i < frames; i++) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixL[i] * norm)) * 32767), i * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixR[i] * norm)) * 32767), i * 4 + 2);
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
const outPath = join(project, "assets", "soundtrack.wav");
const rawPath = join(project, "assets", "soundtrack.raw.wav");
writeFileSync(rawPath, Buffer.concat([h, data]));

// Master for the web: -14 LUFS, true peak under -1 dBTP. Two-pass loudnorm stays linear when it can.
const FILTER = "loudnorm=I=-14:TP=-1.2:LRA=11";
const probe = spawnSync("ffmpeg", ["-hide_banner", "-i", rawPath, "-af", `${FILTER}:print_format=json`, "-f", "null", "-"], { encoding: "utf8" });
const report = /\{[\s\S]*\}/.exec(probe.stderr ?? "");
let master = null;
if (probe.status === 0 && report) {
  const m = JSON.parse(report[0]);
  const second = `${FILTER}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json`;
  const done = spawnSync("ffmpeg", ["-y", "-hide_banner", "-i", rawPath, "-af", second, "-ar", String(SR), "-c:a", "pcm_s16le", outPath], { encoding: "utf8" });
  const after = /\{[\s\S]*\}/.exec(done.stderr ?? "");
  if (done.status === 0 && after) {
    const a = JSON.parse(after[0]);
    master = { lufs: +a.output_i, truePeak: +a.output_tp, type: a.normalization_type };
  }
}
if (!master) {
  writeFileSync(outPath, Buffer.concat([h, data]));
  console.error("Mastering skipped: ffmpeg loudnorm failed, the unmastered mix was written.");
  process.exitCode = 1;
}
rmSync(rawPath, { force: true });

// Problems that would otherwise only be heard in the finished film.
const overrun = voiced.flatMap((l, i) => (l.at + l.audio.seconds > script.duration ? [i] : []));
const voiceClash = voiced.flatMap((l, i) => (i && l.at < voiced[i - 1].at + voiced[i - 1].audio.seconds ? [i] : []));
const overlap = LINES.flatMap((l, i) => (i && l.place === LINES[i - 1].place && l.at < LINES[i - 1].end ? [i] : []));
console.log(JSON.stringify({ lines: LINES.map((l) => [l.at, l.end, l.words.length]), overlap, voiceClash, overrun, peak: +peak.toFixed(3), voiceToMusicDb, master }));
if (overrun.length || voiceClash.length || overlap.length) {
  console.error("Fix the timings in script.json: overrun cuts a line off at the end of the film, voiceClash talks over a line, overlap stacks captions.");
  process.exitCode = 1;
}
