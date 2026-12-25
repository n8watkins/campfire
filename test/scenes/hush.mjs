// The microphone is never on unless you asked for it, and nobody you muted is heard.
import { seat } from './jam.mjs';
import { Ghost } from '../ghost.mjs';
import { T } from '../../public/js/wire.js';
const slow = () => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.wait = +(localStorage.getItem('test.wait') || 0);
  window.opened = [];
  navigator.mediaDevices.getUserMedia = async c => {
    window.asks = (window.asks || 0) + 1;
    if (window.wait) await new Promise(r => setTimeout(r, window.wait));
    const s = await real(c);
    window.opened.push(s);
    return s;
  };
};
export default async X => {
  const ok = (n, v, note = '') =>
      console.log(v ? 'PASS' : 'FAIL', n, typeof note === 'string' ? note : JSON.stringify(note)),
    p = await X.player('Robin', { w: 480, h: 420, av: 0, init: slow }),
    q = await X.player('June', { w: 320, h: 240, av: 7, init: slow }),
    url = `http://localhost:${X.port}`,
    st = p =>
      p.evaluate(() => ({
        live: !!G.voice.live,
        open: window.opened.flatMap(s => s.getTracks()).filter(t => t.readyState === 'live').length,
        btn: document.querySelector('#b-mic').getAttribute('aria-pressed') === 'true',
        mode: G.jam.mode,
      })),
    off = s => !s.live && !s.open && !s.btn,
    said = p => p.evaluate(() => document.querySelector('#say')?.textContent || '');
  for (const x of [p, q])
    await x.evaluate(() => {
      G.E.render = () => {};
    });

  // the browser asks about the microphone and nobody answers
  await q.evaluate(() => {
    window.wait = 1e8;
  });
  const t0 = Date.now();
  await X.enter(q, true);
  ok('you walk in while the microphone question is still open', (await st(q)).live === false, `${Date.now() - t0} ms`);
  await q.keyboard.down('KeyW');
  await X.sleep(700);
  await q.keyboard.up('KeyW');
  ok('and you can walk', await q.evaluate(() => Math.hypot(G.me.x, G.me.z) > 0.1 && G.me.sp >= 0));

  await X.enter(p);
  await seat(p, 0);
  await p.evaluate(() => {
    G.hold('guitar');
    return G.jam.sound();
  });
  const g = new Ghost(url, 'Sam', { seat: 3, hold: 'drum' });
  await g.ready;
  const song = async s => {
    g.send({ t: 'stop' });
    await X.sleep(150);
    g.send({ t: 'song', s });
    await X.sleep(900);
  };
  await song('clementine');

  // you ask to play for real and pick a song, but one is already playing
  await p.evaluate(() => G.jam.sheet());
  await p.click('#sheet [data-h="real"]').catch(() => {});
  await X.sleep(200);
  await X.shot(p, 'hush-sheet');
  ok(
    'the headphones switch shows for real playing only',
    await p.evaluate(() => {
      const e = document.querySelector('#ears'),
        a = !e.hidden;
      document.querySelector('#sheet [data-h="easy"]').click();
      const b = e.hidden;
      document.querySelector('#sheet [data-h="real"]').click();
      return a && b;
    }),
  );
  await p.click('#sheet [data-s="susanna"]');
  await X.sleep(1300);
  ok('playing for real over a song that is on', (await st(p)).mode === 'real' && (await st(p)).live, await said(p));
  await p.evaluate(() => G.jam.leave());
  await X.sleep(500);
  ok('stopping turns the microphone off', off(await st(p)), await st(p));
  await song('saints');
  ok('it stays off when somebody else starts a song', off(await st(p)), await st(p));

  // you ask, and change your mind while the microphone is still opening
  await p.evaluate(() => {
    window.wait = 1200;
    G.jam.begin('real');
  });
  await X.sleep(400);
  await p.evaluate(() => G.jam.leave());
  await X.sleep(1700);
  ok('leaving while it opens leaves it off', off(await st(p)), await st(p));
  await p.evaluate(() => {
    G.jam.begin('real');
    setTimeout(() => G.putAway(), 300);
  });
  await X.sleep(2000);
  ok('so does putting the guitar away', off(await st(p)), await st(p));

  // the microphone is pulled out in the middle of a song
  await p.evaluate(() => {
    window.wait = 0;
    G.hold('guitar');
    return G.jam.begin('real');
  });
  await X.sleep(500);
  await p.evaluate(() => window.opened.at(-1).getTracks()[0].dispatchEvent(new Event('ended')));
  await X.sleep(500);
  const un = await st(p);
  ok('unplugging it ends real playing', !un.live && !un.btn && !un.mode, await said(p));

  // mute somebody who is drumming
  await p.evaluate(() => {
    const B = G.jam.band,
      f = B.drum.bind(B);
    window.hits = 0;
    B.drum = (...a) => (window.hits++, f(...a));
  });
  g.send({ t: 'stop' });
  await X.sleep(300);
  const drum = async g => {
    const n = await p.evaluate(() => window.hits);
    for (let i = 0; i < 5; i++) {
      g.bytes(T.NOTE, 1, 2, 0, i & 3);
      await X.sleep(60);
    }
    await X.sleep(250);
    return (await p.evaluate(() => window.hits)) - n;
  };
  const press = async label => {
    await p.click('#b-people');
    await p.click(`#sheet li:has-text("Sam") button:has-text("${label}")`);
    await p.evaluate(() => G.ui.close());
  };
  ok('you hear a friend drum', (await drum(g)) === 5);
  await press('Mute');
  ok('mute stops the drum', (await drum(g)) === 0);
  g.close();
  await X.sleep(400);
  const g2 = new Ghost(url, 'Sam', { seat: 3, hold: 'drum' });
  await g2.ready;
  await X.sleep(400);
  ok('still muted after walking out and in', (await drum(g2)) === 0);
  await press('Unmute');
  ok('until you unmute', (await drum(g2)) === 5);
  g2.close();
  console.log('errors', JSON.stringify(p.errs.concat(q.errs).slice(0, 4)));
};
