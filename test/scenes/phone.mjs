// What a phone shows, held both ways.
import { Ghost } from '../ghost.mjs';
import { seat } from './jam.mjs';
export default async X => {
  const land = process.env.LAND,
    n = land ? 'land' : 'port',
    p = await X.player('Sam', { ...(land ? { w: 844, h: 390 } : { w: 390, h: 844 }), phone: true, av: 5 });
  await X.shot(p, n + '-0-door');
  await X.enter(p);
  await X.light(p);
  const g = await new Ghost(`http://localhost:${X.port}`, 'Robin', { seat: 0, hold: 'guitar', a: 0 }).ready,
    u = await new Ghost(`http://localhost:${X.port}`, 'Alexandria', { x: 2, z: 3, yaw: 3.5, a: 7 }).ready;
  await X.put(p, -0.4, 4.4, Math.PI, Math.PI, -0.12, land ? 2.9 : 3.3);
  await X.game(p, 2.4);
  await X.shot(p, n + '-1-camp');
  const box = await p.evaluate(() => {
    const o = [];
    for (const e of document.querySelectorAll('#hud button, #stick, #say, #b-people')) {
      const r = e.getBoundingClientRect();
      if (r.width && getComputedStyle(e).visibility !== 'hidden')
        o.push([
          e.id || e.textContent.trim().slice(0, 18),
          Math.round(r.left),
          Math.round(r.top),
          Math.round(r.width),
          Math.round(r.height),
        ]);
    }
    return [innerWidth, innerHeight, document.documentElement.scrollWidth, o];
  });
  console.log(JSON.stringify(box));
  await p.tap('#b-people');
  await X.sleep(500);
  await X.shot(p, n + '-2-people');
  await p.evaluate(() => G.ui.close());
  await seat(p, 3);
  await p.evaluate(() => G.hold('guitar'));
  await X.sleep(500);
  await p.evaluate(() => G.jam.sheet());
  await X.sleep(500);
  await X.shot(p, n + '-3-songs');
  await p.evaluate(() => {
    G.ui.close();
    return G.jam.begin('real');
  });
  g.send({ t: 'song', s: 'clementine', len: 60000 });
  await X.sleep(8500);
  await X.shot(p, n + '-4-real');
  await p.evaluate(() => {
    G.jam.leave();
    return G.jam.begin('tap');
  });
  await X.sleep(3500);
  await X.shot(p, n + '-5-tap');
  await p.evaluate(() => {
    G.jam.leave();
  });
  g.send({ t: 'stop' }); // the one who started it
  await X.sleep(600);
  await p.evaluate(() => G.jam.begin('free'));
  await X.sleep(700);
  await X.shot(p, n + '-6-free');
  console.log('errors', p.errs.slice(0, 4));
  g.close();
  u.close();
};
