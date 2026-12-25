// What phones do behind the page's back: Android's Back, sound that stops after a call, a microphone paused from the
// browser's own bar, two fingers on a form, and a tablet that takes the graphics memory back.
import { Ghost } from '../ghost.mjs';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note),
    // one picture is enough here
    still = p =>
      p.evaluate(() => {
        const E = G.E,
          r = E.render.bind(E);
        let n = 0;
        E.render = (...a) => n++ || r(...a);
      }),
    phone = async (n, o = {}) => {
      const p = await X.player(n, { w: 390, h: 664, phone: true, ...o });
      await still(p);
      return p;
    },
    mid = (p, q) =>
      p.evaluate(q => {
        const r = document.querySelector(q).getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height, r.top];
      }, q);

  const back = async () => {
    const p = await phone('Back', { ctx: { userAgent: ANDROID } });
    await X.enter(p, false);
    const go = async () => {
        await p.goBack({ timeout: 4000 }).catch(() => {});
        await X.sleep(600);
        return p
          .evaluate(() => [
            window.G?.phase,
            G.ui.kind,
            document.querySelector('#say').classList.contains('on') && document.querySelector('#say').textContent,
          ])
          .catch(() => ['gone']);
      },
      [x, y] = await mid(p, '#b-people');
    await X.sleep(2600);
    const first = await go(); // a swipe that starts at the edge is the very first thing you do
    ok(
      'Back asks first, before anything in camp was touched',
      first[0] === 'camp' && /once more/.test(first[2]),
      JSON.stringify(first),
    );
    await p.touchscreen.tap(x, y);
    await X.sleep(400);
    const open = await p.evaluate(() => G.ui.kind),
      a = await go();
    ok('Back shuts an open sheet and stays in camp', open && a[0] === 'camp' && !a[1], JSON.stringify([open, a]));
    await X.sleep(2500); // the first words about walking come up by themselves
    await p.touchscreen.tap(300, 200);
    await X.sleep(300);
    const b = await go();
    ok('the next one asks first', b[0] === 'camp' && /once more/.test(b[2]), JSON.stringify(b));
    ok('and then you leave', (await go())[0] !== 'camp', p.url().slice(0, 12));
  };

  const sound = async () => {
    const p = await phone('Sound');
    await X.enter(p, false);
    const clock = async () => {
      const a = await p.evaluate(() => G.snd.ctx.currentTime);
      await X.sleep(700);
      return (await p.evaluate(() => G.snd.ctx.currentTime)) - a;
    };
    await p.evaluate(() => {
      const c = G.snd.ctx,
        s = c.suspend.bind(c);
      window.stops = 0;
      c.suspend = () => (window.stops++, s());
    });
    for (let i = 0; i < 4; i++) {
      await p.touchscreen.tap(300, 200);
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await X.sleep(500);
    }
    ok('healthy sound is left alone', (await p.evaluate(() => window.stops)) === 0);
    await p.evaluate(async () => {
      const c = G.snd.ctx,
        S = c.suspend.bind(c),
        R = c.resume.bind(c),
        real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
      await S();
      window.stuck = true;
      Object.defineProperty(c, 'state', { configurable: true, get: () => (window.stuck ? 'running' : real.call(c)) });
      c.resume = () => (window.stuck ? Promise.resolve() : R());
      c.suspend = () => ((window.stuck = false), S());
    });
    const dead = await clock();
    await X.sleep(3200);
    const alive = await clock();
    ok(
      'sound that says it runs and stands still comes back by itself',
      dead === 0 && alive > 0.3,
      `${alive.toFixed(2)} s`,
    );
  };

  const mic = async () => {
    const p = await phone('Mic');
    await p.evaluate(() => {
      window.asks = 0;
      const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = c => (window.asks++, g(c));
    });
    await X.enter(p, true);
    const n = () => p.evaluate(() => window.asks),
      mute = on =>
        p.evaluate(on => {
          const t = G.voice.st.getAudioTracks()[0];
          Object.defineProperty(t, 'muted', { configurable: true, get: () => on });
          t.dispatchEvent(new Event(on ? 'mute' : 'unmute'));
        }, on);
    await mute(true);
    await X.sleep(1200);
    let k = await n();
    await p.touchscreen.tap(300, 200);
    await X.sleep(900);
    ok('a microphone you paused yourself stays paused', (await n()) === k);
    await p.evaluate(() => G.snd.ctx.suspend());
    await mute(true);
    await X.sleep(1200);
    k = await n();
    await p.touchscreen.tap(300, 200);
    await X.sleep(1200);
    ok('one that a phone call took comes back', (await n()) === k + 1, `asked ${(await n()) - k} times`);
  };

  // An iPhone takes no notice of maximum-scale. Chromium does, so it goes. "free" is the same page without our rules.
  const fingers = async free => {
    const p = await phone('Fingers');
    await p.evaluate(free => {
      document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1';
      if (!free) return;
      const s = document.createElement('style');
      s.textContent = 'html, body, #enter, #sheet, button { touch-action: auto !important }';
      document.head.append(s);
    }, free);
    const cdp = await p.context().newCDPSession(p),
      put = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints }),
      pinch = async ([x, y]) => {
        const at = d => [
          { x: x - d, y, id: 1 },
          { x: x + d, y, id: 2 },
        ];
        await put('touchStart', at(30));
        for (let i = 1; i <= 12; i++) {
          await put('touchMove', at(30 + i * 9));
          await X.sleep(16);
        }
        await put('touchEnd', []);
        await X.sleep(300);
        const s = await p.evaluate(() => visualViewport.scale);
        return s;
      };
    const form = await pinch(await mid(p, '#enter'));
    if (free) return form;
    await X.enter(p, false);
    const G7 = [];
    for (let i = 0; i < 9; i++)
      G7.push(await new Ghost(`http://localhost:${X.port}`, 'Friend' + i, { x: i - 4, z: 5, a: 0 }).ready);
    await X.sleep(500);
    await p.evaluate(() => document.querySelector('#b-people').click());
    await X.sleep(500);
    const m = await mid(p, '#sheet'),
      sheet = await pinch(m);
    const scroll = async x => {
      await p.evaluate(() => (document.querySelector('#sheet').scrollTop = 0));
      await put('touchStart', [{ x, y: m[4] + m[3] * 0.8 }]);
      for (let i = 1; i <= 10; i++) {
        await put('touchMove', [{ x, y: m[4] + m[3] * (0.8 - i * 0.05) }]);
        await X.sleep(16);
      }
      await put('touchEnd', []);
      await X.sleep(500);
      return p.evaluate(() => document.querySelector('#sheet').scrollTop);
    };
    const text = await scroll(m[0] - m[2] * 0.3),
      button = await scroll(m[0] + m[2] * 0.38);
    ok(
      'a long sheet still scrolls, from its words and from its buttons',
      text > 20 && button > 20,
      `${text} ${button}`,
    );
    await p.evaluate(() => {
      G.ui.close();
      window.c = [0, 0];
      for (const q of ['#view'])
        document.querySelector(q).addEventListener('touchstart', e => {
          c[0]++;
          setTimeout(() => (c[1] += e.defaultPrevented));
        });
    });
    for (let i = 0; i < 6; i++) await p.touchscreen.tap(120 + i * 30, 420);
    await X.sleep(200);
    const c = await p.evaluate(() => window.c);
    ok('a held thumb never asks an iPhone for its magnifying glass', c[0] === 6 && c[1] === 6, c.join(' of '));
    for (const g of G7) g.close();
    return Math.max(form, sheet);
  };

  const tablet = async () => {
    const p = await phone('Tablet', {
      w: 820,
      h: 1100,
      ctx: { screen: { width: 820, height: 1180 }, viewport: { width: 820, height: 1100 } },
    });
    const open = async () => {
      await p.waitForFunction(() => window.G?.phase === 'door', null, { timeout: 60000 });
      await still(p);
      return p.evaluate(() => G.tier);
    };
    await p.goto(`http://localhost:${X.port}/`);
    const first = await open();
    await p.evaluate(() => localStorage.setItem('camp.look', 'hi'));
    await p.reload();
    const asked = await open(),
      nav = p.waitForEvent('load', { timeout: 20000 }).catch(() => null);
    await p.evaluate(() =>
      document.querySelector('#view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
    );
    await nav;
    await X.sleep(500);
    const after = await open();
    ok(
      'a tablet starts light, may ask for more, and goes back to light if it was too much',
      first === 'lo' && asked === 'hi' && after === 'lo',
      [first, asked, after].join(' '),
    );
  };

  await Promise.all([back(), sound(), mic()]);
  const [a, b] = await Promise.all([fingers(true), fingers(false), tablet()]);
  ok(
    'two fingers on a form or a sheet leave the page its size',
    a > 1.5 && b === 1,
    `without our rules ${a.toFixed(1)}, with them ${b}`,
  );
};
