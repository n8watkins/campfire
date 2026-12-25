// A pretend internet connection: delay, jitter, lost packets and limited speed, between one player and the server.
// Lost packets on TCP don't vanish, they arrive late and hold up everything behind them, so that is what this does.
import net from 'node:net';
export const PROFILES = {
  '5g': { name: 'average 5G', rtt: 40, jitter: 10, loss: 0.003, up: 20e6, down: 150e6 },
  phone: { name: 'ordinary phone connection', rtt: 85, jitter: 28, loss: 0.01, up: 3e6, down: 12e6 },
  weak: { name: 'weak signal', rtt: 160, jitter: 55, loss: 0.03, up: 0.7e6, down: 2e6 },
};
export function link(target, prof) {
  const P = typeof prof === 'string' ? PROFILES[prof] : prof,
    stat = { up: 0, down: 0, lost: 0 };
  const pipe = (from, to, bw, dir) => {
    let free = 0,
      last = 0;
    const q = [];
    let timer = null;
    const run = () => {
      timer = null;
      const now = performance.now();
      while (q.length && q[0][0] <= now + 0.4) {
        const [, b] = q.shift();
        if (!to.destroyed) to.write(b);
      }
      if (q.length) timer = setTimeout(run, Math.max(0, q[0][0] - performance.now()));
    };
    from.on('data', b => {
      for (let o = 0; o < b.length; o += 1400) {
        const c = b.subarray(o, o + 1400),
          now = performance.now();
        stat[dir] += c.length;
        free = Math.max(free, now) + ((c.length * 8) / bw) * 1000;
        let d =
          P.rtt / 2 +
          Math.abs((Math.random() + Math.random() + Math.random() - 1.5) / 1.5) * P.jitter * 1.6 -
          P.jitter * 0.4;
        if (Math.random() < P.loss) {
          stat.lost++;
          d += P.rtt * (Math.random() < 0.75 ? 1.1 : 0) + (Math.random() < 0.25 ? 220 : 0);
        }
        last = Math.max(last, free + Math.max(1, d));
        q.push([last, c]);
      }
      if (!timer) timer = setTimeout(run, Math.max(0, q[0][0] - performance.now()));
    });
    from.on('close', () => setTimeout(() => to.destroy(), P.rtt));
    from.on('error', () => to.destroy());
  };
  const S = net.createServer(c => {
    c.setNoDelay(true);
    const s = net.connect(target, '127.0.0.1');
    s.setNoDelay(true);
    pipe(c, s, P.up, 'up');
    pipe(s, c, P.down, 'down');
  });
  return new Promise(ok =>
    S.listen(0, '127.0.0.1', () => ok({ port: S.address().port, stat, P, close: () => S.close() })),
  );
}
