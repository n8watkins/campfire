// Records what comes out of a player's speakers, stamped with the shared clock, and finds how far apart two recordings are.
export const listen = (p, buses) =>
  p.evaluate(buses => {
    const C = G.snd.ctx;
    window.tape = {};
    for (const [n, path] of Object.entries(buses)) {
      const src = path.split('.').reduce((o, k) => o[k], G),
        r = C.createScriptProcessor(2048, 1, 1),
        z = C.createGain();
      z.gain.value = 0;
      const T = (window.tape[n] = []);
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
        T.push([G.net.now() + (e.playbackTime - C.currentTime) * 1000, env]);
      };
      src.connect(r);
      r.connect(z).connect(C.destination);
    }
  }, buses);
export const tape = (p, n) => p.evaluate(n => [window.tape[n], G.snd.ctx.sampleRate], n);
/** onsets on a 1 ms grid */
export function onsets([T, sr], t0, ms) {
  const y = new Float32Array(ms),
    hop = (128 / sr) * 1000;
  for (const [t, env] of T)
    env.forEach((v, i) => {
      const a = t + i * hop - t0;
      for (let k = Math.floor(a); k < a + hop; k++) if (k >= 0 && k < ms) y[k] = Math.max(y[k], v);
    });
  const o = new Float32Array(ms);
  let slow = 0;
  for (let i = 1; i < ms; i++) {
    slow += (y[i] - slow) * 0.02;
    o[i] = Math.max(0, y[i] - slow * 1.6);
  }
  return o;
}
export function offset(a, b, max = 400) {
  let best = [-1, 0];
  const na = Math.hypot(...a),
    nb = Math.hypot(...b);
  for (let d = -max; d <= max; d++) {
    let s = 0;
    for (let i = Math.max(0, -d); i < a.length && i + d < b.length; i++) s += a[i] * b[i + d];
    if (s > best[0]) best = [s, d];
  }
  return { ms: best[1], match: +(best[0] / (na * nb + 1e-9)).toFixed(2) };
}
