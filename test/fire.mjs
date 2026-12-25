// film strip of the fire: node fire.mjs out level [set json]
import { serve } from './serve.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [, , out, level = 1, n = 8, w = 360, h = 460, q = 'hi'] = process.argv;
const s = await serve(0),
  port = s.address().port;
const b = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('pageerror', e => console.log(e.message));
p.on('console', m => {
  if (/ERR|INVALID|rror/.test(m.text())) console.log(m.text().slice(0, 500));
});
await p.goto(`http://localhost:${port}/dev.html?q=${q}`);
await p.waitForFunction(() => window.ok || window.fail);
console.log(await p.evaluate(() => window.fail || 'ok'));
await p.evaluate(l => warm(75, l), +level);
for (let i = 0; i < n; i++) {
  const r = await p.evaluate(l => {
    warm(4, l);
    return go({ eye: [0.4, 1.15, 3.1], at: [0, 0.78, 0], fov: (44 * Math.PI) / 180 }, { level: l }, 1);
  }, +level);
  fs.writeFileSync(`${out}_${i}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
  if (i === n - 1) console.log(JSON.stringify(r.r));
}
await b.close();
s.close();
