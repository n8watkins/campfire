// The connection drops, then the whole server restarts. Everyone should be back where they were without doing anything.
import { seat } from './jam.mjs';
export default async X => {
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 480, h: 300, av: 0 }),
    X.player('Sam', { w: 480, h: 300, av: 5 }),
  ]);
  await Promise.all([X.enter(a, true), X.enter(b)]);
  await Promise.all([X.light(a), X.light(b)]);
  await seat(a, 2);
  await X.put(b, 2.2, 3.4, Math.PI);
  await a.evaluate(() => G.hold('guitar'));
  await b.evaluate(() => G.hold('mug'));
  await X.sleep(900);
  const view = p =>
    p.evaluate(() => ({
      up: G.net.up,
      me: [G.me.seat, G.me.hold, +G.me.x.toFixed(1), +G.me.z.toFixed(1)],
      sees: [...G.R.values()].map(r =>
        [r.name, r.seat, r.p?.hold, +(r.x ?? 0).toFixed(1), +(r.z ?? 0).toFixed(1)].join(' '),
      ),
      song: G.song?.s || null,
      say: document.querySelector('#say').textContent,
    }));
  const all = async (n, want) => {
    const t = Date.now();
    let A, B;
    for (;;) {
      [A, B] = await Promise.all([view(a), view(b)]);
      if (A.up && B.up && want(A, B)) break;
      if (Date.now() - t > 15000) {
        console.log('FAIL', n, JSON.stringify([A, B]));
        return;
      }
      await X.sleep(100);
    }
    console.log(
      'PASS',
      n,
      `${((Date.now() - t) / 1000).toFixed(1)} s`,
      JSON.stringify(A.sees),
      JSON.stringify(B.sees),
      A.say,
    );
  };
  const right = (A, B) =>
    A.sees.length === 1 &&
    B.sees.length === 1 &&
    /^Sam -1 mug 2.2 3.4$/.test(A.sees[0]) &&
    /^Robin 2 guitar/.test(B.sees[0]) &&
    A.me[0] === 2 &&
    A.me[1] === 'guitar' &&
    B.me[1] === 'mug';
  await all('both in camp', right);
  X.srv('[...camp.P.values()].find(p => p.name === "Robin").ws.terminate();');
  await X.sleep(400);
  await all('one connection dropped', right);
  X.srv('for (const c of camps.values()) for (const p of [...c.P.values()]) p.ws.terminate(); camps.clear();');
  await X.sleep(600);
  await all('server restarted', right);
  await X.sleep(1500);
  console.log(
    'voice still going out',
    await a.evaluate(() => G.voice.live),
    'errors',
    a.errs
      .concat(b.errs)
      .filter(e => !/WebSocket/.test(e))
      .slice(0, 4),
  );
};
