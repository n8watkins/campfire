// Talking: one person speaks, the other hears it from the right place, and the right mouth moves.
import { seat } from './jam.mjs';
import { listen, tape, onsets, offset } from '../ear.mjs';
import { PROFILES } from '../net.mjs';
export default async X => {
  const net = process.env.NET || '5g';
  const [m, l] = await Promise.all([
    X.player('Robin', { w: 480, h: 300, av: 0, q: 'lo', net }),
    X.player('Sam', { w: 480, h: 300, av: 5, q: 'lo', net }),
  ]);
  // stand in for a voice: bursts of a buzzing, vowel-shaped sound with pauses, like someone talking
  await m.evaluate(() => {
    window.speak = () => {
      const C = G.snd.ctx,
        d = C.createMediaStreamDestination(),
        sr = C.sampleRate,
        b = C.createBuffer(1, sr * 6, sr),
        x = b.getChannelData(0);
      let ph = 0;
      const F = [
        [700, 90],
        [1200, 110],
        [2600, 160],
      ].map(([f, w]) => {
        const r = Math.exp((-Math.PI * w) / sr);
        return { a: 2 * r * Math.cos((6.283 * f) / sr), b: -r * r, y1: 0, y2: 0, g: 1 - r };
      });
      for (let i = 0; i < x.length; i++) {
        const t = i / sr,
          syl = t % 3 < 1.9 ? Math.max(0, Math.sin(t * 6.283 * 3.3)) ** 0.6 : 0;
        ph += (118 + 14 * Math.sin(t * 5)) / sr;
        if (ph > 1) ph -= 1;
        let s = (Math.exp(-ph * 9) - 0.12) * syl,
          o = 0;
        for (const f of F) {
          const y = s * f.g * 14 + f.a * f.y1 + f.b * f.y2;
          f.y2 = f.y1;
          f.y1 = y;
          o += y;
        }
        x[i] = o * 0.16;
      }
      const s = C.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.connect(d);
      s.start();
      window.said = s;
      return d;
    };
    const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async c => {
      window.asked = c;
      const d = speak();
      return d.stream;
    };
  });
  await Promise.all([X.enter(m, true), X.enter(l)]);
  await seat(m, 0);
  await seat(l, 3);
  await Promise.all(
    [m, l].map(p =>
      p.evaluate(() => {
        G.E.render = () => {};
      }),
    ),
  );
  await X.sleep(2500);
  await listen(l, { people: 'snd.people' });
  await m.evaluate(() => {
    const C = G.snd.ctx,
      r = C.createScriptProcessor(2048, 1, 1),
      z = C.createGain();
    z.gain.value = 0;
    window.tape = { mic: [] };
    r.onaudioprocess = e => {
      const x = e.inputBuffer.getChannelData(0),
        env = [];
      for (let i = 0; i < x.length; i += 128) {
        let s = 0,
          l = 0;
        for (let j = i; j < i + 128; j++) {
          const h = x[j] - l;
          l = x[j];
          s += h * h;
        }
        env.push(Math.sqrt(s / 128));
      }
      window.tape.mic.push([G.net.now() + (e.playbackTime - C.currentTime) * 1000, env]);
    };
    window.said.connect(r);
    r.connect(z).connect(C.destination);
  });
  const mouth = l.evaluate(
      () =>
        new Promise(ok => {
          const J = [],
            r = G.R.values().next().value,
            t = setInterval(() => J.push([+r.p.jaw.toFixed(2), +(G.voice?.sp.get(r.id)?.lv || 0).toFixed(2)]), 50);
          setTimeout(() => {
            clearInterval(t);
            ok(J);
          }, 11000);
        }),
    ),
    own = await m.evaluate(
      () =>
        new Promise(ok => {
          const J = [],
            t = setInterval(() => J.push(+G.me.p.jaw.toFixed(2)), 50);
          setTimeout(() => {
            clearInterval(t);
            ok(J);
          }, 6000);
        }),
    );
  const J = await mouth;
  const [mi, pe] = await Promise.all([tape(m, 'mic'), tape(l, 'people')]),
    t0 = Math.max(mi[0][0][0], pe[0][0][0]) + 400,
    o = offset(onsets(mi, t0, 9000), onsets(pe, t0, 9000), 900),
    open = J.filter(j => j[0] > 0.08).length / J.length,
    st = await m.evaluate(() => ({
      kbps: Math.round((G.voice.out.bytes * 8) / G.voice.out.n / 20),
      asked: window.asked?.audio,
      room: G.voice.room,
      opus: G.voice.opus,
    })),
    i = await l.evaluate(() => [...G.voice.sp.values()].map(s => s.info));
  console.log(
    `${PROFILES[net].name}: Sam hears Robin ${o.ms} ms after the words are said (match ${o.match}), ${st.opus && st.room ? 'Opus' : 'ADPCM'} ${st.kbps} kbps while talking, buffer ${JSON.stringify(i[0])}`,
  );
  console.log(
    `Robin's mouth on Sam's screen: open ${Math.round(open * 100)}% of the time, widest ${Math.max(...J.map(j => j[0]))}; on Robin's own screen widest ${Math.max(...own)}`,
  );
  console.log('asked for', JSON.stringify(st.asked));
  console.log(
    o.ms < 420 && open > 0.1 && open < 0.8 ? 'PASS' : 'FAIL',
    'errors',
    m.errs
      .concat(l.errs)
      .filter(e => !/ScriptProc/.test(e))
      .slice(0, 3),
  );
};
