// usage: node shot.mjs outprefix '[{"eye":[..],"at":[..],"fov":55,"level":1}]' w h tier warmFrames
import { serve } from './serve.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [, , out, spec = '[]', w = 960, h = 540, q = 'hi', warm = 90] = process.argv;
const s = await serve(0),
  port = s.address().port;
const b = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', m => {
  if (!/GPU stall/.test(m.text())) console.log('[page]', m.text().slice(0, 700));
});
p.on('pageerror', e => console.log('[err]', e.message.slice(0, 900)));
const T = Date.now();
await p.goto(`http://localhost:${port}/dev.html?q=${q}`);
await p.waitForFunction(() => window.ok || window.fail, null, { timeout: 60000 });
const f = await p.evaluate(() => window.fail);
if (f) {
  console.log('FAIL', f.slice(0, 3000));
  await b.close();
  s.close();
  process.exit(1);
}
await p.evaluate(n => warm(n), +warm);
console.log('ready', Date.now() - T + 'ms');
for (const [i, c] of JSON.parse(spec).entries()) {
  const r = await p.evaluate(
    async ({ c }) => {
      try {
        if (c.crew) await crew(c.crew);
        if (c.bear) await bearSet(c.bear);
        const L = folk.length || window.beast ? live(c.live ?? 30) : {};
        E.expo = c.expo || E.expo;
        Object.assign(E, c.set || {});
        return go(
          { eye: c.eye, at: c.at, fov: ((c.fov || 55) * Math.PI) / 180 },
          { ...L, level: c.level ?? 1, lamps: c.lamps ?? window.LAMPS ?? [] },
          c.n || 1,
        );
      } catch (e) {
        return { r: String(e.stack || e).slice(0, 2500) };
      }
    },
    { c },
  );
  console.log(i, JSON.stringify(r.r));
  if (r.url) fs.writeFileSync(`${out}_${i}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
}
await b.close();
s.close();
