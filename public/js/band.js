// The instruments. Real recordings of an acoustic guitar, a banjo, a harmonica and hand drums, played one note at a time.
import { get } from './get.js';

// how each chord is fingered, low string to high; null is a string you don't play
const GUITAR = {
  G: [43, 47, 50, 55, 59, 67],
  G7: [43, 47, 50, 55, 59, 65],
  C: [null, 48, 52, 55, 60, 64],
  D: [null, null, 50, 57, 62, 66],
  D7: [null, null, 50, 57, 60, 66],
  Em: [40, 47, 52, 55, 59, 64],
  A7: [null, 45, 52, 55, 61, 64],
  A: [null, 45, 52, 57, 61, 64],
  Am: [null, 45, 52, 57, 60, 64],
  E7: [40, 47, 50, 56, 59, 64],
  Bm: [null, 47, 54, 59, 62, 66],
};
const ROOT = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const parse = c => {
  const m = c.match(/^([A-G][#b]?)(m?)(7?)$/) || [0, 'G', '', ''];
  return { r: ROOT[m[1]], t: [0, m[2] ? 3 : 4, 7, ...(m[3] ? [10] : [])] };
};
export const tones = c => {
  const p = parse(c);
  return p.t.map(x => (p.r + x) % 12);
};
const nearest = (open, set) => {
  for (let f = 0; f < 5; f++) if (set.includes((open + f) % 12)) return open + f;
  return open;
};
const banjo = {};
/** banjo strings: long D, G, B, D, then the short high one */
export const banjoShape = c =>
  (banjo[c] ??= [...[50, 55, 59, 62].map(o => nearest(o, tones(c))), nearest(67, tones(c))]);
export const guitarShape = c => GUITAR[c] || GUITAR.G;
export const CHORDS = Object.keys(GUITAR);

export class Band {
  constructor(snd) {
    this.snd = snd;
    this.b = {};
    this.chans = new Set();
  }
  get ready() {
    return !!this.b.guitar;
  }
  load() {
    return (this.loading ??= (async () => {
      const tab = JSON.parse(await (await get('./assets/snd/notes.json')).text()),
        C = this.snd.ctx;
      await Promise.all(
        Object.keys(tab).map(async k => {
          const raw = await (await get(`./assets/snd/${k}.mp3`)).arrayBuffer(),
            buf = await new Promise((ok, no) => {
              const p = C.decodeAudioData(raw, ok, no);
              p?.catch?.(() => {});
            }),
            d = buf.getChannelData(0);
          // every browser trims MP3s a little differently, so find the click we put at the front and measure from there
          let i = 0;
          const n = Math.min(d.length, buf.sampleRate * 0.4);
          let pk = 0;
          for (let q = 0; q < n; q++)
            if (Math.abs(d[q]) > pk) {
              pk = Math.abs(d[q]);
              i = q;
            }
          while (i > 0 && Math.abs(d[i - 1]) > pk * 0.35) i--;
          this.b[k] = { buf, at: i / buf.sampleRate, notes: tab[k] };
        }),
      );
    })().catch(e => {
      this.loading = null;
      throw e;
    }));
  }
  /** somewhere in the world a player's sound comes out of; pos null means it's yours */
  channel(pos, gain = 1) {
    const C = this.snd.ctx,
      g = C.createGain(),
      w = C.createGain(),
      c = { g, w, str: [], vol: gain };
    g.gain.value = gain;
    w.gain.value = 0.16;
    g.connect(w).connect(this.snd.wet);
    if (pos) {
      c.p = this.snd.panner(...pos, 2.6, 0.75);
      g.connect(c.p).connect(this.snd.music);
    } else g.connect(this.snd.music);
    this.chans.add(c);
    return c;
  }
  move(c, p) {
    if (c.p) this.snd.move(c.p, p[0], p[1], p[2]);
  }
  volume(c, v, s = 0.15) {
    if (c.vol === v) return;
    c.vol = v;
    c.g.gain.setTargetAtTime(v, this.snd.ctx.currentTime, s);
  }
  close(c) {
    if (!c) return;
    this.chans.delete(c);
    c.g.gain.setTargetAtTime(0, this.snd.ctx.currentTime, 0.1);
    setTimeout(() => {
      c.g.disconnect();
      c.w.disconnect();
      c.p?.disconnect();
    }, 900);
  }

  /** one recorded note; returns something you can stop */
  sample(c, kind, key, when, vel, o = {}) {
    const B = this.b[kind];
    if (!B) return null;
    const C = this.snd.ctx;
    let n,
      r = 1;
    if (typeof key === 'string') n = B.notes.find(x => x[0] === key);
    else {
      n = B.notes.reduce((a, x) => (Math.abs(x[0] - key) < Math.abs(a[0] - key) ? x : a));
      r = 2 ** ((key - n[0]) / 12 - n[3] / 1200);
    }
    if (!n) return null;
    const t = Math.max(when, C.currentTime),
      s = C.createBufferSource(),
      g = C.createGain();
    s.buffer = B.buf;
    s.playbackRate.value = r * (o.bend || 1);
    const len = Math.min(n[2], (o.dur || 99) * r + 0.2);
    g.gain.setValueAtTime(o.fade ? 0 : vel, t);
    if (o.fade) g.gain.linearRampToValueAtTime(vel, t + o.fade);
    s.connect(g);
    if (o.dark) {
      const f = C.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.dark;
      f.Q.value = 0.4;
      g.connect(f).connect(c.g);
    } else g.connect(c.g);
    s.start(t, B.at + n[1], len);
    const h = {
      t,
      stop: (at = C.currentTime, tau = 0.025) => {
        if (h.done) return;
        h.done = true;
        const q = Math.max(at, C.currentTime);
        if (q <= t) return s.stop(q); // it hasn't begun. Taking back its loudness would make it a loud one
        g.gain.cancelScheduledValues(q);
        g.gain.setTargetAtTime(0, q, tau);
        s.stop(q + tau * 7);
      },
    };
    if (o.dur) {
      const e = t + o.dur;
      g.gain.setTargetAtTime(0, e, o.rel || 0.05);
      s.stop(e + (o.rel || 0.05) * 7);
    }
    return h;
  }
  /** a string can only ring one note at a time */
  string(c, i, kind, midi, when, vel, o) {
    c.str[i]?.stop(when, 0.012);
    return (c.str[i] = this.sample(c, kind, midi, when, vel, o));
  }
  strum(c, chord, when, vel, dir = 1, o) {
    const s = guitarShape(chord),
      L = s.map((m, i) => [m, i]).filter(x => x[0] !== null),
      out = [];
    let q = dir > 0 ? L : L.slice(-4).reverse();
    if (dir < 0) vel *= 0.72;
    const gap = (dir > 0 ? 0.0105 : 0.008) * (1.25 - vel * 0.5);
    q.forEach(([m, i], k) =>
      out.push(
        this.string(
          c,
          i,
          'guitar',
          m,
          when + k * gap + Math.random() * 0.002,
          vel * (0.3 + 0.05 * Math.random()) * (dir > 0 && k > 3 ? 0.85 : 1),
          o,
        ),
      ),
    );
    return out;
  }
  bass(c, chord, when, vel, alt, o) {
    const s = guitarShape(chord),
      i = s.findIndex(x => x !== null),
      j = alt ? i + 1 : i;
    return [this.string(c, j, 'guitar', s[j], when, vel * 0.62, o)];
  }
  pick(c, chord, k, when, vel, o) {
    const s = guitarShape(chord),
      i = [2, 3, 4, 5][k & 3];
    return [this.string(c, i, 'guitar', s[i] ?? s[3], when, vel * 0.5, o)];
  }
  roll(c, chord, k, when, vel, o) {
    const s = banjoShape(chord),
      i = k % 5;
    return [this.string(c, i, 'banjo', s[i], when, vel * 0.62, o)];
  }
  drum(c, k, when, vel) {
    const n = ['bass', 'tone', 'slap', 'tap'][k],
      q = vel < 0.5 && k < 2 ? 'q' : '';
    return [this.sample(c, 'drum', `${n}${q}.${1 + ((Math.random() * 2) | 0)}`, when, vel * [1.0, 0.8, 0.75, 0.7][k])];
  }
  blow(c, midi, when, dur, vel, o = {}) {
    c.str[0]?.stop(when, 0.03);
    return [(c.str[0] = this.sample(c, 'harmonica', midi, when, vel * 0.5, { dur, fade: 0.012, rel: 0.045, ...o }))];
  }
}
