// Playing and singing for real: the song waits for your microphone, empty hands may hold a torch, and stopping is quiet.
import { seat } from './jam.mjs';
import { Ghost } from '../ghost.mjs';
export default async X => {
  const ok = (n, v, note = '') =>
      console.log(v ? 'PASS' : 'FAIL', n, typeof note === 'string' ? note : JSON.stringify(note)),
    p = await X.player('Robin', {
      w: 480,
      h: 300,
      av: 0,
      init: () => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.think = 0;
        navigator.mediaDevices.getUserMedia = async c => {
          await new Promise(r => setTimeout(r, window.think));
          if (window.no) throw new DOMException('no', 'NotAllowedError');
          return real(c);
        };
      },
    });
  await X.enter(p);
  await seat(p, 0);
  await p.evaluate(() => {
    G.E.render = () => {};
    return G.jam.sound();
  });
  const g = new Ghost(`http://localhost:${X.port}`, 'Sam', { seat: 3 });
  let song = null;
  g.on = m => {
    if (m.t === 'song') song = m.song;
    if (m.t === 'hello') song = m.song;
  };
  await g.ready;
  const st = () =>
      p.evaluate(() => ({
        mode: G.jam.mode,
        mic: !!G.voice.live,
        button: document.querySelector('#b-mic').getAttribute('aria-pressed') === 'true',
        beat: G.jam.S ? G.jam.beat(G.jam.now()) : null,
        word: G.jam.S?.L.lines[0].w[0].b,
      })),
    pick = (s, how) =>
      p.evaluate(
        ([s, how]) => {
          G.jam.sheet(false);
          document.querySelector(`#sheet [data-h="${how}"]`)?.click();
          document.querySelector(`#sheet [data-s="${s}"]`).click();
        },
        [s, how],
      ),
    till = async (f, ms = 8000) => {
      for (const t = Date.now(); Date.now() - t < ms; await X.sleep(40)) if (await f()) return true;
      return false;
    };

  // ---- the browser asks about the microphone, and you take your time
  await p.evaluate(() => {
    window.think = 3000;
    G.hold('guitar');
  });
  await pick('clementine', 'real');
  await X.sleep(2000);
  ok('the camp hears no song while you read the question', !song);
  await till(async () => (await st()).beat !== null);
  const a = await st();
  ok('after your yes it starts with the full count-in', a.mode === 'real' && a.mic && a.beat < 1.5, a);
  await X.sleep(300);
  ok('and the camp hears it', song?.s === 'clementine');
  await p.evaluate(() => document.querySelector('[data-x]').click());
  await till(() => !song);
  await p.evaluate(() => {
    window.think = 300;
    window.no = true;
  });
  for (const h of ['guitar', '']) {
    await p.evaluate(h => G.hold(h), h);
    await X.sleep(200);
    await pick('clementine', 'real');
    await X.sleep(1200);
    ok(`after your no there is no song (${h || 'just your voice'})`, !song && !(await st()).mode);
  }

  // ---- you choose again while the microphone is still opening
  const mic = on =>
      p.evaluate(async on => {
        if (!!G.voice.live !== on) document.querySelector('#b-mic').click();
        for (let i = 0; i < 100 && !!G.voice.live !== on; i++) await new Promise(r => setTimeout(r, 20));
      }, on),
    use = () => p.evaluate(() => G.voice.use),
    heard = async () => {
      const n = g.got.audio;
      await X.sleep(500);
      return g.got.audio - n;
    };
  await p.evaluate(() => {
    window.no = false;
    window.think = 0;
    G.hold('guitar');
  });
  for (const talk of [false, true])
    for (const s of ['', 'clementine']) {
      await mic(talk);
      await p.evaluate(() => (window.think = 500));
      await pick('', 'real');
      await X.sleep(150);
      await p.evaluate(() => G.jam.sheet(false));
      await till(async () => (await st()).mode === 'real');
      await p.evaluate(s => {
        window.think = 0;
        document.querySelector('#sheet [data-h="easy"]').click();
        document.querySelector(`#sheet [data-s="${s}"]`).click();
      }, s);
      await till(async () => (await st()).mode === (s ? 'tap' : 'free'));
      await X.sleep(500);
      const is = await use(),
        n = talk ? 0 : await heard();
      ok(
        `easy notes mean no open microphone (${s || 'no song'}, ${talk ? 'talking before' : 'mic off before'})`,
        is === (talk ? 'talk' : '') && !n,
        `mic open for ${is || 'nothing'}, ${n} pieces of sound went out`,
      );
      await p.evaluate(() => document.querySelector('[data-x]').click());
      await till(() => !song);
      await X.sleep(200);
    }
  await p.evaluate(() => (window.think = 700));
  for (let i = 0; i < 2; i++) {
    await pick('', 'real');
    await till(async () => (await st()).mode === 'real');
    await p.evaluate(() => document.querySelector('[data-x]').click());
    await X.sleep(150);
  }
  await X.sleep(1200);
  ok('for real twice in a row, and the mic you talk with comes back', (await use()) === 'talk' && !(await st()).mode);
  await p.evaluate(() => (window.think = 0));
  await mic(false);

  // ---- you change your mind while the song is on its way
  for (const how of ['easy', 'real']) {
    await p.evaluate(how => {
      const net = G.net,
        send = net.send.bind(net);
      G.hold('guitar');
      net.send = m => {
        send(m);
        if (m.t !== 'song') return;
        net.send = send;
        if (how === 'real') document.querySelector('[data-x]').click();
        else G.hold('');
      };
    }, how);
    await X.sleep(200);
    let came = false;
    const on = g.on;
    g.on = m => {
      on(m);
      if (m.t === 'song' && m.song) came = true;
    };
    await pick('clementine', how);
    await till(() => came && !song, 3000);
    g.send({ t: 'song', s: 'saints' });
    await till(() => song, 1000);
    ok(`no song goes on without you (${how}), and friends can start another`, came && song?.s === 'saints', {
      came,
      song,
    });
    g.send({ t: 'stop' });
    await till(() => !song);
    g.on = on;
  }

  // ---- the line drops while the microphone opens
  await p.evaluate(() => {
    G.hold('guitar');
    window.think = 1000;
  });
  await X.sleep(200);
  await pick('clementine', 'real');
  await p.evaluate(() => {
    const net = G.net,
      open = net.open;
    net.open = () => {};
    net.ws.close();
    setTimeout(() => {
      net.open = open;
      net.open();
    }, 1800);
  });
  await X.sleep(1500);
  const alone = await st();
  ok('the song you chose starts when your line is back', !song && alone.mode === 'real' && (await till(() => !!song)));
  await p.evaluate(() => document.querySelector('[data-x]').click());
  await till(() => !song);
  await p.evaluate(() => G.hold(''));
  await X.sleep(200);

  // ---- singing with nothing in your hands
  await p.evaluate(() => ((window.no = false), (window.think = 0)));
  await pick('clementine', 'real');
  await till(() => !!song);
  await p.keyboard.press('KeyF');
  await X.sleep(500);
  const on = await st();
  await p.keyboard.press('KeyF');
  await X.sleep(500);
  const off = await st();
  ok('a torch on and off leaves you singing', [on, off].every(s => s.mode === 'real' && s.mic && s.button) && !!song, [
    on,
    off,
  ]);
  await p.evaluate(() => document.querySelector('[data-x]').click());
  ok('Done ends it', (await till(() => !song)) && !(await st()).mode && !(await st()).mic);
  await pick('clementine', 'real');
  await till(() => !!song);
  X.srv("camp.caught([...camp.P.values()].find(p => p.name === 'Robin'))");
  ok('and so does the bear', (await till(() => !song)) && !(await st()).mode && !(await st()).mic);
  await till(() => p.evaluate(() => !G.me.out), 25000);
  await p.evaluate(() => G.hold('guitar'));
  await X.sleep(300);
  await pick('clementine', 'real');
  await till(() => !!song);
  await p.evaluate(() => G.hold(''));
  ok('and putting the guitar down', (await till(() => !song)) && !(await st()).mode && !(await st()).mic);

  // ---- stopping just before the last strum of a bar
  await seat(p, 1);
  await p.evaluate(() => {
    const S = G.snd,
      C = S.ctx,
      r = C.createScriptProcessor(1024, 1, 1),
      z = C.createGain();
    z.gain.value = 0;
    window.rec = [];
    r.onaudioprocess = e =>
      window.rec.push([e.playbackTime, e.inputBuffer.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0)]);
    S.music.connect(r);
    r.connect(z).connect(C.destination);
  });
  for (const before of [40, 200]) {
    await p.evaluate(() => G.hold('guitar'));
    await X.sleep(300);
    await pick('clementine', 'easy');
    const [was, after, early] = await p.evaluate(async before => {
      const zz = ms => new Promise(r => setTimeout(r, ms)),
        J = G.jam,
        C = G.snd.ctx;
      while (!J.S || J.mode !== 'tap') await zz(10);
      const L = J.S.L,
        b = L.beats * 3 + L.beats - 1;
      while (J.now() < J.ms(b) - before) await zz(3);
      const early = J.ms(b) - J.now(),
        t = C.currentTime;
      document.querySelector('[data-x]').click();
      while (J.S) await zz(3);
      const gone = C.currentTime;
      await zz(1600);
      const top = (a, z) => Math.max(0, ...window.rec.filter(r => r[0] >= a && r[0] < z).map(r => r[1]));
      return [top(t - 3, t), top(gone + 0.05, gone + 1.5), early];
    }, before);
    ok(
      `no stray strum after Done, ${Math.round(early)} ms before one was due`,
      after < was * 1.2 && was > 0,
      `loudest before ${was.toFixed(3)}, after ${after.toFixed(3)}`,
    );
  }
  g.close();
  console.log('errors', JSON.stringify(p.errs.filter(e => !/ScriptProc/.test(e)).slice(0, 4)));
};
