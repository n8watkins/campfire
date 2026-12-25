// When things go wrong on a phone: a download fails, the screen wants to lock, the graphics are taken away.
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  const init = () => {
    window.wl = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => void window.wl++ } });
  };
  // the sound fails to download the first time
  const patch = {
    'sound.js': [["'./worklets.js'", "(window.wk = (window.wk || 0) + 1) > 1 ? './worklets.js' : './missing.js'"]],
  };
  const p = await X.player('Robin', { w: 390, h: 844, phone: true, av: 0, init, patch }),
    see = f => p.evaluate(f);
  await X.enter(p, true);
  await X.light(p);
  const said = await p
    .waitForFunction(() => /sound didn't load/.test(document.querySelector('#say').textContent), null, {
      timeout: 8000,
    })
    .then(() => true)
    .catch(() => false);
  ok('says the sound failed', said && (await see(() => !G.snd.ready && !G.voice.live)));
  ok('screen kept awake', (await see(() => window.wl)) === 1);
  await see(() => document.dispatchEvent(new Event('visibilitychange')));
  ok('and again after coming back', (await see(() => window.wl)) === 2);
  await p.touchscreen.tap(300, 300);
  await p.waitForFunction(() => G.snd.ready, null, { timeout: 8000 }).catch(() => {});
  ok('a tap brings the sound back', await see(() => G.snd.ready === true));
  await p.touchscreen.tap(
    ...(await see(() => {
      const r = document.querySelector('#b-mic').getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })),
  );
  await X.sleep(900);
  ok('and then the microphone', await see(() => G.voice.live && G.voice.out.n >= 0));

  // the phone takes the graphics away while you're in another app
  await X.sleep(Math.max(0, 10500 - (await see(() => performance.now()))));
  await see(() => {
    window.old = 1;
    document.querySelector('#view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
  });
  await p.waitForFunction(() => !window.old && window.G?.phase === 'door', null, { timeout: 40000 });
  ok('comes back after losing the graphics', (await see(() => document.querySelector('#name').value)) === 'Robin');
  await see(() => {
    window.old = 1;
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await p.waitForFunction(() => !window.old && window.G?.phase === 'door', null, { timeout: 40000 });
  ok('comes back after swiping back to it', true);
  console.log('errors', JSON.stringify(p.errs.filter(e => !/404|sound|CONTEXT_LOST/i.test(e)).slice(0, 4)));
};
