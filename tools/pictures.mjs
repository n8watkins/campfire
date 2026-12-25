// Draws the app icons from the SVG, and the share picture from a screenshot of the game.
// usage: node tools/pictures.mjs path/to/screenshot.jpg
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'),
  root = path.resolve(import.meta.dirname, '../public'),
  svg = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8'),
  b = await chromium.launch(),
  data = (f, t) => `data:${t};base64,${fs.readFileSync(f).toString('base64')}`;
for (const [n, pad, bg] of [
  [180, 0.07, '#0a111d'],
  [192, 0, 'transparent'],
  [512, 0, 'transparent'],
]) {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.setContent(
    `<style>html,body{margin:0;background:${bg}}svg{display:block;width:${100 - pad * 200}%;margin:${pad * 100}%}</style>${svg}`,
  );
  await p.screenshot({ path: path.join(root, `assets/icon-${n}.png`), omitBackground: bg === 'transparent' });
  await p.close();
}
if (process.argv[2]) {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.setContent(
    `<style>@font-face{font-family:NP;src:url(${data(path.join(root, 'fonts/national-park.woff2'), 'font/woff2')});font-weight:200 800}html,body{margin:0}body{width:1200px;height:630px;background:url(${data(process.argv[2], 'image/jpeg')}) 50% 58%/cover;font-family:NP;color:#f1eee4;position:relative}h1{position:absolute;left:58px;top:40px;margin:0;font-size:92px;font-weight:800;line-height:.95;letter-spacing:-.5px;text-shadow:0 2px 6px #000,0 0 50px rgba(0,0,0,.8)}</style><h1>Camp<br>Nightlong</h1>`,
  );
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(root, 'assets/card.jpg'), type: 'jpeg', quality: 84 });
}
await b.close();
