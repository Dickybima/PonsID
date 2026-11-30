// Renders brand-src/x-header.html into public/brand/ponsid-x-header*.png.
//   node brand-src/render.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

(async () => {
  const dir = __dirname;
  const mark = fs.readFileSync(path.join(dir, "..", "public", "icon.svg"), "utf8");
  const html = fs.readFileSync(path.join(dir, "x-header.html"), "utf8").replaceAll("<!--MARK-->", mark);
  const tmp = path.join(dir, ".x-header.render.html");
  fs.writeFileSync(tmp, html);
  const b = await chromium.launch();
  for (const [suffix, light, scale] of [["", false, 1], ["@2x", false, 2], ["-light", true, 1]]) {
    const p = await b.newPage({ viewport: { width: 1500, height: 500 }, deviceScaleFactor: scale });
    await p.goto("file://" + tmp);
    if (light) await p.evaluate(() => document.body.classList.add("light"));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(dir, "..", "public", "brand", `ponsid-x-header${suffix}.png`) });
    await p.close();
  }
  // Link preview card (Open Graph / X card), 1200x630.
  const og = fs.readFileSync(path.join(dir, "og.html"), "utf8").replaceAll("<!--MARK-->", mark);
  const ogTmp = path.join(dir, ".og.render.html");
  fs.writeFileSync(ogTmp, og);
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto("file://" + ogTmp);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(dir, "..", "public", "brand", "ponsid-og.png") });
  fs.unlinkSync(ogTmp);
  await b.close();
  fs.unlinkSync(tmp);
  console.log("done");
})();
