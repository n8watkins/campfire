export default async X => {
  const q = process.env.Q || 'lo';
  for (const av of (process.env.AV || '5').split(',').map(Number)) {
    const p = await X.player('Sam', { w: 420, h: 420, av, q, dpr: 1 });
    await X.enter(p);
    await p.evaluate(() => {
      document.querySelector('#hud').style.opacity = 0;
    });
    await X.put(p, -0.4, 3.6, Math.PI, Math.PI, -0.05, 1.15);
    await X.game(p, 1);
    await X.shot(p, `hair-${q}-${av}`);
    await p.context().browser().close();
  }
};
