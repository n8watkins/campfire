// Drives real browsers against the real server. usage: node test/play.mjs outdir scenario.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
import { link } from './net.mjs';
const [, , out, scen] = process.argv;
fs.mkdirSync(out, { recursive: true });
const port = 9000 + (process.pid % 900);
const srv = spawn('node', [path.join(import.meta.dirname, 'srv.mjs')], {
  env: { ...process.env, PORT: port, ...(process.env.SRV ? JSON.parse(process.env.SRV) : {}) },
});
srv.stderr.on('data', d => console.log('[server]', String(d).slice(0, 900)));
await new Promise(r => srv.stdout.once('data', r));
const gl = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
];
const browsers = [];
const X = {
  port,
  out,
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  devices,
  async player(name, o = {}) {
    const b = await chromium.launch({ args: [...gl, ...(o.args || [])] });
    browsers.push(b);
    const c = await b.newContext({
      viewport: { width: o.w || 640, height: o.h || 360 },
      deviceScaleFactor: o.dpr || 1,
      permissions: ['microphone', 'camera'],
      ...(o.phone ? { hasTouch: true, isMobile: true } : {}),
      ...(o.ctx || {}),
    });
    const p = await c.newPage();
    p.name = name;
    p.errs = [];
    p.on('console', m => {
      const t = m.text();
      if (/GPU stall|READ-usage|AudioContext was not/.test(t)) return;
      if (m.type() === 'error' || m.type() === 'warning') {
        p.errs.push(t);
        console.log(`[${name}]`, t.slice(0, 500));
      }
    });
    p.on('pageerror', e => {
      p.errs.push(e.message);
      console.log(`[${name} ERR]`, (e.stack || e.message).slice(0, 900));
    });
    await p.addInitScript(
      a => {
        try {
          if (!localStorage.getItem('camp.av')) localStorage.setItem('camp.av', a);
        } catch {}
      },
      String(o.av ?? 0),
    );
    if (o.init) await p.addInitScript(o.init);
    for (const [file, subs] of Object.entries(o.patch || {}))
      await c.route('**/js/' + file, async r => {
        let b = fs.readFileSync(path.join(import.meta.dirname, '../public/js', file), 'utf8');
        for (const [a, z] of subs) {
          if (!b.includes(a)) throw new Error('patch: not found ' + a.slice(0, 60));
          b = b.replace(a, z);
        }
        const h = { ...(await r.fetch()).headers() };
        delete h['content-encoding'];
        delete h['content-length'];
        await r.fulfill({ body: b, headers: h });
      });
    if (o.route) await o.route(c);
    const L = o.net ? await link(port, o.net) : null;
    if (L) p.link = L;
    const at = `http://localhost:${L ? L.port : port}/?q=${o.q || 'lo'}${o.camp ? '&camp=' + o.camp : ''}`;
    if (o.wait === false) {
      p.goto(at).catch(() => {});
      return p;
    }
    await p.goto(at);
    await p.waitForFunction(() => window.G?.phase === 'door' || !document.body.classList.contains('loading'), null, {
      timeout: 60000,
    });
    return p;
  },
  async enter(p, voice = false) {
    await p.evaluate(v => {
      document.querySelector('#voice').checked = v;
    }, voice);
    await p.fill('#name', p.name);
    await p.click('#go');
    await p.waitForFunction(() => window.G.phase === 'camp', null, { timeout: 60000 });
    // you're in camp before your sound and microphone are ready
    if (voice === true)
      await p.waitForFunction(() => G.voice.live || G.micErr, null, { timeout: 6000 }).catch(() => {});
    else await p.waitForFunction(() => G.snd.ready || G.micErr, null, { timeout: 20000 }).catch(() => {});
  },
  /** run a line of code inside the server */
  srv: code => srv.stdin.write(code.replace(/\n/g, ' ') + '\n'),
  /** stand somewhere, facing somewhere, with the camera where you want it */
  put: (p, x, z, yaw, cy = yaw, cp = -0.12, want) =>
    p.evaluate(
      ([x, z, yaw, cy, cp, want]) => {
        const m = G.me;
        if (m.seat >= 0) {
          G.standUp();
          m.p.mode = 'stand';
          m.p.start('idle', 0.01);
        }
        m.x = x;
        m.z = z;
        m.yaw = yaw;
        m.sp = 0;
        m.p.yaw = yaw;
        m.p.pos = [x, m.p.pos[1], z];
        m.p.first = true;
        G.cam.yaw = cy;
        G.cam.pitch = cp;
        G.cam.goal = undefined;
        if (want !== undefined) G.cam.want = G.cam.dist = want;
        G.cam.snap = true;
      },
      [x, z, yaw, cy, cp, want],
    ),
  /** draw only one frame in twelve, so the game itself keeps up on a computer with no graphics card */
  light: p =>
    p.evaluate(() => {
      const E = G.E,
        r = E.render.bind(E);
      let n = 0,
        d = 0;
      window.full = 0;
      E.render = (dt, v, S) => {
        d += dt;
        if (window.full > 0) window.full--;
        else if (++n % 12) return;
        r(Math.min(d, 0.1), v, S);
        d = 0;
      };
    }),
  /** wait for time to pass in the game: slow computers run it slower than the clock on the wall */
  game: (p, s) =>
    p.evaluate(
      s =>
        new Promise(ok => {
          const t = G.t + s,
            f = () => (G.t >= t ? ok() : setTimeout(f, 30));
          f();
        }),
      s,
    ),
  acts: p => p.evaluate(() => (G.ui.acts || []).map(a => a.label)),
  shot: async (p, n) => {
    await p.evaluate(
      () =>
        new Promise(ok => {
          if (window.full === undefined) return ok();
          window.full = 3;
          const f = () => (window.full ? setTimeout(f, 20) : ok());
          f();
        }),
    );
    return p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 90, timeout: 60000 });
  },
};
let code = 0;
try {
  await (await import(pathToFileURL(path.resolve(scen)).href)).default(X);
} catch (e) {
  console.log('SCENARIO FAILED', e.stack?.slice(0, 1500) || e);
  code = 1;
}
for (const b of browsers) await b.close().catch(() => {});
srv.kill();
process.exit(code);
