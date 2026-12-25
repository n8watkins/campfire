// The camera option, start to finish: a filmed face goes in through a pretend webcam, and has to come out on the right character on a friend's screen, with nothing sent anywhere else.
import fs from 'node:fs';
import path from 'node:path';
import { script, LONG } from './film.mjs';
import { PROFILES } from '../net.mjs';
const corr = (a, b) => {
  const n = Math.min(a.length, b.length),
    m = v => v.slice(0, n).reduce((x, y) => x + y, 0) / n,
    ma = m(a),
    mb = m(b);
  let s = 0,
    p = 0,
    q = 0;
  for (let i = 0; i < n; i++) {
    s += (a[i] - ma) * (b[i] - mb);
    p += (a[i] - ma) ** 2;
    q += (b[i] - mb) ** 2;
  }
  return s / Math.sqrt(p * q || 1);
};
export default async X => {
  const film = process.env.FILM,
    net = process.env.NET || '5g',
    log = `${X.out}/net.json`,
    bare = !!process.env.BARE;
  fs.rmSync(log, { force: true });
  const o = { w: 360, h: 300, q: 'lo', net },
    [m, l] = await Promise.all([
      X.player('Robin', {
        ...o,
        av: 3,
        args: [`--use-file-for-fake-video-capture=${path.resolve(film)}`, `--log-net-log=${path.resolve(log)}`],
        ...(bare
          ? {
              patch: {
                'facework.js': [
                  [
                    "(new URL(u?.url || u, self.location.href).origin === home && (o?.method || 'GET') === 'GET' ? real(u, o) : Promise.reject(new TypeError('Nothing leaves the camp.')))",
                    'real(u, o)',
                  ],
                ],
              },
            }
          : {}),
      }),
      X.player('Sam', { ...o, av: 5 }),
    ]);
  await Promise.all([X.enter(m), X.enter(l)]);
  await X.put(m, -0.5, 3.6, Math.PI);
  await X.put(l, 0.6, 3.6, Math.PI);
  const t0 = Date.now();
  await m.evaluate(() => {
    for (const p of [G.E]) {
      const r = p.render.bind(p);
      let n = 0;
      p.render = (a, b, c) => {
        if (++n % 25 === 0) r(a, b, c);
      };
    }
  });
  await l.evaluate(() => {
    G.E.render = () => {};
  });
  await m.click('#b-cam');
  await m.waitForFunction(() => G.face.seen > 0, null, { timeout: 60000 });
  console.log('camera on and face found after', ((Date.now() - t0) / 1000).toFixed(1), 's');
  const rec = (p, who) =>
    p.evaluate(
      who =>
        new Promise(ok => {
          const L = [],
            f = () => {
              const q = who ? [...G.R.values()][0].p : G.me.p,
                F = q.face;
              L.push([
                G.net.now(),
                F
                  ? [
                      F.JawOpen,
                      (F.EyeBlinkLeft + F.EyeBlinkRight) / 2,
                      (F.MouthSmileLeft + F.MouthSmileRight) / 2,
                      F.BrowInnerUp,
                      ...q.cam.q,
                    ]
                  : null,
                q.mw.JawOpen || 0,
              ]);
              L.length < 440 ? setTimeout(f, 40) : ok(L);
            };
          f();
        }),
      who,
    );
  const [A, B] = await Promise.all([rec(m, 0), rec(l, 1)]),
    st = await m.evaluate(() => ({ ms: +G.face.ms.toFixed(1), mirror: G.cam.mirror, state: G.face.state }));
  // line up what the character did with what the film shows: the film loops, so slide it to the best fit
  const grid = (L, k) => {
    const t0 = A[0][0] + 500,
      out = [];
    let j = 0;
    for (let t = t0; t < t0 + LONG * 1000; t += 40) {
      while (j < L.length - 1 && L[j + 1][0] <= t) j++;
      out.push(k(L[j][1]));
    }
    return out;
  };
  const ax = q => [2 * (q[7] * q[5] + q[4] * q[6]), 2 * (q[7] * q[4] - q[5] * q[6]), 2 * (q[7] * q[6] + q[4] * q[5])];
  const S = {
    jaw: v => (v ? v[0] : 0),
    blink: v => (v ? v[1] : 0),
    smile: v => (v ? v[2] : 0),
    brow: v => (v ? v[3] : 0),
    yaw: v => (v ? ax(v)[0] : 0),
    pitch: v => (v ? ax(v)[1] : 0),
    roll: v => (v ? ax(v)[2] : 0),
  };
  const truth = (k, off) =>
    Array.from({ length: LONG * 25 }, (_, i) => script((((i * 0.04 + off) % LONG) + LONG) % LONG)[k]);
  let best = [-2, 0];
  const J = grid(A, S.jaw),
    Y = grid(A, S.yaw);
  for (let o = 0; o < LONG; o += 0.04) {
    const c = corr(J, truth('jaw', o)) + corr(Y, truth('yaw', o));
    if (c > best[0]) best = [c, o];
  }
  const R = {};
  for (const k in S) {
    const a = grid(A, S[k]),
      t = truth(k, best[1]);
    R[k] = {
      match: +corr(a, t).toFixed(2),
      most: +Math.max(...a.map(Math.abs)).toFixed(2),
      asked: +Math.max(...t.map(Math.abs)).toFixed(2),
    };
  }
  // and how much later the friend sees it
  let lag = [-2, 0];
  const at = (L, k, t) => {
    let j = 0;
    while (j < L.length - 1 && L[j + 1][0] <= t) j++;
    return k(L[j][1]);
  };
  for (let d = 0; d < 500; d += 10) {
    const a = [],
      b = [];
    for (let t = A[0][0] + 600; t < A[0][0] + 14000; t += 40) {
      a.push(
        S.jaw(
          A[
            Math.max(
              0,
              A.findLastIndex(v => v[0] <= t),
            )
          ][1],
        ),
      );
      b.push(at(B, S.jaw, t + d));
    }
    const c = corr(a, b);
    if (c > lag[0]) lag = [c, d];
  }
  for (const k in R) console.log(k.padEnd(6), JSON.stringify(R[k]));
  console.log(
    `${PROFILES[net].name}: Sam sees Robin's face ${lag[1]} ms later (match ${lag[0].toFixed(2)}); reading one picture takes ${st.ms} ms; state ${st.state}`,
  );
  const near = await l.evaluate(() => {
    const q = [...G.R.values()][0].p;
    return { worn: !!q.face, mw: Object.keys(q.mw).length };
  });
  await m.click('#b-cam');
  await X.sleep(2600);
  const off = await l.evaluate(() => {
      const q = [...G.R.values()][0].p;
      return {
        face: q.face,
        left: Object.entries(q.mw)
          .filter(([k, v]) => v > 0.5)
          .map(e => e[0]),
      };
    }),
    light = await m.evaluate(() => ({
      state: G.face.state,
      stream: G.face.stream,
      eye: document.querySelectorAll('.eye').length,
    }));
  console.log(
    'camera off:',
    JSON.stringify(light),
    "on the friend's screen",
    JSON.stringify(off),
    'before',
    JSON.stringify(near),
  );
  const errs = m.errs.concat(l.errs);
  await m.context().browser().close();
  let N = [];
  try {
    let t = fs.readFileSync(log, 'utf8');
    N = [...new Set([...t.matchAll(/"url":"(https?|wss?):\/\/([^/"]+)/g)].map(a => a[2]))];
  } catch (e) {
    console.log('no log', e.message);
  }
  const out = N.filter(h => !/^localhost(:\d+)?$/.test(h));
  console.log('every address the browser asked for:', N.join(' '));
  if (bare)
    console.log(
      "first block removed; the server's rule stopped:",
      errs
        .filter(e => /Content Security Policy/.test(e))
        .map(e => e.match(/https?:\/\/[^\s'"]+/)?.[0])
        .slice(0, 2)
        .join(' ') || 'nothing was tried',
    );
  const ok =
    ['jaw', 'blink', 'smile', 'yaw', 'pitch', 'roll'].every(k => R[k].match > 0.6) &&
    lag[0] > 0.8 &&
    lag[1] < 400 &&
    light.state === 'off' &&
    !off.face &&
    !out.some(h => /odml|mediapipe|gstatic/.test(h));
  console.log(ok ? 'PASS' : 'FAIL', 'errors', errs.slice(0, 4));
};
