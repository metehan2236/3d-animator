#!/usr/bin/env node
// Measures the look of chosen moments in a video, so a render can be held against a reference
// with numbers instead of impressions. Needs ffmpeg and ffprobe on PATH.
// Usage: node look-stats.mjs <video> <t1,t2,...> [crop=w:h:x:y]
//
// Output per moment: black = % of pixels near black, bright = % near white,
// luma = average brightness (0-255), sat = average saturation, warm = red minus blue average.
import { spawnSync } from "node:child_process";

const [video, times, cropArg] = process.argv.slice(2);
if (!video || !times) {
  console.error("Usage: node look-stats.mjs <video> <t1,t2,...> [crop=w:h:x:y]");
  process.exit(2);
}
const crop = cropArg?.startsWith("crop=") ? `${cropArg},` : "";
const W = 160;
const H = 90;

function frame(t, format, bytes) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", video, "-frames:v", "1", "-vf", `${crop}scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", format, "-"], { maxBuffer: 1 << 24 });
  if (r.status !== 0 || r.stdout.length < W * H * bytes) {
    throw new Error(`Could not read a frame at ${t}s: ${r.stderr?.toString().trim()}`);
  }
  return r.stdout;
}

const rows = times.split(",").map(Number).map((t) => {
  const px = frame(t, "rgb24", 3);
  let black = 0;
  let bright = 0;
  let luma = 0;
  let sat = 0;
  let warm = 0;
  const n = W * H;
  for (let i = 0; i < n; i++) {
    const R = px[i * 3];
    const G = px[i * 3 + 1];
    const B = px[i * 3 + 2];
    const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    const max = Math.max(R, G, B);
    luma += y;
    sat += max === 0 ? 0 : (max - Math.min(R, G, B)) / max;
    warm += R - B;
    if (y < 20) black++;
    if (y > 225) bright++;
  }
  return { t, black: +((black / n) * 100).toFixed(1), bright: +((bright / n) * 100).toFixed(1), luma: +(luma / n).toFixed(1), sat: +((sat / n) * 100).toFixed(1), warm: +(warm / n).toFixed(1) };
});
console.table(rows);
