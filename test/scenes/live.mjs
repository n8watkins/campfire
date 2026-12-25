// A real musician plays through the mic in time with what they hear. Does a friend hear that playing on the beat of the song?
import { seat } from './jam.mjs';
import { listen, tape, onsets, offset } from '../ear.mjs';
import { PROFILES } from '../net.mjs';
export default async X => {
  const net = process.env.NET || '5g';
  const [m, l] = await Promise.all([
    X.player('Robin', { w: 480, h: 300, av: 0, q: 'lo', net }),
    X.player('Sam', { w: 480, h: 300, av: 5, q: 'lo', net }),
  ]);
  await Promise.all([X.enter(m), X.enter(l)]);
  for (const [p, s, h] of [
    [m, 0, 'guitar'],
    [l, 3, ''],
  ]) {
    await seat(p, s);
    await p.evaluate(h => {
      G.E.render = () => {};
      G.hold(h);
      return G.jam.sound();
    }, h);
  }
  await listen(l, { music: 'snd.music', people: 'snd.people' });
  // stand in for a guitar in front of the microphone: a pluck on every beat, timed to what this player hears
  await m.evaluate(() => {
    const C = G.snd.ctx,
      d = C.createMediaStreamDestination();
    navigator.mediaDevices.getUserMedia = async () => d.stream;
    window.pluck = t => {
      const o = C.createBufferSource(),
        g = C.createGain(),
        b = C.createBuffer(1, C.sampleRate * 0.25, C.sampleRate),
        x = b.getChannelData(0);
      for (let i = 0; i < x.length; i++) {
        const s = i / C.sampleRate;
        x[i] =
          (Math.sin(6.283 * 196 * s) +
            0.6 * Math.sin(6.283 * 392 * s) +
            0.5 * (Math.random() * 2 - 1) * Math.exp(-s * 160)) *
          Math.exp(-s * 11) *
          0.5;
      }
      o.buffer = b;
      o.connect(g).connect(d);
      o.start(t);
    };
    G.jam.how = 'real';
    G.jam.starting = 'susanna';
    G.net.send({ t: 'song', s: 'susanna', len: 60000 });
  });
  await X.sleep(1500);
  await m.evaluate(() => {
    let b = Math.ceil(G.jam.beat(G.jam.now()));
    setInterval(() => {
      const J = G.jam;
      if (!J.S) return;
      for (; J.ms(b) < J.now() + 300; b++) if (b >= 0) pluck(J.at(J.ms(b)) + J.out / 1000);
    }, 50);
  });
  await X.sleep(22000);
  const [mu, pe] = await Promise.all([tape(l, 'music'), tape(l, 'people')]),
    t0 = mu[0].at(-1)[0] - 11000,
    o = offset(onsets(mu, t0, 10000), onsets(pe, t0, 10000), 260);
  const s = await l.evaluate(() => ({
      lag: Math.round(G.jam.lag),
      rtt: Math.round(G.net.rtt),
      sp: [...(G.voice?.sp.values() || [])].map(s => ({ lag: Math.round(s.lag), music: s.music, ...s.info })),
      opus: G.opus,
      strum: G.R.values().next().value?.p?.strumDir,
    })),
    mm = await m.evaluate(() => ({
      mode: G.jam.mode,
      live: G.voice.live,
      kbps: Math.round((G.voice.out.bytes * 8) / G.voice.out.n / 20),
    }));
  console.log(
    `${PROFILES[net].name}: the player's sound takes ${s.lag} ms to arrive, but lands ${o.ms} ms from the beat of the song (match ${o.match}). round trip ${s.rtt} ms, ${s.opus ? 'Opus' : 'ADPCM'} ${mm.kbps} kbps, buffer`,
    JSON.stringify(s.sp),
    mm.mode,
    mm.live,
  );
  console.log(
    Math.abs(o.ms) <= 25 && o.match > 0.25 ? 'PASS' : 'FAIL',
    'errors',
    m.errs
      .concat(l.errs)
      .filter(e => !/ScriptProc/.test(e))
      .slice(0, 3),
  );
};
