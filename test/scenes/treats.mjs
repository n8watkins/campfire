// Marshmallows, cocoa, skipping stones, sitting and standing, waving.
export default async X => {
  const p = await X.player('Sam', { w: 800, h: 500, av: 5 });
  await X.enter(p);
  await X.light(p);
  await X.game(p, 0.84);
  const W = await p.evaluate(async () => {
      const w = await import('/js/world.js');
      return { C: w.COOLER, K: w.KETTLE, D: w.DOCK, z: w.shoreZ(3) };
    }),
    log = { push: l => console.log(...l.map(x => JSON.stringify(x))) },
    me = () => p.evaluate(() => [G.me.hold, G.me.mallow, G.me.roast, +G.me.toast.toFixed(2), G.me.seat, G.me.p.base]);
  const go = (o, d) => {
    const a = Math.atan2(o.x, o.z);
    return X.put(p, o.x - Math.sin(a) * d, o.z - Math.cos(a) * d, a, a + 0.7, -0.18, 2.6);
  };
  await go(W.C, 1.1);
  await X.game(p, 0.63);
  log.push(['by the cooler', await X.acts(p)]);
  await p.keyboard.press('KeyE');
  await X.game(p, 0.35);
  log.push(['got one', await X.acts(p), await me()]);
  await X.put(p, 1.5, 1.9, -2.5, -1.7, -0.2, 2.4);
  await X.game(p, 0.63);
  log.push(['by the fire', await X.acts(p)]);
  await p.keyboard.press('KeyE');
  await X.game(p, 0.91);
  await X.shot(p, 'treat-1-roast');
  await p.evaluate(() => {
    G.me.toast = 0.55;
  });
  await X.game(p, 0.28);
  log.push(['golden', await X.acts(p), await me()]);
  await p.evaluate(() => {
    G.me.toast = 1.01;
  });
  await X.game(p, 0.63);
  await X.shot(p, 'treat-2-alight');
  log.push(['alight', await X.acts(p), await me()]);
  await p.keyboard.press('KeyE');
  await X.game(p, 0.35);
  log.push(['blown out', await X.acts(p), await me()]);
  await p.keyboard.press('KeyE');
  await X.game(p, 0.49);
  await X.shot(p, 'treat-3-eat');
  await X.game(p, 0.49);
  log.push(['eaten', await X.acts(p), await me()]);
  await p.keyboard.press('KeyQ');
  await go(W.K, 1.0);
  await X.game(p, 0.49);
  log.push(['by the kettle', await X.acts(p)]);
  await p.evaluate(() => G.ui.acts.find(a => a.id === 'mug')?.fn());
  await X.game(p, 0.84);
  await X.shot(p, 'treat-4-mug');
  log.push(['mug', await X.acts(p), await me()]);
  await p.keyboard.press('KeyQ');
  await X.put(p, 3, W.z + 1.6, Math.PI, Math.PI + 0.35, -0.1, 2.8);
  await X.game(p, 0.49);
  log.push(['by the lake', await X.acts(p)]);
  await p.evaluate(() => G.ui.acts.find(a => a.id === 'skip')?.fn());
  await X.game(p, 1.05);
  await X.shot(p, 'treat-5-skip');
  await X.put(p, 2.2, 0.5, -1.7, -1.2, -0.15, 2.6);
  await X.game(p, 0.42);
  log.push(['near a seat', await X.acts(p)]);
  await p.evaluate(() => G.sitOn(1));
  await X.game(p, 1.54);
  log.push(['sat', await X.acts(p), await me()]);
  await p.keyboard.press('KeyE');
  await X.game(p, 0.42);
  await X.shot(p, 'treat-6-rising');
  await X.game(p, 1.05);
  log.push(['up', await X.acts(p), await me()]);
  await X.shot(p, 'treat-7-up');
  await p.keyboard.press('Digit2');
  await X.game(p, 0.49);
  await X.shot(p, 'treat-8-cheer');
  console.log('errors', p.errs.slice(0, 4));
};
