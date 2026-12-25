// A walk round the things nobody has looked at yet: first person, waking up after the bear, the private camp button.
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  const p = await X.player('Robin', { w: 900, h: 560, av: 5, q: 'lo' });
  await X.enter(p);
  await X.light(p);
  await X.put(p, 0.6, 4.4, Math.PI, Math.PI, -0.1, 0);
  await X.game(p, 1.2);
  await X.shot(p, 'round-1-first');
  await p.evaluate(() => G.sitOn(0));
  await X.game(p, 2);
  await p.evaluate(() => {
    G.hold('guitar');
    G.cam.want = 0;
    G.cam.pitch = -0.45;
  });
  await X.game(p, 1);
  await X.shot(p, 'round-2-first-guitar');
  await p.evaluate(() => {
    G.putAway();
    G.standUp();
    G.cam.want = 2.8;
  });
  await X.game(p, 1);
  X.srv(`const m = [...camp.P.values()][0]; camp.bear.come?.(); camp.caught?.(m);`);
  await X.sleep(1500);
  ok('the screen goes dark', await p.evaluate(() => G.me.out));
  await X.shot(p, 'round-3-caught');
  await p.waitForFunction(() => !G.me.out, null, { timeout: 40000 }).catch(() => {});
  await X.game(p, 1.4);
  ok(
    'you wake up again',
    await p.evaluate(() => !G.me.out),
    await p.evaluate(() => [G.me.x, G.me.z, G.me.yaw].map(v => +v.toFixed(1)).join()),
  );
  await X.shot(p, 'round-4-awake');
  await p.click('#b-people');
  await X.sleep(400);
  await X.shot(p, 'round-5-people');
  const was = p.url();
  await Promise.all([p.waitForURL(u => u.searchParams.get('camp'), { timeout: 15000 }), p.click('#own')]);
  await p.waitForFunction(() => window.G?.phase === 'door', null, { timeout: 60000 });
  await X.sleep(1500);
  ok(
    'a private camp has a name nobody can guess',
    /camp=([a-z]+)-(?!\1)[a-z]+-[a-z0-9]{7}$/.test(p.url()),
    p.url().replace(was, ''),
  );
  await X.shot(p, 'round-6-private');
  console.log('errors', JSON.stringify(p.errs.slice(0, 4)));
};
