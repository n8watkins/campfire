// Pictures of the things you can do. PART=door, a, b, c or d, so they can run side by side.
import { Ghost } from '../ghost.mjs';
import { seat } from './jam.mjs';
import { T } from '../../public/js/wire.js';
export default async X => {
  const part = process.env.PART || 'a',
    u = `http://localhost:${X.port}`,
    big = { w: part === 'door' ? 900 : 640, h: part === 'door' ? 562 : 400, dpr: 2, q: 'hi' };
  const friends = await Promise.all(
    [
      ['Ellie', 6, 'drum', 1],
      ['June', 9, 'banjo', 9],
      ['Theo', 2, part === 'a' ? 'mug' : 'stick', 6],
      ['Marcus', 3, 'harmonica', 0],
    ].map(
      ([n, s, h, a]) =>
        new Ghost(u, n, { seat: s, hold: h, a, mallow: h === 'stick', roast: h === 'stick', toast: 0.5 }).ready,
    ),
  );
  const p = await X.player('Sam', { ...big, av: part === 'a' ? 5 : part === 'c' ? 8 : part === 'd' ? 7 : 2 }),
    sharp = () =>
      p.evaluate(() => {
        Object.defineProperty(G.E, 'scale', { get: () => 1, set() {} });
      });
  if (part === 'door') {
    await sharp();
    await X.sleep(3500);
    await X.shot(p, 'tour-1-door');
  } else if (part === 'a') {
    await X.enter(p);
    await X.light(p);
    await sharp();
    await X.game(p, 0.6);
    await seat(p, 10);
    await p.evaluate(() => {
      G.hold('stick');
      G.me.mallow = true;
      G.me.roast = true;
      G.me.toast = 0.5;
      G.cam.yaw = Math.PI - 0.25;
      G.cam.pitch = -0.16;
      G.cam.want = 1.9;
    });
    await X.game(p, 1.6);
    await p.evaluate(() => {
      G.me.toast = 0.55;
    });
    await X.shot(p, 'tour-2-marshmallow');
    console.log('by the fire', await X.acts(p));
    const z = await p.evaluate(async () => (await import('/js/world.js')).shoreZ(3));
    await p.evaluate(() => G.putAway());
    await X.put(p, 3, z + 1.6, Math.PI, Math.PI + 0.35, -0.1, 2.6);
    await X.game(p, 0.6);
    await p.evaluate(() => G.ui.acts.find(a => a.id === 'skip')?.fn());
    await X.game(p, 1.0);
    await X.shot(p, 'tour-3-lake');
    console.log('at the lake', await X.acts(p));
  } else if (part === 'b') {
    await X.enter(p);
    await X.light(p);
    await sharp();
    const P = await p.evaluate(async () => (await import('/js/world.js')).PILE);
    await X.put(p, P.x + 0.9, P.z, 0);
    await X.sleep(500);
    await p.evaluate(() => {
      G.net.send({ t: 'take' });
      G.hold('log');
    });
    await X.sleep(200);
    await X.put(p, 0.4, 2.3, Math.PI, Math.PI + 0.5, -0.2, 2.5);
    await X.game(p, 0.9);
    console.log('at the fire', await X.acts(p));
    await p.keyboard.press('KeyE');
    await X.game(p, 0.3);
    await X.shot(p, 'tour-4-log');
  } else if (part === 'c') {
    await X.enter(p);
    await X.light(p);
    await sharp();
    await X.put(p, 1, 9.5, 0, 0, -0.03, 1.9);
    await X.game(p, 0.5);
    await p.keyboard.press('KeyF');
    await X.game(p, 1.0);
    X.srv(
      'const b = camp.bear; b.come(); b.spook = () => {}; b.x = 1.9; b.z = 15.6; b.yaw = 3.14; b.victim = [...camp.P.values()].find(p => p.name === "Sam").id; b.set(BEAR.watch);',
    );
    await X.sleep(500);
    await p.evaluate(() => {
      const a = G.beast.at;
      if (a) G.cam.yaw = Math.atan2(a[0] - G.me.x, a[2] - G.me.z) + 0.1;
    });
    await X.game(p, 0.5);
    await X.shot(p, 'tour-6-bear');
    console.log('bear', await p.evaluate(() => [G.bear?.st, G.me.out, document.querySelector('#say').textContent]));
    X.srv('camp.bear.set(BEAR.gone);');
    await p.keyboard.press('KeyF');
  } else {
    await X.enter(p);
    await X.light(p);
    await sharp();
    await seat(p, 10);
    await p.evaluate(() => {
      G.hold('guitar');
      G.cam.yaw = Math.PI - 0.1;
      G.cam.pitch = -0.12;
      G.cam.want = 2.1;
      return G.jam.sound().then(() => {
        G.jam.lvl = 1;
        G.jam.how = 'tap';
        G.jam.starting = 'clementine';
        G.net.send({ t: 'song', s: 'clementine', len: 60000 });
      });
    });
    for (const [i, k] of [
      [0, 2],
      [1, 1],
      [3, 3],
    ])
      friends[i].bytes(T.NOTE, 6, k, 0);
    await X.sleep(15000);
    await p.evaluate(() => {
      G.jam.tap(1);
      G.jam.spark(1, 1.4);
    });
    await X.shot(p, 'tour-5-song');
  }
  console.log(part, 'errors', p.errs.slice(0, 4));
  for (const f of friends) f.close();
};
