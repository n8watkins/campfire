// A picture of a full camp singing, from a computer and a phone.
import { Ghost } from '../ghost.mjs';
import { seat } from './jam.mjs';
import { T } from '../../public/js/wire.js';
export default async X => {
  const u = `http://localhost:${X.port}`,
    phone = process.env.PHONE;
  const p = await X.player('Robin', {
    ...(phone ? { w: 390, h: 844, phone: true, q: 'hi' } : { w: 1100, h: 660, q: 'hi' }),
    av: phone ? 5 : 0,
    dpr: 2,
  });
  await X.enter(p);
  const G = await Promise.all(
    [
      ['Sam', 3, 'harmonica', 5],
      ['Ellie', 6, 'drum', 1],
      ['Theo', 2, 'stick', 6],
      ['June', 9, 'banjo', 7],
    ].map(
      ([n, s, h, a]) =>
        new Ghost(u, n, { seat: s, hold: h, a, mallow: h === 'stick', roast: h === 'stick', toast: 0.5 }).ready,
    ),
  );
  await seat(p, phone ? 10 : 0);
  await p.evaluate(ph => {
    Object.defineProperty(G.E, 'scale', { get: () => 1, set() {} });
    G.hold('guitar');
    if (ph) {
      G.cam.yaw = Math.PI;
    } else {
      G.cam.yaw -= 0.12;
    }
    G.cam.want = ph ? 2.2 : 2.5;
    return G.jam.sound().then(() => {
      G.jam.lvl = 1;
      G.jam.how = 'tap';
      G.jam.starting = 'clementine';
      G.net.send({ t: 'song', s: 'clementine', len: 60000 });
    });
  }, phone);
  for (const [i, g] of G.entries()) if (i !== 2) g.bytes(T.NOTE, 6, { harmonica: 3, drum: 2, banjo: 1 }[g.o.hold], 0);
  await X.sleep(15500);
  await p.evaluate(() => {
    G.jam.tap(2);
    G.jam.spark(2, 1.4);
  });
  await X.shot(p, phone ? 'band-phone' : 'band');
  for (const g of G) g.close();
};
