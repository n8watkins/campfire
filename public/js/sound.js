// Everything you hear that isn't a person: fire, crickets, owl, loon, wind, water, wood, footsteps, bear. All made here, no recordings.
import { clamp, rng, lerp, smooth } from './math.js';
import { shoreZ, inLake, ground } from './world.js';
const TAU = Math.PI * 2,
  rnd = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor(phone) {
    this.phone = phone;
    this.b = {};
    this.pos = [0, 1.6, 6];
    this.next = { owl: 25, loon: 14, lap: 0 };
    this.t = 0;
    this.hush = 0;
  }
  /** must be called from a tap or key press */
  start() {
    this.ctx?.resume();
    return (this.going ??= this.build().catch(e => {
      this.going = null; // so the next tap starts over
      throw e;
    }));
  }
  /** awake and making sound. A phone call stops the sound card's clock, and whatever is asked for meanwhile would all come out at once */
  get on() {
    return this.ready && this.ctx.state === 'running';
  }
  async build() {
    try {
      // or an iPhone with its silent switch on plays nothing at all
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch {
      /* older phones */
    }
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
    C.resume();
    const G = v => {
      const g = C.createGain();
      g.gain.value = v;
      return g;
    };
    this.master = G(1);
    const lim = C.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.ratio.value = 7;
    lim.attack.value = 0.004;
    lim.release.value = 0.16;
    lim.knee.value = 8;
    this.master.connect(lim).connect(C.destination);
    this.world = G(0.9);
    this.people = G(1.25);
    this.music = G(0.95);
    this.valley = C.createConvolver();
    this.valley.buffer = this.outdoors();
    this.wet = G(1);
    this.wet.connect(this.valley).connect(this.master);
    for (const b of [this.world, this.people, this.music]) b.connect(this.master);
    const s1 = G(0.1),
      s2 = G(0.2);
    this.people.connect(s1).connect(this.wet);
    this.music.connect(s2).connect(this.wet);
    try {
      await Promise.race([
        C.audioWorklet.addModule(new URL('./worklets.js', import.meta.url)),
        // a download that hangs would hold up every sound and your voice for good
        new Promise((_, no) => setTimeout(() => no(new Error('slow')), 15000)),
      ]);
    } catch (e) {
      C.close();
      this.ctx = null;
      throw e;
    }
    this.fireN = new AudioWorkletNode(C, 'fire', { numberOfInputs: 0, outputChannelCount: [1] });
    this.fireG = G(0.95);
    this.fireP = this.panner(0, 0.4, 0, 1.7, 1.05);
    this.fireN.connect(this.fireG).connect(this.fireP).connect(this.world);
    this.bake();
    this.bed();
    this.ready = true;
  }
  panner(x, y, z, ref = 1.6, roll = 1.1, cheap = this.phone) {
    const p = this.ctx.createPanner();
    p.panningModel = cheap ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.maxDistance = 300;
    this.move(p, x, y, z);
    return p;
  }
  move(p, x, y, z) {
    if (p.positionX) {
      const t = this.ctx.currentTime;
      p.positionX.setTargetAtTime(x, t, 0.03);
      p.positionY.setTargetAtTime(y, t, 0.03);
      p.positionZ.setTargetAtTime(z, t, 0.03);
      if (!p.k) {
        p.k = 1;
        p.positionX.value = x;
        p.positionY.value = y;
        p.positionZ.value = z;
      }
    } else p.setPosition(x, y, z);
  }
  ears(p, f) {
    this.pos = p;
    if (!this.ctx) return;
    const l = this.ctx.listener,
      t = this.ctx.currentTime;
    if (l.positionX) {
      const s = (a, v) => a.setTargetAtTime(v, t, 0.02);
      s(l.positionX, p[0]);
      s(l.positionY, p[1]);
      s(l.positionZ, p[2]);
      s(l.forwardX, f[0]);
      s(l.forwardY, f[1]);
      s(l.forwardZ, f[2]);
      l.upY.value = 1;
      l.upX.value = 0;
      l.upZ.value = 0;
    } else {
      l.setPosition(...p);
      l.setOrientation(...f, 0, 1, 0);
    }
  }
  make(sec, fn) {
    const C = this.ctx,
      n = Math.ceil(sec * C.sampleRate),
      b = C.createBuffer(1, n, C.sampleRate);
    fn(b.getChannelData(0), C.sampleRate, n);
    return b;
  }
  /** echo off trees and the far shore */
  outdoors() {
    const C = this.ctx,
      sr = C.sampleRate,
      n = Math.ceil(sr * 1.9),
      b = C.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c),
        r = rng(3 + c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr,
          k = clamp(1 - t * 0.75, 0.08, 1) * 0.5;
        lp += (r() * 2 - 1 - lp) * k;
        d[i] = lp * Math.exp(-t * 3.4) * 0.2 * smooth(0.02, 0.12, t);
      }
      for (let k = 0; k < 26; k++) {
        const t = 0.018 + r() * 0.32,
          i = Math.floor(t * sr);
        d[i] += (r() * 2 - 1) * 0.34 * Math.exp(-t * 7);
      }
      const e = Math.floor((0.71 + c * 0.03) * sr);
      for (let i = 0; i < 900; i++) d[e + i] += (r() * 2 - 1) * 0.035 * Math.sin((i / 900) * Math.PI);
    }
    return b;
  }
  bake() {
    const B = this.b,
      modes = (d, sr, L, amp = 1) => {
        for (const [f, a, dec] of L)
          for (let i = 0; i < d.length; i++) {
            const t = i / sr;
            d[i] += Math.sin(TAU * f * t) * a * amp * Math.exp(-t / dec);
          }
      },
      noise = (d, sr, a, dec, lo, t0 = 0) => {
        let y = 0;
        for (let i = Math.floor(t0 * sr); i < d.length; i++) {
          const t = i / sr - t0;
          y += (Math.random() * 2 - 1 - y) * lo;
          d[i] += y * a * Math.exp(-t / dec);
        }
      };
    B.dirt = Array.from({ length: 6 }, () =>
      this.make(0.2, (d, sr) => {
        noise(d, sr, 0.85, 0.022, 0.045);
        for (let k = 0; k < 10; k++)
          noise(
            d,
            sr,
            0.04 + Math.random() * 0.16,
            0.002 + Math.random() * 0.006,
            0.4 + Math.random() * 0.5,
            Math.random() * 0.085,
          );
      }),
    );
    B.dock = Array.from({ length: 5 }, () => {
      const f = rnd(118, 150);
      return this.make(0.28, (d, sr) => {
        modes(d, sr, [
          [f, 0.5, 0.05],
          [f * 1.72, 0.28, 0.035],
          [f * 2.9, 0.12, 0.02],
        ]);
        noise(d, sr, 0.3, 0.01, 0.15);
      });
    });
    B.chop = this.make(0.5, (d, sr) => {
      modes(d, sr, [
        [172, 0.7, 0.05],
        [305, 0.5, 0.035],
        [522, 0.3, 0.025],
        [1140, 0.12, 0.012],
      ]);
      noise(d, sr, 0.9, 0.012, 0.6);
      noise(d, sr, 0.28, 0.05, 0.35, 0.018);
    });
    B.split = this.make(0.55, (d, sr) => {
      modes(d, sr, [
        [240, 0.4, 0.05],
        [610, 0.35, 0.03],
        [1330, 0.2, 0.02],
      ]);
      for (let k = 0; k < 16; k++) noise(d, sr, 0.5 * Math.random(), 0.004, 0.7, Math.random() * 0.12);
      noise(d, sr, 0.5, 0.03, 0.5);
    });
    B.thud = this.make(0.5, (d, sr) => {
      modes(d, sr, [
        [92, 0.8, 0.07],
        [168, 0.4, 0.05],
        [270, 0.2, 0.03],
      ]);
      noise(d, sr, 0.4, 0.03, 0.12);
      for (let k = 0; k < 12; k++) noise(d, sr, 0.22 * Math.random(), 0.003, 0.8, 0.05 + Math.random() * 0.3);
    });
    B.whoosh = this.make(0.42, (d, sr, n) => {
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n,
          k = 0.03 + 0.17 * Math.sin(t * Math.PI) ** 2,
          w = Math.random() * 2 - 1;
        a += (w - a) * k;
        b += (a - b) * k * 0.3;
        d[i] = (a - b) * Math.sin(t * Math.PI) ** 3 * 0.9;
      }
    });
    B.plip = Array.from({ length: 4 }, () => {
      const f = rnd(420, 760);
      return this.make(0.32, (d, sr) => {
        let ph = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / sr;
          ph += (TAU * f * (1 + 2.4 * Math.min(1, t / 0.06))) / sr;
          d[i] += Math.sin(ph) * 0.42 * Math.exp(-t / 0.035) * Math.min(1, t * 500);
        }
        noise(d, sr, 0.38, 0.05, 0.5);
      });
    });
    B.splash = this.make(0.8, (d, sr) => {
      noise(d, sr, 0.8, 0.12, 0.3);
      noise(d, sr, 0.4, 0.2, 0.6, 0.06);
    });
    B.tink = this.make(0.3, (d, sr) =>
      modes(d, sr, [
        [2130, 0.16, 0.05],
        [3490, 0.12, 0.035],
        [5230, 0.07, 0.02],
        [860, 0.08, 0.03],
      ]),
    );
    B.crunch = this.make(0.6, (d, sr) => {
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 13; k++) noise(d, sr, 0.36 * Math.random(), 0.004, 0.5, j * 0.19 + Math.random() * 0.09);
    });
    B.puff = this.make(0.7, (d, sr, n) => {
      let a = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        a += (Math.random() * 2 - 1 - a) * 0.16;
        d[i] = a * Math.sin(Math.min(1, t * 5) * 1.57) * Math.exp(-t * 4.2) * 1.5;
      }
    });
    B.pour = this.make(1.5, (d, sr, n) => {
      let a = 0,
        p = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        a += (Math.random() * 2 - 1 - a) * 0.2;
        p += (TAU * (300 + t * 330 + 60 * Math.sin(t * 90))) / sr;
        d[i] = (a * 0.24 + Math.sin(p) * 0.05 * Math.random()) * Math.sin(clamp(t / 1.5) * Math.PI) ** 0.5;
      }
    });
    // crickets: three-pulse chirps and one steady trill
    B.cricket = [4350, 4720, 3980, 5050].map(f =>
      this.make(0.12, (d, sr) => {
        for (let i = 0; i < d.length; i++) {
          const t = i / sr;
          for (let k = 0; k < 3; k++) {
            const u = t - k * 0.031;
            if (u > 0 && u < 0.021)
              d[i] += Math.sin(TAU * f * (1 - u * 0.9) * t) * Math.sin((u / 0.021) * Math.PI) ** 1.4 * 0.3;
          }
        }
      }),
    );
    B.trill = this.make(3, (d, sr, n) => {
      for (let i = 0; i < n; i++) {
        const t = i / sr,
          a = Math.max(0, Math.sin(TAU * 43 * t));
        d[i] = Math.sin(TAU * 3120 * t) * a * a * 0.1 * (0.8 + 0.2 * Math.sin((TAU * t) / 3));
      }
    });
    const hoot = (d, sr, L) => {
      for (const [t0, dur, f, a] of L)
        for (let i = Math.floor(t0 * sr); i < (t0 + dur) * sr && i < d.length; i++) {
          const u = (i / sr - t0) / dur,
            e = Math.sin(u * Math.PI) ** 0.7;
          const ph = TAU * f * dur * (u + (0.035 * Math.sin(u * Math.PI)) / Math.PI);
          d[i] += (Math.sin(ph) + 0.16 * Math.sin(2 * ph) + 0.05 * Math.sin(3 * ph)) * e * a * 0.5;
        }
    };
    B.owl = this.make(3.3, (d, sr) =>
      hoot(d, sr, [
        [0, 0.32, 318, 0.8],
        [0.44, 0.13, 312, 0.6],
        [0.63, 0.46, 344, 1],
        [1.45, 0.4, 318, 0.8],
        [2.15, 0.46, 314, 0.75],
      ]),
    );
    B.owl2 = this.make(1.6, (d, sr) =>
      hoot(d, sr, [
        [0, 0.38, 372, 0.7],
        [0.62, 0.52, 366, 0.8],
      ]),
    );
    B.loon = this.make(3.2, (d, sr, n) => {
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr,
          f =
            t < 0.55
              ? 640 + 60 * smooth(0, 0.5, t)
              : t < 2.0
                ? lerp(700, 1010, smooth(0.55, 0.82, t)) - 25 * smooth(1.2, 2, t)
                : lerp(985, 760, smooth(2.0, 2.3, t));
        ph += (TAU * f) / sr;
        const e = smooth(0, 0.12, t) * smooth(3.1, 2.35, t);
        d[i] = (Math.sin(ph) + 0.22 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph)) * e * 0.42;
      }
    });
    // the bear: a rough low voice, and wet sniffing
    const beast = (sec, f0, a) =>
      this.make(sec, (d, sr, n) => {
        let ph = 0,
          lp = 0;
        const F = [
          [250, 0.9965, 1],
          [560, 0.993, 0.7],
          [1040, 0.985, 0.34],
          [2300, 0.96, 0.1],
        ].map(([f, q, g]) => ({ b1: 2 * q * Math.cos((TAU * f) / sr), b2: -q * q, g: g * (1 - q) * 6, a: 0, b: 0 }));
        let j = 1;
        for (let i = 0; i < n; i++) {
          const t = i / n;
          if (Math.random() < 90 / sr) j = 0.82 + Math.random() * 0.36;
          const f = f0 * (1.25 - 0.45 * t + 0.18 * Math.sin(t * 9)) * j;
          ph += f / sr;
          if (ph > 1) ph -= 1;
          const pulse = Math.exp(-ph * 7) * 1.6 - 0.23;
          lp += (Math.random() * 2 - 1 - lp) * 0.5;
          const x = pulse * (0.75 + 0.5 * lp) + lp * 0.5 * Math.exp(-ph * 3);
          let y = 0;
          for (const r of F) {
            const v = x * r.g + r.b1 * r.a + r.b2 * r.b;
            r.b = r.a;
            r.a = v;
            y += v;
          }
          d[i] = Math.tanh(y * 1.9) * a * smooth(0, 0.09, t) * smooth(1, 0.6, t);
        }
      });
    B.growl = [beast(2.3, 58, 0.85), beast(1.7, 66, 0.8)];
    B.roar = beast(2.8, 92, 1);
    B.sniff = this.make(1.1, (d, sr, n) => {
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr,
          u = (t % 0.37) / 0.37;
        a += (Math.random() * 2 - 1 - a) * 0.22;
        b += (a - b) * 0.04;
        d[i] = (a - b) * Math.sin(clamp(u * 1.6) * Math.PI) ** 2 * 0.7;
      }
    });
  }
  bed() {
    const C = this.ctx,
      G = v => {
        const g = C.createGain();
        g.gain.value = v;
        return g;
      },
      F = (type, f, q = 0.7) => {
        const x = C.createBiquadFilter();
        x.type = type;
        x.frequency.value = f;
        x.Q.value = q;
        return x;
      },
      nb = C.createBuffer(2, C.sampleRate * 7, C.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = nb.getChannelData(c);
      let p = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        p = p * 0.97 + w * 0.03;
        d[i] = p * 2.2 + w * 0.12;
      }
      const n = 9000;
      for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n);
    }
    const loop = r => {
      const s = C.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      s.loopEnd = 7 - 9000 / C.sampleRate;
      s.playbackRate.value = r;
      s.start(0, Math.random() * 5);
      return s;
    };
    this.wind = G(0.05);
    loop(0.8)
      .connect(F('bandpass', 380, 0.5))
      .connect(this.wind)
      .connect(this.world);
    this.leaf = G(0.012);
    loop(1)
      .connect(F('highpass', 2600, 0.4))
      .connect(this.leaf)
      .connect(this.world);
    this.lap = G(0);
    this.lapP = this.panner(3, -0.6, -14, 3.5, 1.3);
    loop(0.9)
      .connect(F('lowpass', 820, 0.5))
      .connect(this.lap)
      .connect(this.lapP)
      .connect(this.world);
    this.crk = Array.from({ length: this.phone ? 5 : 9 }, (_, i) => {
      const a = i * 2.4 + 0.5,
        r = 8 + ((i * 5.3) % 16),
        x = Math.sin(a) * r,
        z = Math.max(-11, Math.cos(a) * r),
        g = G(1),
        p = this.panner(x, ground(x, z) + 0.1, z, 3.2, 1.0);
      g.connect(p).connect(this.world);
      return {
        x,
        z,
        g,
        b: this.b.cricket[i % 4],
        every: rnd(0.55, 1.25),
        t: Math.random() * 2,
        rest: rnd(4, 16),
        vol: rnd(0.35, 0.8),
        q: 1,
      };
    });
    const tr = C.createBufferSource();
    tr.buffer = this.b.trill;
    tr.loop = true;
    this.trill = G(0.1);
    tr.connect(this.trill).connect(this.world);
    tr.start();
  }
  /** play a sound at a place. o: {v volume, r pitch, ref, wet} */
  play(b, x, y, z, o = {}) {
    if (!this.on || !b) return;
    if (Array.isArray(b)) b = b[(Math.random() * b.length) | 0];
    const C = this.ctx,
      s = C.createBufferSource(),
      g = C.createGain();
    s.buffer = b;
    s.playbackRate.value = o.r || 1;
    g.gain.value = o.v ?? 1;
    s.connect(g);
    if (o.flat) g.connect(this.world);
    else {
      const p = this.panner(x, y, z, o.ref || 1.6, o.roll || 1.1);
      g.connect(p).connect(this.world);
      if (o.wet) {
        const w = C.createGain();
        w.gain.value = o.wet * clamp(3 / (1 + Math.hypot(x - this.pos[0], z - this.pos[2]) * 0.12), 0.3, 1);
        g.connect(w).connect(this.wet);
      }
    }
    s.start(C.currentTime + (o.at || 0));
    return s;
  }
  step(x, y, z, dock, sp, me) {
    this.play(dock ? this.b.dock : this.b.dirt, x, y, z, {
      v: (me ? 0.3 : 0.42) * (0.55 + 0.2 * sp) * (dock ? 1.2 : 1),
      r: rnd(0.88, 1.14),
    });
  }
  tap() {
    this.play(this.b.tink, 0, 0, 0, { flat: true, v: 0.35, r: rnd(0.96, 1.05) });
  }
  /** bear: how close danger is, 0..1. crickets hold their breath */
  tick(dt, level, wind, danger) {
    if (!this.on) return;
    const C = this.ctx,
      t = C.currentTime,
      p = this.pos;
    this.t += dt;
    this.fireN.parameters.get('level').setTargetAtTime(clamp(level, 0, 1.6), t, 0.4);
    const w = Math.hypot(...(wind || [0.5, 0]));
    this.wind.gain.setTargetAtTime(
      0.028 + 0.075 * w * (0.6 + 0.4 * Math.sin(this.t * 0.21) + 0.3 * Math.sin(this.t * 0.57 + 2)),
      t,
      0.6,
    );
    this.leaf.gain.setTargetAtTime(0.004 + 0.014 * w * Math.max(0, Math.sin(this.t * 0.19 + 1)), t, 0.8);
    this.hush = lerp(this.hush, danger, 1 - Math.exp(-dt * 1.5));
    this.trill.gain.setTargetAtTime(0.085 * (1 - 0.85 * this.hush), t, 0.5);
    const sz = shoreZ(p[0]);
    this.move(this.lapP, clamp(p[0], -30, 30), -0.6, Math.min(sz, p[2]));
    if ((this.next.lap -= dt) < 0) {
      this.next.lap = rnd(1.8, 4.2);
      const g = this.lap.gain,
        a = rnd(0.25, 0.6);
      g.cancelScheduledValues(t);
      g.setTargetAtTime(a, t, 0.35);
      g.setTargetAtTime(0.06, t + 0.8, 0.7);
    }
    for (const c of this.crk) {
      const d = Math.hypot(c.x - p[0], c.z - p[2]),
        q = d < 4.2 || this.hush > 0.5 ? 0 : 1;
      c.q += (q - c.q) * Math.min(1, dt * (q ? 0.35 : 8));
      if ((c.rest -= dt) < -9) c.rest = rnd(3, 14);
      if ((c.t -= dt) < 0) {
        c.t = c.every * rnd(0.96, 1.05);
        if (c.rest < 0 && c.q > 0.3) {
          const s = C.createBufferSource();
          s.buffer = c.b;
          s.playbackRate.value = rnd(0.99, 1.01);
          c.g.gain.value = c.vol * c.q * 0.5;
          s.connect(c.g);
          s.start();
        }
      }
    }
    if ((this.next.owl -= dt) < 0) {
      this.next.owl = rnd(48, 130);
      const a = rnd(-1.8, 1.8),
        x = Math.sin(a) * 38,
        z = Math.cos(a) * 38;
      if (this.hush < 0.3) {
        this.play(this.b.owl, x, 9, z, { v: 1.1, ref: 9, wet: 0.5, r: rnd(0.96, 1.03) });
        if (Math.random() < 0.5) this.play(this.b.owl2, -x, 8, z + 15, { v: 0.8, ref: 9, wet: 0.6, at: rnd(4, 6) });
      }
    }
    if ((this.next.loon -= dt) < 0) {
      this.next.loon = rnd(70, 170);
      this.play(this.b.loon, rnd(-40, 40), 0, -70, { v: 0.9, ref: 14, wet: 0.8, r: rnd(0.95, 1.05) });
    }
  }
}
