// Renders a video page to public/brand/*.mp4 (1920x1080, 30 fps, with a synthesized pad).
//   node brand-src/video/render.js                              promo.html -> ponsid-promo.mp4
//   node brand-src/video/render.js --src update.html --out ponsid-update.mp4
//   add --stills for a few stills only, for checking; --live sets the coin video's end label to LIVE
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const FPS = 30;
const dir = __dirname;
const root = path.join(dir, "..", "..");
const work = process.env.WORK_DIR || path.join(dir, ".frames");

function music(seconds, file) {
  // Soft synth pad: four chords (Am, F, C, G), slow attack/release, light shimmer, fade in and out.
  const rate = 44100, n = Math.floor(seconds * rate);
  const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 261.63, 329.63], [196, 246.94, 293.66]];
  const len = seconds / chords.length;
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const c = Math.min(chords.length - 1, Math.floor(t / len));
    const local = t - c * len;
    const env = Math.min(1, local / 1.2) * Math.min(1, (len - local) / 1.2 + 0.25);
    let v = 0;
    for (const f of chords[c]) v += Math.sin(2 * Math.PI * f * t) * 0.5 + Math.sin(2 * Math.PI * f * 2 * t + 0.5) * 0.12;
    v += Math.sin(2 * Math.PI * chords[c][0] / 2 * t) * 0.6; // bass
    v *= 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.25 * t) * 0.3 + 0.35;
    const fade = Math.min(1, t / 1.5) * Math.min(1, (seconds - t) / 2);
    const s = Math.max(-1, Math.min(1, v * env * fade * 0.12));
    const l = Math.round(s * 32767);
    const r = Math.round(Math.max(-1, Math.min(1, s * 0.96 + Math.sin(2 * Math.PI * 0.1 * t) * s * 0.04)) * 32767);
    data.writeInt16LE(l, i * 4);
    data.writeInt16LE(r, i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
}

(async () => {
  const stills = process.argv.includes("--stills");
  const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
  const src = arg("--src", "promo.html");
  const outName = arg("--out", "ponsid-promo.mp4");
  fs.mkdirSync(work, { recursive: true });
  const mark = fs.readFileSync(path.join(root, "public", "icon.svg"), "utf8");
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const live = process.argv.includes("--live");
  await p.addInitScript(([m, l]) => { window.__CAPTURE = true; window.__MARK = m; window.__LIVE = l; }, [mark, live]);
  await p.goto("file://" + path.join(dir, src));
  await p.evaluate(() => document.fonts.ready);
  const duration = await p.evaluate(() => window.DURATION);

  if (stills) {
    const times = (await p.evaluate(() => window.STILLS)) || [1.6, 3.2, 5.4, 8.8, 12.4, 14.6, 16.2, 18.8, 23.2, 26.8, 31.5];
    for (const t of times) {
      await p.evaluate((x) => window.render(x), t);
      await p.screenshot({ path: path.join(work, `still-${t}.png`) });
    }
    await b.close();
    console.log("stills in", work);
    return;
  }

  const frames = Math.round(duration * FPS);
  for (let i = 0; i < frames; i++) {
    await p.evaluate((x) => window.render(x), i / FPS);
    await p.screenshot({ path: path.join(work, `f${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 92 });
    if (i % 150 === 0) console.log(`frame ${i}/${frames}`);
  }
  await b.close();

  const wav = path.join(work, "music.wav");
  music(duration, wav);
  const out = path.join(root, "public", "brand", outName);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", path.join(work, "f%05d.jpg"), "-i", wav,
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    "-c:a", "aac", "-b:a", "160k", "-shortest", out], { stdio: "inherit" });
  console.log("wrote", out);
})();
