// The bear goes for the marshmallows: does it get there, walking round what's in the way, and what does that look like?
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  const p = await X.player('Robin', { w: 800, h: 480, av: 5, q: 'lo' });
  await X.enter(p);
  await X.light(p);
  await X.put(p, 0.4, 3.9, -1.6, -1.9, -0.12, 2.2);
  await X.game(p, 0.6);
  X.srv('camp.mood = 0; const b = camp.bear; b.come(); b.x = -11; b.z = 6; b.yaw = 2; b.set(BEAR.raid);');
  const path = [],
    t0 = Date.now();
  let shots = 0;
  for (;;) {
    await X.sleep(250);
    const s = await p.evaluate(() => ({ st: G.bear?.st, at: G.beast.at && [...G.beast.at], treats: G.treats }));
    if (s.at) path.push(s.at.filter((_, i) => i !== 1).map(v => +v.toFixed(1)));
    if (shots === 0 && s.at && Math.hypot(s.at[0] + 3.95, s.at[2] - 1.05) < 4)
      shots = (await X.shot(p, 'raid-1-coming'), 1);
    if (s.st === 6) break;
    if (Date.now() - t0 > 45000) break;
  }
  await X.game(p, 1.2);
  await X.shot(p, 'raid-2-eating');
  const end = path.at(-1);
  ok(
    'the bear gets to the cooler',
    Math.hypot(end[0] + 3.95, end[1] - 1.05) < 1.6,
    `${((Date.now() - t0) / 1000).toFixed(0)} s, ${end}`,
  );
  ok('and the marshmallows are gone', await p.evaluate(() => !G.treats));
  await p.evaluate(() => {
    G.cam.want = 1.2;
  });
  await X.put(p, -1.4, 3.2, -2, -2, -0.15, 1.6);
  await X.game(p, 0.8);
  await X.shot(p, 'raid-3-close');
  console.log('errors', JSON.stringify(p.errs.slice(0, 3)));
};
