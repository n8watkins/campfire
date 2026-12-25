// The microphone goes back to how you left it: off stays off, on stays on, and turning it off mid-song means off.
import { seat } from './jam.mjs';
export default async X => {
  const st = p =>
      p.evaluate(() => ({
        live: !!G.voice.live,
        music: !!G.voice.music,
        mode: G.jam.mode,
        tracks:
          G.voice.st
            ?.getTracks()
            .map(t => t.readyState)
            .join() || 'none',
        btn: document.querySelector('#b-mic').getAttribute('aria-pressed'),
      })),
    ok = (n, a, want) =>
      console.log(Object.entries(want).every(([k, v]) => a[k] === v) ? 'PASS' : 'FAIL', n, JSON.stringify(a));
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 480, h: 300, av: 0 }),
    X.player('Sam', { w: 480, h: 300, av: 5 }),
  ]);
  await Promise.all([X.enter(a, false), X.enter(b, true)]);
  await Promise.all([X.light(a), X.light(b)]);
  await seat(a, 0);
  await seat(b, 3);
  await X.sleep(800);
  ok('came in with the mic off', await st(a), { live: false, tracks: 'none' });
  ok('came in with the mic on', await st(b), { live: true, music: false });
  for (const p of [a, b])
    await p.evaluate(() => {
      G.hold('guitar');
      return G.jam.begin('real');
    });
  await X.sleep(700);
  ok('playing for real (was off)', await st(a), { live: true, music: true, mode: 'real', btn: 'true' });
  ok('playing for real (was on)', await st(b), { live: true, music: true, mode: 'real' });
  for (const p of [a, b]) await p.evaluate(() => G.jam.leave());
  await X.sleep(900);
  ok('done, mic back off', await st(a), { live: false, mode: '', tracks: 'none', btn: 'false' });
  ok('done, mic back on', await st(b), { live: true, music: false, mode: '', btn: 'true' });
  await b.evaluate(() => G.jam.begin('real'));
  await X.sleep(600);
  await b.click('#b-mic');
  await X.sleep(700);
  ok('turned it off mid-song', await st(b), { live: false, mode: '', tracks: 'none', btn: 'false' });
  // someone who walks in halfway still learns who is playing what
  await a.evaluate(() => G.jam.begin('tap'));
  const c = await X.player('June', { w: 480, h: 300, av: 7 });
  await X.enter(c);
  await X.light(c);
  await c.evaluate(() => G.jam.sound?.());
  await X.sleep(5200);
  console.log(
    (await c.evaluate(() => [...G.jam.who.values()].map(q => q.how).join())) ? 'PASS' : 'FAIL',
    'a latecomer knows who is playing',
  );
  console.log('errors', a.errs.concat(b.errs, c.errs).slice(0, 4));
};
