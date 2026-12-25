// Two beginners play the same song over a pretend connection. Do both hear the same beat, and how many of a friend's notes get through?
import { seat, robot } from './jam.mjs';
import { listen, tape, onsets, offset } from '../ear.mjs';
import { PROFILES } from '../net.mjs';
export default async X => {
  const net = process.env.NET || '5g';
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 480, h: 300, av: 0, q: 'lo', net }),
    X.player('Sam', { w: 480, h: 300, av: 5, q: 'lo', net }),
  ]);
  await Promise.all([X.enter(a), X.enter(b)]);
  for (const [p, s, h] of [
    [a, 0, 'guitar'],
    [b, 3, 'drum'],
  ]) {
    await seat(p, s);
    await p.evaluate(h => {
      G.E.render = () => {};
      G.hold(h);
      G.jam.how = 'tap';
      return G.jam.sound();
    }, h);
    await listen(p, { music: 'snd.music' });
  }
  await a.evaluate(() => {
    G.jam.starting = 'susanna';
    G.net.send({ t: 'song', s: 'susanna', len: 60000 });
  });
  await X.sleep(1300);
  await b.evaluate(() => G.jam.begin('tap'));
  await robot(a, 30, 0.04);
  await robot(b, 30, 0.04);
  await b.evaluate(() => {
    const J = G.jam,
      ev = J.event.bind(J);
    window.heard = 0;
    J.event = (c, i, e, ...r) => {
      if (c !== J.mine && c !== J.soft) window.heard++;
      return ev(c, i, e, ...r);
    };
  });
  await X.sleep(22000);
  const [ta, tb] = await Promise.all([tape(a, 'music'), tape(b, 'music')]),
    t0 = Math.max(ta[0][0][0], tb[0][0][0]) + 9000,
    o = offset(onsets(ta, t0, 12000), onsets(tb, t0, 12000));
  const st = await Promise.all(
    [a, b].map(p =>
      p.evaluate(() => ({
        good: G.jam.good,
        seen: G.jam.ci - G.jam.first,
        rtt: Math.round(G.net.rtt),
        heard: window.heard,
      })),
    ),
  );
  console.log(
    `${PROFILES[net].name}: round trip ${st[0].rtt}/${st[1].rtt} ms, the two camps hear the beat ${Math.abs(o.ms)} ms apart (match ${o.match}); Robin hit ${st[0].good} of ${st[0].seen}, Sam heard ${st[1].heard} of Robin's; Sam hit ${st[1].good} of ${st[1].seen}`,
  );
  console.log(
    Math.abs(o.ms) <= 20 && st[1].heard >= st[0].good * 0.85 ? 'PASS' : 'FAIL',
    'errors',
    a.errs.length + b.errs.length,
  );
};
