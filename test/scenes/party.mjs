// Four real browsers in one camp, on different connections: do they see and hear each other, and stay together in a song?
import { seat, robot } from './jam.mjs';
export default async X => {
  const ok = (n, v, note = '') =>
      console.log(v ? 'PASS' : 'FAIL', n, typeof note === 'string' ? note : JSON.stringify(note)),
    o = { w: 320, h: 240, q: 'lo' },
    P = await Promise.all([
      X.player('Robin', { ...o, av: 0, net: '5g' }),
      X.player('Sam', { ...o, av: 5, net: 'phone', phone: true }),
      X.player('June', { ...o, av: 7, net: '5g', phone: true }),
      X.player('Theo', { ...o, av: 3, net: 'phone' }),
    ]),
    all = f => Promise.all(P.map((p, i) => p.evaluate(f, i)));
  await Promise.all(P.map(p => X.enter(p, true)));
  await all(() => {
    G.E.render = () => {};
  });
  for (const [i, p] of P.entries()) await seat(p, i * 2);
  const hears = all(
    () =>
      new Promise(done => {
        const H = {},
          t = setInterval(() => {
            for (const r of G.R.values()) if ((G.voice.sp.get(r.id)?.lv || 0) > 0.02) H[r.name] = (H[r.name] || 0) + 1;
          }, 50);
        setTimeout(() => (clearInterval(t), done(H)), 6000);
      }),
  );
  await X.sleep(3000);
  const sees = await all(() => [...G.R.values()].map(r => [r.name, r.seat, !!r.p]));
  ok(
    'everybody sees the other three, in their seats',
    sees.every(
      (L, i) =>
        L.length === 3 && L.every(([n, s, there]) => there && s === ['Robin', 'Sam', 'June', 'Theo'].indexOf(n) * 2),
    ),
    sees.map(L => L.map(q => q.slice(0, 2).join(' ')).join(', ')).join(' | '),
  );
  const H = await hears;
  ok(
    'everybody hears the other three',
    H.every(h => Object.keys(h).length === 3),
    H,
  );
  await all(() => G.voice.stop());

  // one song, four instruments
  await all(i => {
    G.hold(['guitar', 'harmonica', 'drum', 'banjo'][i]);
    return G.jam.sound();
  });
  await P[0].evaluate(() => {
    G.jam.asked = 'tap';
    G.net.send({ t: 'song', s: 'susanna' });
  });
  await X.sleep(1200);
  for (const p of P.slice(1)) await p.evaluate(() => G.jam.begin('tap'));
  for (const p of P) await robot(p, 25, 0.1);
  await X.sleep(3000);
  const beats = await all(
    () =>
      new Promise(done => {
        const L = [],
          t = setInterval(
            () =>
              L.push(G.jam.beat(G.jam.now()) * (60000 / G.jam.S.L.bpm) - (performance.timeOrigin + performance.now())),
            40,
          );
        setTimeout(() => (clearInterval(t), done(L.sort((a, b) => a - b)[L.length >> 1])), 1500);
      }),
  );
  const apart = Math.max(...beats) - Math.min(...beats);
  ok('the song is in the same place for all four', apart < 25, `${apart.toFixed(0)} ms apart at most`);
  await X.sleep(5000);
  const play = await all(() => ({
    hits: G.jam.good,
    with: [...G.jam.who.values()].map(q => +q.trust.toFixed(1)),
  }));
  ok(
    'all four play, and hear the others play',
    play.every(q => q.hits > 2 && q.with.length === 3 && q.with.every(t => t > 0.4)),
    play,
  );

  // one goes home
  await P[3].close();
  await X.sleep(2500);
  P.pop();
  const left = await all(() => [...G.R.values()].map(r => r.name).join());
  ok(
    'someone who closes the page is gone for the rest',
    left.every(s => !s.includes('Theo') && s.split(',').length === 2),
    left,
  );
  console.log('errors', JSON.stringify(P.flatMap(p => p.errs).slice(0, 4)));
};
