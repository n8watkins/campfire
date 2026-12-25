// The face library wants to report its use to its maker once a minute. Speed that minute up and make sure nothing gets out: first with everything in place, then with only the server's rule left.
import fs from 'node:fs';
import path from 'node:path';
const FAST = [
    'let mark = null,',
    'const si = self.setInterval.bind(self); self.setInterval = (f, ms, ...a) => si(f, ms >= 30000 ? 1500 : ms, ...a); let mark = null,',
  ],
  TELL = [
    "Promise.reject(new TypeError('Nothing leaves the camp.'))",
    "(console.warn('REFUSED ' + (u?.url || u)), Promise.reject(new TypeError('no')))",
  ],
  BARE = [
    `new URL(u?.url || u, self.location.href).origin === home && (o?.method || 'GET') === 'GET'
    ? real(u, o)
    : Promise.reject(new TypeError('Nothing leaves the camp.'))`,
    'real(u, o)',
  ];
export default async X => {
  const f = fs.readFileSync(process.env.DIR + '/0010.jpg').toString('base64');
  const one = async (name, patch) => {
    const log = path.resolve(`${X.out}/${name}.json`);
    fs.rmSync(log, { force: true });
    const p = await X.player(name, { w: 200, h: 200, patch: { 'facework.js': patch }, args: ['--log-net-log=' + log] });
    const n = await p.evaluate(async f => {
      G.E.render = () => {};
      const { SHAPES } = await import('/js/face.js'),
        w = new Worker('/js/facework.js', { type: 'module' }),
        ask = (m, t) =>
          new Promise(ok => {
            w.onmessage = e => ok(e.data);
            w.postMessage(m, t || []);
          });
      await ask({ shapes: SHAPES });
      let n = 0;
      for (let i = 0; i < 40; i++) {
        const b = await createImageBitmap(
            new Blob([Uint8Array.from(atob(f), c => c.charCodeAt(0))], { type: 'image/jpeg' }),
          ),
          r = await ask({ img: b }, [b]);
        if (r.t === 'face') n++;
        await new Promise(r => setTimeout(r, 150));
      }
      return n;
    }, f);
    const said = p.errs.slice();
    await p.context().browser().close();
    const t = fs.readFileSync(log, 'utf8'),
      hosts = [...new Set([...t.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)].map(a => a[1]))].filter(
        h => h !== 'localhost',
      );
    return { faces: n, said: [...new Set(said.map(s => s.slice(0, 190)))], hosts };
  };
  const [a, b] = await Promise.all([
    one('both', [FAST, TELL]),
    one('rule', [
      [
        FAST[0],
        "self.addEventListener('securitypolicyviolation', e => console.warn('RULE STOPPED ' + e.blockedURI)); " +
          FAST[1],
      ],
      BARE,
    ]),
  ]);
  console.log('with both blocks:', JSON.stringify(a));
  console.log('server rule only:', JSON.stringify(b));
  const bad = r => r.hosts.some(h => /odml|googleapis/.test(h));
  console.log(
    a.faces > 30 &&
      b.faces > 30 &&
      a.said.some(s => /REFUSED https:\/\/odml/.test(s)) &&
      b.said.some(s => /RULE STOPPED https:\/\/odml/.test(s)) &&
      !bad(a) &&
      !bad(b)
      ? 'PASS'
      : 'FAIL',
  );
};
