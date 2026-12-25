// What fingers do that a mouse doesn't: one thumb walks while the other presses buttons, and lists are dragged.
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  const p = await X.player('Robin', { w: 390, h: 844, phone: true, av: 0 });
  const c = await p.context().newCDPSession(p),
    see = (f, a) => p.evaluate(f, a),
    // the points listed are the ones that change; the others stay as they are
    touch = (type, ...pts) =>
      c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) }),
    mid = q =>
      see(q => {
        const r = document.querySelector(q).getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      }, q);
  await X.enter(p);
  await X.light(p);

  // left thumb walking, right thumb pressing buttons
  await X.put(p, 0, 9, Math.PI);
  await touch('touchStart', [1, 90, 700]);
  await touch('touchMove', [1, 90, 670]);
  await X.sleep(500);
  ok('thumb walks', await see(() => G.me.sp > 0.2));
  const press = async q => {
    const at = await mid(q);
    await touch('touchStart', [2, ...at]);
    await X.sleep(60);
    await touch('touchEnd', [2, ...at]);
    await X.sleep(500);
  };
  const mic = () => see(() => G.voice.live + ' ' + document.querySelector('#b-mic').getAttribute('aria-pressed'));
  const was = await mic();
  await press('#b-mic');
  const on = await mic();
  await press('#b-mic');
  const off = await mic();
  ok(
    'microphone on and off while walking',
    [was, on, off].join() === 'false false,true true,false false',
    [was, on, off].join(),
  );
  await press('#do button:last-child');
  ok(
    'main button works while walking',
    await see(() => !!(G.ui.kind || G.me.hold || G.me.seat >= 0)),
    JSON.stringify(await X.acts(p)),
  );
  ok('and the thumb is still walking', await see(() => document.querySelector('#stick').classList.contains('on')));
  await see(() => G.ui.close());
  await touch('touchEnd');
  await X.sleep(200);
  ok('letting go stops', await see(() => !document.querySelector('#stick').classList.contains('on')));

  // the button changes under your finger as you walk past things
  await see(() => {
    window.hits = 0;
    const b = document.querySelector('#do button:last-child');
    b.addEventListener('click', () => window.hits++);
  });
  const at = await mid('#do button:last-child');
  await touch('touchStart', [1, ...at]);
  await see(() => {
    G.ui.sig = '';
    document.querySelector('#do').replaceChildren();
  });
  await touch('touchEnd', [1, ...at]);
  await X.sleep(200);
  ok('a press survives the button being swapped', (await see(() => window.hits)) === 1);
  await see(() => {
    G.ui.close();
    G.putAway();
    if (G.me.seat >= 0) G.standUp();
  });

  // the torch has a button too, on your feet or sitting down
  const lamp = async () => {
    await p.locator('#do button[aria-label="Do something"], #do button:has-text("Do something")').first().tap();
    await X.sleep(350);
    const b = p.locator('#sheet button', { hasText: 'Torch' });
    if (!(await b.count())) return 'no button';
    await b.first().tap();
    await X.sleep(400);
    await see(() => G.ui.close());
    return see(() => G.me.hold);
  };
  ok('torch on by touch', (await lamp()) === 'torch');
  ok('and off', (await lamp()) === '');
  await see(() => G.sitOn(0));
  await X.sleep(700);
  ok('sitting down too', (await lamp()) === 'torch' && (await see(() => G.me.seat === 0)));
  await see(() => {
    G.putAway();
    G.standUp();
  });
  await X.sleep(400);

  // one finger, normal taps: exactly one press each
  await see(() => {
    window.hits = 0;
    document.querySelector('#b-people').addEventListener('click', () => window.hits++);
  });
  await p.touchscreen.tap(...(await mid('#b-people')));
  await X.sleep(500);
  ok('one tap is one press', (await see(() => [window.hits, G.ui.kind].join())) === '1,people');
  await p.touchscreen.tap(200, 760);
  await X.sleep(300);
  ok('tapping outside closes the sheet', await see(() => !G.ui.kind));

  // dragging a long list must scroll it, not press whatever is under the finger
  await see(() => {
    G.hold('guitar');
    G.jam.sheet();
  });
  await X.sleep(300);
  const [lx, ly] = await mid('#sheet .songs li:nth-child(3) button');
  await touch('touchStart', [1, lx, ly]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [1, lx, ly - i * 12]);
    await X.sleep(20);
  }
  await touch('touchEnd');
  await X.sleep(500);
  const top = await see(() => Math.round(document.querySelector('#sheet').scrollTop));
  ok(
    'dragging scrolls and presses nothing',
    top > 30 && (await see(() => G.ui.kind === 'play' && !G.jam.mode)),
    `scrolled ${top}`,
  );
  await see(() => {
    G.ui.close();
    G.putAway();
  });

  // lying on its side, every sheet has to fit
  for (const [width, height] of [
    [667, 375],
    [568, 320],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForFunction(() => {
      const d = (window.probe ??= document.body.appendChild(document.createElement('div')));
      d.style.cssText = 'position:fixed;height:100dvh;width:1px';
      return d.offsetHeight === innerHeight && matchMedia('(max-height: 460px)').matches;
    });
    const bad = await see(() => {
      const L = [],
        s = document.querySelector('#sheet');
      for (const left of [true, false]) {
        G.ui.open('tall', '<h2>Tall</h2>' + '<p>line</p>'.repeat(30), left);
        const r = s.getBoundingClientRect();
        if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth)
          L.push([left, r.top, r.bottom].join());
        G.ui.close();
      }
      return L;
    });
    ok(`sheets fit at ${width}x${height}`, !bad.length, bad.join('; '));
  }
  console.log('errors', JSON.stringify(p.errs.slice(0, 4)));
};
