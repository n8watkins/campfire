// The start goes wrong: a file of code lost on the way, a browser that can't, a picture that stops. You're always told.
export default async X => {
  const ok = (n, v, note = '') =>
      console.log(v ? 'PASS' : 'FAIL', n, typeof note === 'string' ? note : JSON.stringify(note)),
    side = { w: 740, h: 340 },
    lose = (file, times, how = r => r.fulfill({ status: 502, body: 'no' })) => {
      let n = 0;
      return { asked: () => n, route: c => c.route(`**/js/${file}`, r => (n++ < times ? how(r) : r.continue())) };
    },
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
      const l = lose('songs.js', 1),
        [p, s] = await open('Once', l);
      ok(
        'one file lost once: in by itself',
        (await p.evaluate(() => window.G?.phase)) === 'door' && l.asked() === 2,
        `${s.toFixed(1)} s`,
      );
      ok('and next time it may try again', (await p.evaluate(() => sessionStorage.getItem('camp.boot'))) === null);
      await p.evaluate(() => dispatchEvent(new Event('nopicture')));
      const w = await words(p);
      ok('a picture that stops says so on a phone held sideways', /picture stopped/.test(w[0]) && !w[1], w);
    })(),
    (async () => {
      const l = lose('songs.js', 99),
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
          lose('songs.js', 99, r => r.fulfill({ contentType: 'text/javascript', body: 'let a = ;' })),
        ),
        w = await words(p);
      ok('a browser that can’t read the code hears which can', /latest Chrome/.test(w[0]) && !w[1], [
        s.toFixed(1) + ' s',
        w,
      ]);
    })(),
  ]);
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
