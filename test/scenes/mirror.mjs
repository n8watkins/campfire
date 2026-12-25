// What it looks like: turning the camera on, seeing yourself, and what a friend sees.
import path from 'node:path';
export default async X => {
  const big = process.env.PHONE
      ? { w: 390, h: 844, phone: true, dpr: +(process.env.DPR || 1) }
      : { w: 640, h: 400, dpr: 1 },
    p = await X.player('Robin', {
      ...big,
      av: +(process.env.AV || 3),
      q: process.env.Q || 'lo',
      args: [`--use-file-for-fake-video-capture=${path.resolve(process.env.FILM)}`],
    });
  await X.enter(p);
  const seat = +(process.env.SEAT ?? 10);
  await p.evaluate(s => {
    if (s >= 0) {
      G.sitOn(s);
      G.me.p.mode = 'sit';
      G.me.p.start('sit', 0.01);
    }
  }, seat);
  if (seat < 0) await X.put(p, -0.4, 3.4, Math.PI);
  await X.light(p);
  await X.game(p, 1);
  await p.click('#b-cam');
  await p.waitForFunction(() => G.face.seen > 0, null, { timeout: 60000 });
  await X.game(p, 1.6);
  await X.shot(p, 'm-first');
  // freeze on the moments worth looking at
  for (const [n, test] of process.env.ONLY
    ? [[process.env.ONLY, 'f.JawOpen > .38']]
    : [
        ['jaw', 'f.JawOpen > .42'],
        ['smile', '(f.MouthSmileLeft + f.MouthSmileRight) / 2 > .5'],
        ['turn', 'Math.abs(G.me.p.cam.q[1]) > .17'],
        ['tilt', 'Math.abs(G.me.p.cam.q[2]) > .1'],
        ['blink', 'f.EyeBlinkLeft > .7'],
      ]) {
    await p.evaluate(
      t =>
        new Promise(ok => {
          const go = new Function('f', 'return ' + t),
            end = Date.now() + 16000,
            k = () => {
              G.cam.mirror = 9;
              const f = G.me.p.face;
              if ((f && go(f)) || Date.now() > end) {
                window.keep = { f: { ...f }, cam: { ...G.me.p.cam } };
                const g = G.face.got.bind(G.face);
                G.face.got = () => {
                  G.face.busy = false;
                  G.me.p.face = window.keep.f;
                  G.me.p.cam = { ...window.keep.cam, at: performance.now() };
                };
                window.un = () => {
                  G.face.got = g;
                };
                ok();
              } else setTimeout(k, 15);
            };
          k();
        }),
      test,
    );
    await p.evaluate(() => {
      G.ui.sayEl.classList.remove('on');
    });
    await X.game(p, 0.5);
    await X.shot(p, 'm-' + n);
    await p.evaluate(() => un());
  }
  console.log('errors', p.errs.slice(0, 3));
};
