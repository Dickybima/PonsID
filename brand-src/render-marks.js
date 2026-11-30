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
const geist = (f) => "file://" + path.join(root, "node_modules", "geist", "dist", "fonts", f);
const font = (f) => "file://" + path.join(root, "node_modules", "@fontsource", "instrument-serif", "files", f);

const wordmark = (bg, ink, accent, chipInk = bg) => `<!doctype html><html><head><style>
@font-face { font-family: GeistW; font-weight: 600; src: url(${geist("geist-sans/Geist-SemiBold.woff2")}); }
@font-face { font-family: GeistMonoW; font-weight: 600; src: url(${geist("geist-mono/GeistMono-SemiBold.woff2")}); }
html, body { margin: 0; width: 1200px; height: 400px; background: ${bg}; }
body { display: flex; align-items: center; justify-content: center; gap: 40px; }
svg { width: 200px; height: 200px; }
.w { font: 600 140px/1 GeistW; color: ${ink}; letter-spacing: -0.045em; display: flex; align-items: center; }
.w b { font: 600 .42em/1 GeistMonoW; letter-spacing: 0; background: ${accent}; color: ${chipInk}; border-radius: .28em; padding: .22em .34em; margin-left: .22em; }
</style></head><body>${mark}<span class="w">pons<b>ID</b></span></body></html>`;

(async () => {
  const b = await chromium.launch();
  const shot = async (html, w, h, file, transparent = false, clip = undefined) => {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    // Load from a file so the file:// font URLs resolve.
    const tmp = path.join(__dirname, `.${file}.render.html`);
    fs.writeFileSync(tmp, html);
    await p.goto("file://" + tmp);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(200);
    await p.screenshot({ path: out(file), omitBackground: transparent, clip });
    await p.close();
    fs.unlinkSync(tmp);
  };
  const svgPage = (svg, size) =>
    `<html><body style="margin:0">${svg.replace(/<svg /, `<svg style="width:${size}px;height:${size}px;display:block" `)}</body></html>`;
  await shot(svgPage(mark, 512), 512, 512, "ponsid-mark-512.png", true);
  await shot(svgPage(avatar, 1000), 1000, 1000, "ponsid-avatar-x.png");
  await shot(wordmark("#f5f6f0", "#110e08", "#110e08"), 1200, 400, "ponsid-wordmark.png");
  await shot(wordmark("#110e08", "#f5f5ec", "#ccff00"), 1200, 400, "ponsid-wordmark-dark.png");
  // Transparent, for dark login modals (Privy).
  await shot(wordmark("transparent", "#f5f5ec", "#ccff00", "#110e08"), 1200, 400, "ponsid-wordmark-transparent.png", true, { x: 247, y: 90, width: 707, height: 220 });
  await b.close();
  console.log("done");
})();
