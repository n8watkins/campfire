// Keeping the fire alive with real key presses: fetch a log, carry it, add it, chop more.
export default async X => {
  const p = await X.player('Robin', { w: 800, h: 500, av: 0 });
  await X.enter(p);
  await X.sleep(1200);
  const W = await p.evaluate(async () => {
      const w = await import('/js/world.js');
      return { P: w.PILE, S: w.STUMP };
    }),
    log = [],
    pile = () => p.evaluate(() => [G.pile, G.logs.length, G.me.hold, +G.level.toFixed(2)]);
  const go = (o, d) => {
    const r = Math.hypot(o.x, o.z),
      a = Math.atan2(o.x, o.z);
    return X.put(p, o.x - Math.sin(a) * d, o.z - Math.cos(a) * d, a, a + 1.1, -0.22, 2.4);
  };
  await go(W.P, 1.3);
  await X.sleep(900);
  log.push(['by the pile', await X.acts(p), await pile()]);
  await p.keyboard.press('KeyE');
  await X.sleep(900);
  await X.shot(p, 'wood-1-carry');
  log.push(['took one', await X.acts(p), await pile()]);
  await p.keyboard.down('KeyS');
  await X.sleep(1600);
  await X.shot(p, 'wood-2-walk');
  await p.keyboard.up('KeyS');
  await X.put(p, 0.4, 2.3, Math.PI, Math.PI + 0.8, -0.2, 2.6);
  await X.sleep(900);
  log.push(['at the fire', await X.acts(p), await pile()]);
  await p.keyboard.press('KeyE');
  await X.sleep(350);
  await X.shot(p, 'wood-3-add');
  await X.sleep(1200);
  log.push(['added', await X.acts(p), await pile()]);
  await X.shot(p, 'wood-4-flare');
  await go(W.S, 1.25);
  await X.sleep(700);
  log.push(['by the stump', await X.acts(p), await pile()]);
  await p.keyboard.press('KeyE');
  await X.sleep(700);
  log.push(['with the axe', await X.acts(p)]);
  for (let i = 0; i < 3; i++) {
    await p.keyboard.press('KeyE');
    if (i < 2) await X.game(p, 1.5);
    else {
      await X.game(p, 0.45);
      await X.shot(p, 'wood-5-up');
      await X.game(p, 0.2);
      await X.shot(p, 'wood-6-hit');
      await X.game(p, 1);
    }
  }
  log.push(['three chops', await X.acts(p), await pile()]);
  await p.keyboard.press('KeyQ');
  await X.sleep(300);
  log.push(['put away', (await pile())[2]]);
  for (const l of log) console.log(...l.map(x => JSON.stringify(x)));
  console.log('errors', p.errs.slice(0, 4));
};
