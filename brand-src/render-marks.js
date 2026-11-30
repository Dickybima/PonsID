// Renders the logo PNGs in public/brand from public/icon.svg and ponsid-avatar-x.svg:
// ponsid-mark-512.png, ponsid-avatar-x.png, ponsid-wordmark.png (light) and ponsid-wordmark-dark.png.
//   node brand-src/render-marks.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = (f) => path.join(root, "public", "brand", f);
const mark = fs.readFileSync(path.join(root, "public", "icon.svg"), "utf8");
const avatar = fs.readFileSync(out("ponsid-avatar-x.svg"), "utf8");
const font = (f) => "file://" + path.join(root, "node_modules", "@fontsource", "instrument-serif", "files", f);

const wordmark = (bg, ink, accent) => `<!doctype html><html><head><style>
@font-face { font-family: IS; src: url(${font("instrument-serif-latin-400-normal.woff2")}); }
@font-face { font-family: IS; font-style: italic; src: url(${font("instrument-serif-latin-400-italic.woff2")}); }
html, body { margin: 0; width: 1200px; height: 400px; background: ${bg}; }
body { display: flex; align-items: center; justify-content: center; gap: 40px; }
svg { width: 200px; height: 200px; }
.w { font: 400 150px/1 IS; color: ${ink}; letter-spacing: -0.02em; }
.w i { color: ${accent}; }
</style></head><body>${mark}<span class="w">Pons<i>ID</i></span></body></html>`;

(async () => {
  const b = await chromium.launch();
  const shot = async (html, w, h, file, transparent = false) => {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.setContent(html);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(200);
    await p.screenshot({ path: out(file), omitBackground: transparent });
    await p.close();
  };
  const svgPage = (svg, size) =>
    `<html><body style="margin:0">${svg.replace(/<svg /, `<svg style="width:${size}px;height:${size}px;display:block" `)}</body></html>`;
  await shot(svgPage(mark, 512), 512, 512, "ponsid-mark-512.png", true);
  await shot(svgPage(avatar, 1000), 1000, 1000, "ponsid-avatar-x.png");
  await shot(wordmark("#f5f6f0", "#110e08", "#00a805"), 1200, 400, "ponsid-wordmark.png");
  await shot(wordmark("#110e08", "#f5f5ec", "#ccff00"), 1200, 400, "ponsid-wordmark-dark.png");
  await b.close();
  console.log("done");
})();
