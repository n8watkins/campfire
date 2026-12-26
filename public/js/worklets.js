// Runs on the audio thread: the sound of the fire, the microphone tap, and the buffer that smooths out friends' voices.
const RATE = 48000,
  // Nobody's sound is held back longer than this, in samples: 0.45 s.
  MOST = 21600,
  // After a gap we wait longer, by at most `more`. After `calm` seconds without trouble a little less again, by at most
  // `less`. Talk has to be quick, so it takes a gap now and then. Playing has to be whole, and is moved to the beat anyway.
  TALK = { calm: 2, less: 960, more: 2880 },
  PLAY = { calm: 12, less: 960, more: 5760 };

/** Burning wood: a low roar, a hiss, and thousands of tiny cracks. */
class Fire extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'level', defaultValue: 1, minValue: 0, maxValue: 2, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.g = Array.from({ length: 14 }, () => ({ a: 0, y1: 0, y2: 0, b1: 0, b2: 0, e: 0, d: 0 }));
    this.r1 = this.r2 = this.r3 = this.h = this.hp = 0;
    this.m = 0.5;
    this.mt = 0.5;
    this.n = 0;
    this.k = 0;
    this.burst = 0;
  }
  crack(big) {
    const s = this.g[this.k++ % 14],
      f = big ? 500 + Math.random() * 1500 : 1300 * Math.exp(Math.random() * 1.7),
      q = big ? 0.986 : 0.93 + Math.random() * 0.05,
      w = (2 * Math.PI * f) / sampleRate;
    s.b1 = 2 * q * Math.cos(w);
    s.b2 = -q * q;
    s.y1 = s.y2 = 0;
    s.e = big ? 0.55 + Math.random() * 0.5 : 0.05 + 0.38 * Math.random() ** 4;
    s.d = Math.exp(-1 / (sampleRate * (big ? 0.006 + Math.random() * 0.01 : 0.0006 + Math.random() * 0.0035)));
  }
  process(_, [[o]], { level: [L] }) {
    const dt = o.length / sampleRate;
    if (Math.random() < 0.35 * dt) this.burst = 1;
    this.burst *= Math.exp(-dt * 5);
    const rate = (3 + 15 * L + 90 * this.burst * L) * dt;
    if (Math.random() < rate) this.crack(false);
    if (Math.random() < rate * 0.4) this.crack(false);
    if (Math.random() < 0.42 * L * dt) this.crack(true);
    if (--this.n < 0) {
      this.n = 14 + Math.random() * 40;
      this.mt = 0.25 + Math.random() * 0.9;
    }
    for (let i = 0; i < o.length; i++) {
      const w = Math.random() * 2 - 1;
      this.m += (this.mt - this.m) * 0.0004;
      this.r1 += (w - this.r1) * 0.012;
      this.r2 += (this.r1 - this.r2) * 0.02;
      this.r3 += (this.r2 - this.r3) * 0.5;
      this.h += (w - this.h) * 0.32;
      const hiss = w - this.h;
      let v = this.r3 * 5.2 * L * this.m + hiss * 0.01 * L * (0.5 + this.m);
      for (const s of this.g)
        if (s.e > 1e-4) {
          const x = (Math.random() * 2 - 1) * s.e,
            y = x + s.b1 * s.y1 + s.b2 * s.y2;
          s.y2 = s.y1;
          s.y1 = y;
          s.e *= s.d;
          v += y * 0.34;
        } else if (s.y1) {
          const y = s.b1 * s.y1 + s.b2 * s.y2;
          s.y2 = s.y1;
          s.y1 = Math.abs(y) < 1e-6 ? 0 : y;
          v += y * 0.34;
        }
      // a crack right in front of you would otherwise turn down every voice and the music for a third of a second
      o[i] = 0.6 * Math.tanh(v / 0.6);
    }
    return true;
  }
}
registerProcessor('fire', Fire);

/** Cuts the microphone into 20 ms pieces at 48 kHz whatever the device runs at. */
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.f = new Float32Array(960);
    this.n = 0;
    this.p = 0;
    this.last = 0;
    this.s = sampleRate / RATE;
    this.port.onmessage = () => {
      this.dead = true;
    };
  }
  process([[x]]) {
    if (this.dead) return false;
    if (!x) return true;
    const put = v => {
      this.f[this.n++] = v;
      if (this.n === 960) {
        this.port.postMessage(this.f, [this.f.buffer]);
        this.f = new Float32Array(960);
        this.n = 0;
      }
    };
    if (this.s === 1) for (let i = 0; i < x.length; i++) put(x[i]);
    else {
      let p = this.p;
      while (p < x.length) {
        const i = Math.floor(p),
          a = i ? x[i - 1] : this.last;
        put(a + (x[i] - a) * (p - i));
        p += this.s;
      }
      this.p = p - x.length;
      this.last = x[x.length - 1];
    }
    return true;
  }
}
registerProcessor('mic', Mic);

/** Plays someone else's sound evenly even though it arrives in lumps. Waits a little, then speeds up or slows down by a hair to keep a safe amount in hand. */
class Speaker extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = 131072;
    this.b = new Float32Array(this.N);
    this.r = 0;
    this.w = 0;
    this.on = false;
    // how much is kept in hand, in samples: as little as this friend's connection allows
    this.tgt = 2880;
    this.g = 0;
    this.end = -1;
    this.st = RATE / sampleRate;
    this.low = 1e9;
    this.lowN = 0;
    this.music = false;
    this.tick = 0;
    this.miss = 0;
    this.v = 0;
    // a step in the sound is a click, so it is taken in a few milliseconds instead
    this.d = 0;
    this.cut = false;
    // samples since the sound stopped coming, or -1
    this.hole = -1;
    this.tags = [];
    this.port.onmessage = ({ data: m }) => {
      if (m.stop) {
        this.dead = true;
        return;
      }
      this.music = !!m.music;
      if (m.pcm) {
        if (m.tag !== undefined) this.tags.push([this.w, m.tag]);
        const x = m.pcm;
        // rubbish unpacks to something a hundred times too loud, or to no number at all, which would silence every filter
        for (let i = 0; i < x.length; i++) this.b[(this.w + i) % this.N] = x[i] > 1 ? 1 : x[i] < -1 ? -1 : x[i] || 0;
        this.w += x.length;
        if (this.w - this.r > MOST + 21600) {
          this.r = this.w - this.tgt;
          this.cut = true;
        }
      }
      this.end = m.end ? this.w : -1;
    };
  }
  at(p) {
    const i = Math.floor(p),
      f = p - i,
      N = this.N,
      b = this.b,
      a = b[(i - 1 + N) % N],
      c = b[i % N],
      d = b[(i + 1) % N],
      e = b[(i + 2) % N],
      k = 0.5 * (d - a),
      l = a - 2.5 * c + 2 * d - 0.5 * e,
      m = 0.5 * (e - a) + 1.5 * (c - d);
    return ((m * f + l) * f + k) * f + c;
  }
  /** the length of the last wave of the sound: 2 to 20 ms */
  wave() {
    const { b, N } = this,
      r = Math.floor(this.r),
      like = (L, s) => {
        let x = 0,
          y = 1e-9;
        for (let i = 1; i <= 720; i += s) {
          const o = b[(r - i - L + N) % N];
          x += o * b[(r - i + N) % N];
          y += o * o;
        }
        return x > 0 ? (x * x) / y : 0;
      };
    if (r < 1700) return 0;
    let L = 960,
      best = 0;
    for (let l = 96; l <= 960; l += 4) {
      const q = like(l, 7);
      if (q > best) {
        best = q;
        L = l;
      }
    }
    best = 0;
    for (let l = L - 3, m = L; l <= m + 3; l++) {
      const q = like(l, 1);
      if (q > best) {
        best = q;
        L = l;
      }
    }
    return L;
  }
  put(s) {
    if (this.cut) {
      this.d = this.v - s;
      this.cut = false;
    }
    this.d *= 0.97;
    return (this.v = s + this.d);
  }
  process(_, [[o]]) {
    if (this.dead) return false;
    const have = this.w - this.r,
      way = this.music ? PLAY : TALK;
    let i = 0;
    if (!this.on && this.hole >= 0) i = this.fill(o, have);
    if (!this.on && this.hole < 0) {
      if (have >= this.tgt || (this.end >= 0 && have > 3)) {
        this.on = this.cut = true;
        this.g = 0;
      } else {
        // the rest of the fade-out, or stopping makes a click
        for (; Math.abs(this.v) > 1e-4 && i < o.length; i++) o[i] = this.v *= 0.97;
        this.beat(have);
        return true;
      }
    }
    const lim = this.music ? (have - this.tgt > 1900 ? 0.01 : 0.005) : 0.045,
      sp = (this.sp = this.st * (1 + Math.max(-lim, Math.min(lim, ((have - this.tgt) / RATE) * 0.7))));
    for (; this.on && i < o.length; i++) {
      if (this.w - this.r < 3) {
        this.on = false;
        if (this.end >= 0) {
          for (; i < o.length; i++) o[i] = this.v *= 0.97;
          break;
        }
        this.miss++;
        this.r = Math.min(this.r, this.w - 3); // big steps at low rates can end up past the last of it
        this.hole = this.need = 0;
        this.low = 1e9;
        this.lowN = 0;
        this.L = this.wave();
        this.q = this.r;
        i += this.fill(o.subarray(i), this.w - this.r);
        break;
      }
      this.g = Math.min(1, this.g + 0.006);
      o[i] = this.put(this.at(this.r) * this.g);
      this.r += sp;
    }
    if (this.on && this.end < 0) {
      this.low = Math.min(this.low, this.w - this.r);
      this.lowN += o.length;
      if (this.lowN > sampleRate * way.calm) {
        if (this.low > 1500) this.tgt = Math.max(1680, this.tgt - Math.min(way.less, (this.low - 1100) * 0.5));
        this.low = 1e9;
        this.lowN = 0;
      }
    }
    while (this.tags.length && this.r >= this.tags[0][0])
      this.port.postMessage({ played: this.tags.shift()[1], t: currentTime + o.length / sampleRate });
    this.beat(have);
    return true;
  }
  /**
   * Nothing came in time. The last wave goes on, fainter and fainter, which hides a short gap. When there is sound again
   * it takes over where a wave ends, so the two join up. Returns how much of `o` is filled.
   */
  fill(o, have) {
    const back = have >= Math.min(this.tgt, 1920) || (this.end >= 0 && have > 3);
    if (this.end >= 0 && !back) {
      this.hole = -1;
      return 0;
    }
    if (back && !this.need) this.need = this.hole + 1;
    for (let i = 0; i < o.length; i++) {
      const e = this.L ? Math.min(1, 1.12 - this.hole / (sampleRate * 0.085)) : 0,
        done = e <= 0 || this.q >= this.r;
      if (back && done) {
        // as much more in hand as would have hidden it, but one long outage says little about the next minute
        this.tgt = Math.min(MOST, this.tgt + Math.min((this.music ? PLAY : TALK).more, this.need * this.st));
        this.g = Math.max(0, e);
        this.on = true;
        this.cut = true;
        this.hole = -1;
        return i;
      }
      if (this.q >= this.r) {
        this.q -= this.L;
        this.cut = true;
      }
      if (e > 0) {
        o[i] = this.put(this.at(this.q) * e);
        this.q += this.sp;
      } else o[i] = this.v *= 0.97;
      this.hole++;
    }
    return o.length;
  }
  beat(h) {
    if (++this.tick > 36) {
      this.tick = 0;
      this.port.postMessage({ have: h / 48, tgt: this.tgt / 48, miss: this.miss, on: this.on });
    }
  }
}
registerProcessor('speaker', Speaker);
