#!/usr/bin/env node
// Full-film check, run before showing anything to the user.
// Usage: node qa-film.mjs <video> [--script script.json] [--out qa] [--earshot <python>] [--whisper <python>]
//
// Writes frame sheets to look at, and prints machine findings: black frames, frozen stretches,
// sudden flashes that are not cuts, missing audio, level problems, and (when the tools are there)
// what the voice actually says against the script, and earshot's scorecard.
// Exit code 1 means something needs fixing. Empty sheets of findings still need your eyes.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const video = args[0];
if (!video || !existsSync(video)) {
  console.error("Usage: node qa-film.mjs <video> [--script script.json] [--out qa] [--earshot <python>] [--whisper <python>]");
  process.exit(2);
}
const out = resolve(opt("out", "qa"));
mkdirSync(out, { recursive: true });
const findings = [];
const run = (cmd, a) => spawnSync(cmd, a, { encoding: "utf8", maxBuffer: 1 << 28 });

// ---------- basics ----------
const probe = JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate", "-of", "json", video]).stdout);
const duration = +probe.format.duration;
const vStream = probe.streams.find((s) => s.codec_type === "video");
if (!probe.streams.some((s) => s.codec_type === "audio")) findings.push("NO AUDIO stream in the file");
console.log(`video: ${duration.toFixed(2)} s, ${vStream.width}x${vStream.height}, ${vStream.r_frame_rate} fps`);

// ---------- sheets: every moment, for your eyes ----------
const perSheet = 30;
const rate = 4;
const chunk = perSheet / rate;
const sheets = [];
for (let i = 0; i * chunk < duration; i++) {
  const path = join(out, `sheet-${String(i).padStart(2, "0")}.jpg`);
  run("ffmpeg", ["-y", "-v", "error", "-ss", String(i * chunk), "-t", String(chunk), "-i", video, "-vf", `fps=${rate},scale=480:-1,tile=6x5`, "-frames:v", "1", path]);
  sheets.push(path);
}

// ---------- picture ----------
const filterLog = run("ffmpeg", ["-hide_banner", "-i", video, "-vf", "blackdetect=d=0.08:pix_th=0.05,freezedetect=n=0.0015:d=0.7,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-an", "-f", "null", "-"]);
const log = `${filterLog.stderr}\n${filterLog.stdout}`;
for (const m of log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) {
  if (+m[1] > 0.5 && +m[2] < duration - 0.6) findings.push(`black frames ${(+m[1]).toFixed(2)}-${(+m[2]).toFixed(2)} s`);
}
const freezeStarts = [...log.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
const freezeLens = [...log.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => +m[1]);
freezeStarts.forEach((s, i) => findings.push(`picture frozen from ${s.toFixed(2)} s for ${(freezeLens[i] ?? 0).toFixed(2)} s (fine only if the shot is meant to hold)`));
// Single-frame flashes: a frame much brighter than both neighbours, often a broken pass or a seam.
const yavg = [...log.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]);
const fps = yavg.length / duration;
for (let i = 2; i < yavg.length - 2; i++) {
  const around = (yavg[i - 2] + yavg[i + 2]) / 2;
  const nearby = Math.abs(yavg[i - 1] - yavg[i + 1]);
  if (Math.abs(yavg[i] - around) > 28 && nearby < 12) findings.push(`one-frame brightness spike at ${(i / fps).toFixed(2)} s (${yavg[i].toFixed(0)} against ${around.toFixed(0)})`);
}

// ---------- sound levels ----------
const vol = run("ffmpeg", ["-hide_banner", "-i", video, "-af", "ebur128=peak=true", "-vn", "-f", "null", "-"]).stderr;
const summary = vol.slice(vol.lastIndexOf("Summary:"));
const lufs = +(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1] ?? NaN);
const peak = +(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1] ?? NaN);
console.log(`sound: ${lufs} LUFS, true peak ${peak} dBFS`);
if (lufs < -16 || lufs > -11) findings.push(`loudness ${lufs} LUFS, aim for about -14`);
if (peak > 0) findings.push(`true peak ${peak} dBFS clips on playback`);

// ---------- does the voice say the script? ----------
const whisperPy = opt("whisper", process.env.QA_WHISPER_PYTHON);
const scriptPath = opt("script");
if (whisperPy && scriptPath && existsSync(scriptPath)) {
  const wav = join(out, "voice-check.wav");
  run("ffmpeg", ["-y", "-v", "error", "-i", video, "-vn", "-ac", "1", "-ar", "16000", wav]);
  const code = "import sys\nfrom faster_whisper import WhisperModel\nm=WhisperModel('small.en',device='cpu',compute_type='int8')\nfor s in m.transcribe(sys.argv[1],language='en')[0]: print(f'{s.start:.2f}|{s.text.strip()}')\n";
  const pyFile = join(out, "transcribe.py");
  writeFileSync(pyFile, code);
  const heard = run(whisperPy, [pyFile, wav]).stdout.trim();
  const clean = (s) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const heardWords = clean(heard.replace(/\d+\.\d+\|/g, " "));
  const wanted = JSON.parse(readFileSync(scriptPath, "utf8")).lines.flatMap((l) => clean(l.text));
  const have = new Set(heardWords);
  const missing = wanted.filter((w) => !have.has(w));
  writeFileSync(join(out, "transcript.txt"), heard);
  console.log(`voice: heard ${heardWords.length} of ${wanted.length} expected words`);
  if (missing.length) findings.push(`words not heard (masked, cut off or misread): ${[...new Set(missing)].join(", ")}`);
} else if (!whisperPy) {
  console.log("voice: skipped (pass --whisper <python with faster_whisper> and --script)");
}

// ---------- earshot's listening ----------
const earPy = opt("earshot", process.env.QA_EARSHOT_PYTHON);
if (earPy) {
  const report = run(earPy, ["-m", "earshot", "critique", video, "--json"]);
  try {
    const c = JSON.parse(report.stdout);
    writeFileSync(join(out, "earshot-critique.json"), report.stdout);
    console.log(`earshot: ${c.verdict}, ${c.in_range}/${c.scored} metrics in range`);
    for (const a of c.actions ?? []) {
      if (a.weight === "critical" || a.weight === "major") findings.push(`earshot ${a.weight}: ${a.action}`);
      else console.log(`  note: ${a.action}`);
    }
  } catch {
    console.log("earshot: could not read the critique");
  }
  run(earPy, ["-m", "earshot", "sheet", video, "-o", join(out, "sound-sheet.png"), "--detail", "low"]);
} else {
  console.log("earshot: skipped (pass --earshot <python with earshot>)");
}

console.log(`\nsheets to look at (${rate} frames per second):\n${sheets.join("\n")}`);
if (findings.length) {
  console.log("\nFINDINGS:");
  for (const f of findings) console.log(` - ${f}`);
  process.exitCode = 1;
} else {
  console.log("\nno machine findings. Now look at every sheet.");
}
