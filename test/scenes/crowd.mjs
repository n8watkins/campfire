// A full camp: 23 pretend campers walking, sitting, talking and playing, and one real browser. What does it cost?
import { Ghost } from '../ghost.mjs';
import { T } from '../../public/js/wire.js';
export default async X => {
  const u = `http://localhost:${X.port}`,
    p = await X.player('Robin', { w: 640, h: 360, av: 0, phone: true });
  await X.enter(p);
  await X.light(p);
  const g = [];
  for (let i = 0; i < 23; i++)
    g.push(
      await new Ghost(u, 'Camper ' + (i + 1), {
        a: i % 12,
        seat: i < 11 ? i + 1 : -1,
        hold: ['guitar', '', 'banjo', 'mug', 'drum', 'stick', 'harmonica', ''][i % 8],
      }).ready,
    );
  const one = await fetch(`${u}/who?camp=main`).then(r => r.json());
  let extra;
  try {
    extra = await new Ghost(u, 'One too many', {}).ready;
  } catch {
    /* */
  }
  let t = 0;
  const iv = setInterval(() => {
    t += 0.02;
    g.forEach((q, i) => {
      if (q.o.seat < 0) {
        const a = i * 1.7 + t * 0.25;
        q.o.x = Math.sin(a) * (4 + (i % 5));
        q.o.z = Math.cos(a) * (4 + (i % 5));
        q.o.yaw = a + 1.57;
        q.o.sp = 1.3;
      }
      if (i % 6 === 0) {
        const b = new Uint8Array(95);
        b[0] = T.AUDIO;
        b[4] = 90;
        b[3] = 0;
        q.send(b);
      }
      if (i % 4 === 0 && Math.random() < 0.04) q.bytes(T.NOTE, 4, i % 3, 1);
    });
  }, 20);
  X.srv(
    'globalThis.c0 = process.cpuUsage(); globalThis.t0 = Date.now(); globalThis.o0 = [...camp.P.values()].map(p => p.ws._socket.bytesWritten);',
  );
  await X.sleep(15000);
  X.srv(
    `const c = process.cpuUsage(c0), s = (Date.now() - t0) / 1000; const o = [...camp.P.values()].map((p, i) => (p.ws._socket.bytesWritten - o0[i]) * 8 / s / 1000); console.error('server uses ' + ((c.user + c.system) / 1e4 / s).toFixed(1) + '% of one core, sends each person ' + Math.round(o.reduce((a, b) => a + b, 0) / o.length) + ' kbit/s, memory ' + Math.round(process.memoryUsage().rss / 1e6) + ' MB');`,
  );
  await X.sleep(500);
  console.log('in camp', one.n, 'the 25th went to', extra?.hello?.camp);
  console.log(
    await p.evaluate(() => ({
      sees: G.R.size,
      drawCalls: G.E.dc,
      triangles: Math.round(G.E.tris / 1000) + 'k',
      late: Math.round(Math.max(...[...G.R.values()].map(r => r.late))),
    })),
  );
  console.log(
    await p.evaluate(
      () =>
        new Promise(ok => {
          const E = G.E,
            r = E.render;
          E.render = () => {};
          const t0 = performance.now();
          let n = 0,
            busy = 0,
            last = 0;
          const c = new MessageChannel();
          const f = () => {
            n++;
            requestAnimationFrame(f);
          };
          f();
          const obs = new PerformanceObserver(() => {});
          setTimeout(() => {
            ok({ gameLogicOnlyFps: Math.round((n / (performance.now() - t0)) * 1000) });
            E.render = r;
          }, 3000);
        }),
    ),
  );
  clearInterval(iv);
  await p.evaluate(() => {
    window.full = 3;
  });
  await X.put(p, 0, 7.5, Math.PI, Math.PI, -0.16, 3);
  await X.game(p, 0.6);
  await X.shot(p, 'crowd');
  console.log('errors', p.errs.slice(0, 3));
  for (const q of g) q.close();
  extra?.close();
};
