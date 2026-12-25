// A flashlight in the woods: does it light things, and does it turn the bear round?
export default async X => {
  const p = await X.player('Robin', { w: 800, h: 500, av: 0 });
  await X.enter(p);
  await X.light(p);
  await X.put(p, 1, 9.5, 0, 0, -0.05, 2.4);
  await X.game(p, 1);
  await p.keyboard.press('KeyF');
  await X.game(p, 1.6);
  await X.shot(p, 'torch-1');
  console.log(
    await p.evaluate(() => [
      G.me.hold,
      G.me.p.hold,
      !!G.me.p.beam,
      G.me.p.beam && [...G.me.p.beam.p, ...G.me.p.beam.d].map(v => +v.toFixed(2)),
      G.me.p.gest,
    ]),
  );
  await p.evaluate(() => {
    G.cam.want = 0;
  });
  await X.game(p, 1.2);
  await X.shot(p, 'torch-2-first');
  await p.evaluate(() => {
    G.cam.want = 2.4;
  });
  X.srv(
    `const b = camp.bear; b.come(); b.x = .5; b.z = 28; b.yaw = 3.14; b.victim = [...camp.P.keys()][0]; b.set(BEAR.stalk);`,
  );
  await p.evaluate(() => {
    window.track = setInterval(() => {
      const a = G.beast.at;
      if (a) {
        G.cam.yaw = Math.atan2(a[0] - G.me.x, a[2] - G.me.z);
      }
    }, 50);
  });
  await X.game(p, 1.5);
  await X.shot(p, 'torch-3-bear');
  const t = Date.now();
  await p.waitForFunction(() => !G.bear || [4, 7].includes(G.bear.st), null, { timeout: 15000 });
  await X.game(p, 0.25);
  console.log(
    'the bear',
    await p.evaluate(() => [
      G.bear?.st,
      G.me.out,
      document.querySelector('#say').textContent,
      G.beast.at && +Math.hypot(G.beast.at[0] - G.me.x, G.beast.at[2] - G.me.z).toFixed(1),
    ]),
  );
  await X.game(p, 0.8);
  await X.shot(p, 'torch-4-flee');
  console.log('errors', p.errs.slice(0, 3));
};
