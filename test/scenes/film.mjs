// Makes a stand-in for a webcam: one of our own campers acts out a script close to the lens. usage: node test/play.mjs outdir test/scenes/film.mjs  (AV=which camper)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
export const FPS = 12,
  LONG = 15;
/** what the actor does at time t: shapes 0..1, and head angles in radians */
export const script = t => {
  const w = (a, b, n = 1) => (t > a && t < b ? Math.sin(((t - a) / (b - a)) * Math.PI * n) ** 2 : 0),
    s = (a, b) => (t > a && t < b ? Math.sin(((t - a) / (b - a)) * Math.PI * 2) : 0);
  return {
    jaw: 0.75 * w(2.5, 5, 3),
    blink: w(5.3, 5.8) > 0.3 || w(6.2, 6.7) > 0.3 ? 1 : 0,
    smile: Math.min(1, 1.6 * w(7, 8.8)),
    yaw: 0.42 * s(8.8, 11.2),
    pitch: 0.26 * s(11.2, 12.6),
    roll: 0.28 * s(12.6, 14),
    brow: w(14, 14.9),
  };
};
export default async X => {
  const p = await X.player('Actor', { w: 480, h: 360, av: +(process.env.AV || 0), q: process.env.Q || 'lo' });
  await X.enter(p);
  await p.evaluate(() => {
    document.querySelector('#hud').style.opacity = 0;
    document.querySelector('#tags').style.opacity = 0;
  });
  await X.put(p, 0, 6, Math.PI, Math.PI, 0, 2);
  await X.game(p, 0.5);
  await p.evaluate(
    ([src, FPS, LONG]) => {
      const script = (0, eval)('(' + src + ')');
      window.film = [];
      const E = G.E,
        r = E.render.bind(E),
        P = G.me.p,
        qt = {
          ax: (x, y, z, a) => [x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2), Math.cos(a / 2)],
          mul: (a, b) => [
            a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
            a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
            a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
          ],
        };
      let n = -6;
      const names = Object.keys(P.b.mor).filter(k => k.length > 2);
      G.face.tick = () => {
        const s = script(Math.max(0, n + 1) / FPS),
          f = {};
        for (const k of names) f[k] = 0;
        f.JawOpen = s.jaw;
        f.EyeBlinkLeft = f.EyeBlinkRight = s.blink;
        f.MouthSmileLeft = f.MouthSmileRight = s.smile;
        f.BrowInnerUp = f.BrowOuterUpLeft = f.BrowOuterUpRight = s.brow;
        P.face = f;
        P.vis.fill(0);
        P.talk = 0;
        P.cam = {
          q: qt.mul(qt.mul(qt.ax(0, 1, 0, s.yaw), qt.ax(1, 0, 0, s.pitch)), qt.ax(0, 0, 1, s.roll)),
          p: [0, 0, 0],
          at: performance.now(),
        };
        P.cq = P.cam.q;
        P.gest = null;
        const e = P.eye;
        P.lookAt = [e[0], e[1], e[2] - 8];
      };
      E.render = (dt, v, S) => {
        const H = P.vp,
          f = [H[0], P.b.eyeY ? H[1] + P.b.eyeY : H[1] + 1.62, H[2]];
        window.fc ??= P.eye;
        const c = window.fc,
          eye = [c[0] + 0.05, c[1] - 0.02, c[2] - 0.66];
        S.lamps.push(
          { p: [c[0] - 0.5, c[1] + 0.35, c[2] - 0.9], c: [1, 0.95, 0.88], i: 3.2, r: 4 },
          { p: [c[0] + 0.8, c[1] + 0.1, c[2] - 0.8], c: [0.85, 0.92, 1], i: 1.6, r: 4 },
        );
        r(0.066, { eye, at: [c[0], c[1] - 0.03, c[2]], fov: 0.62 }, S);
        if (++n >= 0 && n < FPS * LONG) film.push(document.querySelector('#view').toDataURL('image/jpeg', 0.93));
      };
    },
    [script.toString(), FPS, LONG],
  );
  await p.waitForFunction(n => film.length >= n, FPS * LONG, { timeout: 100000 }).catch(() => {});
  const F = await p.evaluate(() => film);
  fs.mkdirSync(`${X.out}/f`, { recursive: true });
  F.forEach((d, i) =>
    fs.writeFileSync(`${X.out}/f/${String(i).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64')),
  );
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(FPS),
    '-i',
    `${X.out}/f/%04d.jpg`,
    '-vf',
    'scale=640:480',
    '-r',
    '30',
    '-c:v',
    'mjpeg',
    '-q:v',
    '3',
    `${X.out}/film.mjpeg`,
  ]);
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    `${X.out}/f/%04d.jpg`,
    '-vf',
    "select='not(mod(n\\,9))',scale=240:-1,tile=5x4",
    '-frames:v',
    '1',
    `${X.out}/film.jpg`,
  ]);
  console.log('frames', F.length, 'errors', p.errs.slice(0, 3));
};
