// Your phone swaps Wi-Fi for cellular: the old connection is dead, nobody has noticed, and you come in again on a new one.
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  // Sam's body fails to download on Robin's phone the first time
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 480, h: 300, av: 0 }),
    X.player('Sam', { w: 480, h: 300, av: 5 }),
  ]);
  let n = 0;
  await a.context().route('**/assets/people/f08.bin', r => (n++ ? r.continue() : r.abort()));
  await Promise.all([X.enter(a), X.enter(b)]);
  await Promise.all([X.light(a), X.light(b)]);
  const seen = await a
    .waitForFunction(() => [...G.R.values()][0]?.p, null, { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  ok('a friend whose download failed still appears', seen && n > 1, `asked ${n} times`);

  await b.evaluate(() => {
    window.said = [];
    new MutationObserver(() => window.said.push(document.querySelector('#say').textContent)).observe(
      document.querySelector('#say'),
      { childList: true },
    );
  });
  // hold a log, then lose the connection without a goodbye
  const P = await a.evaluate(async () => (await import('/js/world.js')).PILE);
  await X.put(a, P.x + 0.9, P.z, 0);
  await X.sleep(700);
  await a.evaluate(() => {
    G.hold('log');
    G.net.send({ t: 'take' });
  });
  await X.sleep(500);
  const pile = await b.evaluate(() => G.pile),
    id = await a.evaluate(() => G.me.id);
  await a.evaluate(() => {
    window.dead = G.net.ws;
    G.net.ws = { close() {}, readyState: 1, send() {}, bufferedAmount: 0 };
    G.net.open();
  });
  await X.sleep(1500);
  const A = await a.evaluate(() => [G.me.id, G.me.hold, G.net.up, window.dead.readyState]),
    B = await b.evaluate(() => [G.R.size, [...G.R.keys()][0], G.pile, window.said.join('|')]);
  ok('same person, no ghost left behind', A[0] === id && B[0] === 1 && B[1] === id, JSON.stringify([id, A, B]));
  ok('the old connection is shut', A[3] === 3);
  ok('still holding the log', A[1] === 'log' && B[2] === pile);
  ok('friends hear nothing about it', !/left|walked/.test(B[3]), B[3]);

  // caught by the bear just as the connection goes
  X.srv('{ const c = camps.get("main"); c.caught([...c.P.values()].find(p => p.name === "Robin")); }');
  await X.sleep(900);
  ok(
    'screen goes black when caught',
    await a.evaluate(() => document.querySelector('#black').classList.contains('on')),
  );
  X.srv('[...camps.get("main").P.values()].find(p => p.name === "Robin").ws.terminate();');
  await X.sleep(2500);
  ok(
    'and never sticks',
    await a.evaluate(() => G.net.up && !G.me.out && !document.querySelector('#black').classList.contains('on')),
  );
  await X.sleep(500);
  console.log('errors', JSON.stringify([...a.errs, ...b.errs].filter(e => !/ERR_FAILED/.test(e)).slice(0, 4)));
};
