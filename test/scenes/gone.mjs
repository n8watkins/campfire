// What you did, and what happened to you, while your line was gone.
import { seat } from './jam.mjs';
export default async X => {
  const ok = (n, v, note = '') =>
      console.log(v ? 'PASS' : 'FAIL', n, typeof note === 'string' ? note : JSON.stringify(note)),
    o = { w: 480, h: 300 },
    [a, b] = await Promise.all([
      // the first try at loading the sound fails
      X.player('Robin', {
        ...o,
        av: 0,
        init: () => {
          const add = AudioWorklet.prototype.addModule;
          let n = 0;
          AudioWorklet.prototype.addModule = function (...x) {
            return n++ ? add.apply(this, x) : Promise.reject(new Error('cut off'));
          };
        },
      }),
      X.player('Sam', {
        ...o,
        av: 5,
        init: () => {
          // as on an Android phone, which knows what kind of connection it has
          const c = Object.assign(new EventTarget(), { type: 'wifi' });
          Object.defineProperty(navigator, 'connection', { get: () => c });
        },
      }),
    ]);
  const says = p =>
      p.evaluate(() => {
        const e = document.querySelector('#say');
        return e.classList.contains('on') ? e.textContent : '';
      }),
    until = (p, f, ms = 12000) =>
      p.waitForFunction(f, null, { timeout: ms }).then(
        () => true,
        () => false,
      ),
    // nothing gets out and nothing comes in, and nobody is told
    cut = p =>
      p.evaluate(() => {
        const w = G.net.ws;
        w.send = w.close = () => {};
        w.onmessage = w.onclose = null;
        G.net.real = G.net.open;
        G.net.open = () => {};
        G.net.lose();
      }),
    mend = p =>
      p.evaluate(() => {
        G.net.open = G.net.real;
        G.net.open();
      });
  await a.evaluate(() => (document.querySelector('#voice').checked = true));
  await a.fill('#name', 'Robin');
  await a.click('#go');
  await a.waitForFunction(() => G.phase === 'camp', null, { timeout: 60000 });
  await X.enter(b);
  await Promise.all([X.light(a), X.light(b)]);
  await X.sleep(500);
  ok('no sound yet, so no microphone', await a.evaluate(() => !G.snd.ready && !G.voice.live && !!G.micErr));
  await a.mouse.click(240, 110);
  ok(
    'a tap brings the sound, and the microphone you asked for',
    await until(a, () => G.snd.ready && G.voice.live && !G.micErr),
  );

  await seat(a, 2);
  await X.sleep(600);
  await cut(a);
  ok(
    'you hear that the line is gone',
    await until(a, () => /^Lost the camp/.test(document.querySelector('#say').textContent)),
  );
  await a.evaluate(() => G.ui.say("Your mic's off.", 700));
  await X.sleep(1200);
  ok('and still do after something else was said', /^Lost the camp/.test(await says(a)), await says(a));
  await a.evaluate(() => G.standUp());
  await mend(a);
  await until(a, () => G.net.up);
  await X.sleep(700);
  ok("you're told when you're back", /back in camp/.test(await says(a)), await says(a));
  await seat(b, 2);
  await X.sleep(900);
  ok('the seat you left is free', await b.evaluate(() => G.me.seat === 2), await says(b));
  await X.sleep(3500);
  ok('and the line about the lost camp is gone for good', !/^Lost/.test(await says(a)), await says(a));

  await cut(a);
  X.srv('{ const c = camps.get("main"); c.caught([...c.P.values()].find(p => p.name === "Robin")); }');
  await X.sleep(1600);
  await mend(a);
  await until(a, () => G.net.up);
  await X.sleep(500);
  const dark = await a.evaluate(() => [
    G.me.out,
    document.querySelector('#black').className,
    document.querySelector('#black').textContent,
  ]);
  ok(
    'caught meanwhile: it goes dark and says why',
    dark[0] && /on/.test(dark[1]) && /while your connection/.test(dark[2]),
    dark,
  );
  ok(
    'and you wake up as always',
    await until(a, () => !G.me.out && !document.querySelector('#black').classList.contains('on'), 20000),
  );

  X.srv('camp.constructor.build = "newer"; for (const p of [...camp.P.values()]) p.ws.terminate(); camps.clear();');
  ok(
    'after an update you hear about it, once the others are back',
    await until(b, () => /just got an update/.test(document.querySelector('#say').textContent), 15000),
  );
  await X.sleep(2500);
  ok('and have time to read it', /just got an update/.test(await says(b)), await says(b));
  // somebody took your place in a full camp while your line was gone, and you were looking at something else
  await a.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.away }));
  await a.evaluate(() => (window.away = true));
  await cut(a);
  X.srv(
    '{ const c = camps.get("main"), r = [...c.P.values()].find(p => p.name === "Robin"); r.ws.terminate(); c.leave(r); for (let i = 0; c.P.size < 24; i++) c.P.set(90000 + i, { ...[...c.P.values()][0], id: 90000 + i, key: "x" + i, seen: 1e15, ws: { readyState: 0, bufferedAmount: 0, send() {}, terminate() {} } }); }',
  );
  await X.sleep(500);
  await mend(a);
  await until(a, () => G.net.up);
  await X.sleep(700);
  const hid = await says(a);
  await a.evaluate(() => ((window.away = false), document.dispatchEvent(new Event('visibilitychange'))));
  await X.sleep(300);
  const now = await says(a);
  ok(
    'moved to a second fire: you read it when you look again',
    !/second fire/.test(hid) && /second fire/.test(now) && (await a.evaluate(() => G.camp)) === 'main-2',
    [hid, now],
  );
  // the address has had its share for today, and you do what the message says: turn off the Wi-Fi
  X.srv('for (const v of visits.values()) v.sent = END + 1');
  await until(b, () => /share of the camp for today/.test(document.querySelector('#say').textContent));
  await X.sleep(9000);
  const told = await says(b);
  X.srv('for (const v of visits.values()) v.sent = 0');
  await b.evaluate(() => {
    navigator.connection.type = 'cellular';
    navigator.connection.dispatchEvent(new Event('change'));
  });
  await b.waitForFunction(() => window.G?.phase === 'door', null, { timeout: 30000 });
  const name = await b.evaluate(() => document.querySelector('#name').value);
  await X.enter(b);
  await X.light(b);
  await X.sleep(2500);
  ok(
    'used up for today: it stays on the screen, and with another connection you walk in again',
    /own internet still works/.test(told) && name === 'Sam' && !/share/.test(await says(b)),
    [told, name, await says(b)],
  );
  await b.evaluate(() => G.net.ws.close());
  await X.sleep(500);
  ok('and are back by yourself after the next hiccup', await until(b, () => G.net.up));
  console.log('errors', JSON.stringify([...a.errs, ...b.errs].filter(e => !/WebSocket|cut off/.test(e)).slice(0, 4)));
};
