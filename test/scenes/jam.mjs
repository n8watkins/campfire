// Two players, one song. A robot taps each part with a human amount of slop.
export const seat = (p, i) =>
  p.evaluate(i => {
    const s = G.seats[i];
    const m = G.me;
    m.x = s.x + Math.sin(s.yaw) * 0.4;
    m.z = s.z + Math.cos(s.yaw) * 0.4;
    m.p.pos = [m.x, 0, m.z];
    m.p.first = true;
    G.cam.snap = true;
    G.sitOn(i);
  }, i);
export const robot = (p, slop = 35, miss = 0) =>
  p.evaluate(
    ([slop, miss]) => {
      const J = G.jam;
      clearInterval(window.bot);
      const done = new Set();
      window.bot = setInterval(() => {
        if (J.mode !== 'tap' || !J.S) return;
        const now = J.now();
        J.ch.forEach((e, i) => {
          if (i < J.first || e.st || done.has(i)) return;
          const due = J.ms(e.b) + J.out - now;
          if (due < 60 && due > -200) {
            done.add(i);
            if (Math.random() < miss) return;
            setTimeout(() => J.tap(e.l), Math.max(0, due + (Math.random() - 0.5) * 2 * slop));
          }
        });
      }, 15);
    },
    [slop, miss],
  );
export default async X => {
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 960, h: 600, av: 0 }),
    X.player('Sam', { w: 390, h: 844, phone: true, av: 5 }),
  ]);
  await X.enter(a);
  await X.enter(b);
  await seat(a, 0);
  await seat(b, 3);
  await X.sleep(1500);
  await a.evaluate(() => G.hold('guitar'));
  await b.evaluate(() => G.hold('harmonica'));
  await X.sleep(600);
  await a.evaluate(() => G.jam.sheet());
  await X.sleep(700);
  await X.shot(a, 'jam-sheet');
  await a.evaluate(() => G.ui.close());
  await a.evaluate(() => {
    G.jam.how = 'tap';
    return G.jam.sound().then(() => {
      G.jam.starting = 'clementine';
      G.net.send({ t: 'song', s: 'clementine', len: 60000 });
    });
  });
  await b.evaluate(() => G.jam.sound());
  await X.sleep(1500);
  await b.evaluate(() => G.jam.begin('tap'));
  await robot(a);
  await robot(b);
  await X.sleep(9500);
  await X.shot(a, 'jam-a1');
  await X.shot(b, 'jam-b1');
  await X.sleep(2500);
  await X.shot(a, 'jam-a2');
  await X.shot(b, 'jam-b2');
  for (const p of [a, b])
    console.log(
      p.name,
      await p.evaluate(() => ({
        mode: G.jam.mode,
        good: G.jam.good,
        streak: G.jam.streak,
        beat: +G.jam.beat(G.jam.now()).toFixed(2),
        friends: [...G.jam.who.values()].map(q => [q.inst, q.how, +q.trust?.toFixed(2), q.i]),
        ctx: G.snd.ctx.state,
        out: Math.round(G.jam.out),
        fps: Math.round(1 / G.avg || 0),
      })),
    );
  console.log('errors', a.errs.slice(0, 3), b.errs.slice(0, 3));
};
