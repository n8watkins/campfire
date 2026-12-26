// The start goes wrong: a file of code lost on the way, a browser that can't, a picture that stops. You're always told.
export default async X => {
  const ok = (n, v, note = '') =>
      console.log(v ? 'PASS' : 'FAIL', n, typeof note === 'string' ? note : JSON.stringify(note)),
    side = { w: 740, h: 340 },
    lose = (file, times, how = r => r.fulfill({ status: 502, body: 'no' })) => {
      let n = 0;
      return { asked: () => n, route: c => c.route(`**/${file}`, r => (n++ < times ? how(r) : r.continue())) };
    },
    dressed = p => p.evaluate(() => getComputedStyle(document.querySelector('#view')).position === 'fixed'),
    words = p =>
      p.evaluate(() => {
        const e = document.querySelector('#lead'),
          r = e.getBoundingClientRect();
        return [
          r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(e).visibility === 'visible'
            ? e.textContent
            : '',
          document.querySelector('#go').getBoundingClientRect().height,
          window.G?.phase || 'nothing',
        ];
      }),
    open = async (name, o) => {
      const t = Date.now(),
        p = await X.player(name, { ...side, ...o });
      return [p, (Date.now() - t) / 1000];
    };

  await Promise.all([
    (async () => {
      const l = lose('js/songs.js', 1),
        [p, s] = await open('Once', l);
      ok(
        'one file lost once: in by itself',
        (await p.evaluate(() => window.G?.phase)) === 'door' && l.asked() === 2,
        `${s.toFixed(1)} s`,
      );
      await p.evaluate(() => dispatchEvent(new Event('nopicture')));
      const w = await words(p);
      ok('a picture that stops says so on a phone held sideways', /picture stopped/.test(w[0]) && !w[1], w);
    })(),
    (async () => {
      const l = lose('js/songs.js', 99),
        [p, s] = await open('Never', l),
        w = await words(p);
      ok(
        'lost every time: three tries, then the reason',
        /Check your connection/.test(w[0]) && !w[1] && l.asked() === 3,
        [s.toFixed(1) + ' s', w],
      );
    })(),
    (async () => {
      const [p, s] = await open(
          'Old',
          lose('js/songs.js', 99, r => r.fulfill({ contentType: 'text/javascript', body: 'let a = ;' })),
        ),
        w = await words(p);
      ok('a browser that can’t read the code hears which can', /latest Chrome/.test(w[0]) && !w[1], [
        s.toFixed(1) + ' s',
        w,
      ]);
    })(),
  ]);
  await Promise.all([
    (async () => {
      const l = lose('css/app.css', 1),
        [p] = await open('Plain', l);
      await p.waitForFunction(() => getComputedStyle(document.querySelector('#view')).position === 'fixed', null, {
        timeout: 15000,
      });
      await p.waitForFunction(() => window.G?.phase === 'door');
      await X.sleep(2500);
      ok(
        'its looks lost once: also in by itself, and it stays',
        (await dressed(p)) && l.asked() === 2,
        `${l.asked()} tries`,
      );
    })(),
    (async () => {
      const l = lose('css/app.css', 99),
        [p] = await open('Bare', l);
      await X.sleep(12000);
      ok(
        'lost every time: three tries, then it does without',
        l.asked() === 3 && (await p.evaluate(() => window.G?.phase)) === 'door',
        `${l.asked()} tries`,
      );
    })(),
  ]);
  {
    // answers that never come: the page would stay empty for ever. Here we wait three seconds a time, not thirty
    const l = lose('css/app.css', 99, () => {}),
      p = await X.player('Hung', {
        ...side,
        patch: { 'boot.js': [['setTimeout(again, 30000)', 'setTimeout(again, 3000)']] },
        route: l.route,
        wait: false,
      });
    await X.sleep(13000);
    const w = await words(p);
    ok('its looks never come: three tries, then the reason', /Check your connection/.test(w[0]) && l.asked() === 3, [
      l.asked() + ' tries',
      w,
    ]);
  }
  {
    // something your browser added to the page isn't allowed in, and that's no reason to start over
    let n = 0;
    const [p] = await open('Extra', {
      init: () =>
        addEventListener('DOMContentLoaded', () => {
          const s = document.createElement('script');
          s.src = 'https://elsewhere.example/x.js';
          document.head.append(s);
        }),
      route: c =>
        c.route('**/js/main.js', async r => {
          n++;
          await X.sleep(2500);
          await r.continue();
        }),
    });
    await X.sleep(2000);
    ok(
      'a stranger’s script that fails changes nothing',
      n === 1 && (await p.evaluate(() => G.phase)) === 'door',
      `${n} loads`,
    );
  }
  const [q] = await open('Files', {
      route: c =>
        c.route('**/assets/**', r =>
          /\.(bin|webp|jpg|png)/.test(r.request().url()) ? r.fulfill({ status: 404 }) : r.continue(),
        ),
      w: 740,
      h: 280,
    }),
    w = await words(q);
  ok('a missing model says so at the smallest size', /Check your connection/.test(w[0]) && !w[1], w);
};
