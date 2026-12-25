export default async X => {
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 960, h: 540, av: 0 }),
    X.player('Sam', { w: 390, h: 844, phone: true, av: 5 }),
  ]);
  await X.enter(a);
  await X.enter(b);
  await X.sleep(2500);
  await X.shot(a, 'camp-a0');
  await X.shot(b, 'camp-b0');
  const tp = (p, x, z, yaw, cy, cp = -0.12) =>
    p.evaluate(
      ([x, z, yaw, cy, cp]) => {
        const m = G.me;
        m.x = x;
        m.z = z;
        m.yaw = yaw;
        m.p.yaw = yaw;
        m.p.pos = [x, 0, z];
        m.p.first = true;
        G.cam.yaw = cy;
        G.cam.pitch = cp;
        G.cam.snap = true;
      },
      [x, z, yaw, cy, cp],
    );
  await tp(a, -2.0, 2.6, 2.4, 2.5);
  await tp(b, 1.6, 2.4, -2.4, -2.2);
  await X.sleep(2500);
  console.log('a options', await a.evaluate(() => G.ui.acts.map(x => x.label)));
  console.log('b options', await b.evaluate(() => G.ui.acts.map(x => x.label)));
  await a.keyboard.press('KeyE');
  await b.tap('#do button.main');
  await X.sleep(5000);
  await X.shot(a, 'camp-a1');
  await X.shot(b, 'camp-b1');
  console.log(
    'a sees',
    await a.evaluate(() =>
      [...G.R.values()].map(r => [
        r.name,
        r.seat,
        r.p?.base,
        r.p?.mode,
        +r.x?.toFixed(2),
        +r.z?.toFixed(2),
        Math.round(r.late),
      ]),
    ),
  );
  console.log(
    'b sees',
    await b.evaluate(() =>
      [...G.R.values()].map(r => [
        r.name,
        r.seat,
        r.p?.base,
        r.p?.mode,
        +r.x?.toFixed(2),
        +r.z?.toFixed(2),
        Math.round(r.late),
      ]),
    ),
  );
  console.log('errors', a.errs.length, b.errs.length, 'rtt', await a.evaluate(() => G.net.rtt.toFixed(1)));
};
