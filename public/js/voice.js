// Live voices. Your microphone goes out in 20 ms pieces; friends' voices come from where they stand, and mouths move with the sound.
import { T, AUDIO_HEAD, CODEC } from './wire.js';
import { clamp } from './math.js';
import { VIS } from './visemes.js';

// ---- a tiny codec for browsers without Opus: IMA ADPCM, 24 kHz, 4 bits a sample
const IX = [-1, -1, -1, -1, 2, 4, 6, 8],
  ST = Int32Array.from({ length: 89 }, (_, i) => Math.floor(7 * 1.1 ** i + (i > 40 ? 0 : 0.5)));
{
  const S = [
    7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107,
    118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
    1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894,
    6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794,
    32767,
  ];
  ST.set(S);
}
export class Adpcm {
  constructor() {
    this.p = 0;
    this.i = 0;
    this.z = 0;
  }
  enc(x) {
    const out = new Uint8Array(4 + 240),
      d = new DataView(out.buffer);
    d.setInt16(0, this.p, true);
    out[2] = this.i;
    let p = this.p,
      ix = this.i;
    for (let k = 0; k < 480; k++) {
      const a = x[k * 2],
        b = x[k * 2 + 1],
        s = (clamp((this.z + 2 * a + b) * 0.25, -1, 1) * 32767) | 0;
      this.z = b;
      let e = s - p,
        c = 0,
        st = ST[ix],
        v = st >> 3;
      if (e < 0) {
        c = 8;
        e = -e;
      }
      if (e >= st) {
        c |= 4;
        e -= st;
        v += st;
      }
      st >>= 1;
      if (e >= st) {
        c |= 2;
        e -= st;
        v += st;
      }
      st >>= 1;
      if (e >= st) {
        c |= 1;
        v += st;
      }
      p = clamp(c & 8 ? p - v : p + v, -32768, 32767);
      ix = clamp(ix + IX[c & 7], 0, 88);
      out[4 + (k >> 1)] |= k & 1 ? c << 4 : c;
    }
    this.p = p;
    this.i = ix;
    return out;
  }
  dec(u) {
    const d = new DataView(u.buffer, u.byteOffset, u.length),
      o = new Float32Array(960);
    let p = d.getInt16(0, true),
      ix = Math.min(88, u[2]),
      last = this.z;
    for (let k = 0; k < 480; k++) {
      const c = k & 1 ? u[4 + (k >> 1)] >> 4 : u[4 + (k >> 1)] & 15,
        st = ST[ix];
      let v = st >> 3;
      if (c & 4) v += st;
      if (c & 2) v += st >> 1;
      if (c & 1) v += st >> 2;
      p = clamp(c & 8 ? p - v : p + v, -32768, 32767);
      ix = clamp(ix + IX[c & 7], 0, 88);
      const s = p / 32768;
      o[k * 2] = (last + s) * 0.5;
      o[k * 2 + 1] = s;
      last = s;
    }
    this.z = last;
    return o;
  }
}
export async function opusOk() {
  try {
    if (!('AudioEncoder' in window) || !('AudioDecoder' in window)) return false;
    const c = { codec: 'opus', sampleRate: 48000, numberOfChannels: 1 };
    return (
      (await AudioEncoder.isConfigSupported({ ...c, bitrate: 32000 })).supported &&
      (await AudioDecoder.isConfigSupported(c)).supported
    );
  } catch {
    return false;
  }
}

// ---- lips from sound
export class Mouth {
  constructor(ctx) {
    const a = (this.a = ctx.createAnalyser());
    a.fftSize = 1024;
    a.smoothingTimeConstant = 0.35;
    this.f = new Float32Array(a.frequencyBinCount);
    this.hz = ctx.sampleRate / 1024;
    this.vis = new Float32Array(14);
    this.jaw = 0;
    this.talk = 0;
    this.pk = 0.02;
    this.old = 0;
  }
  band(a, b) {
    let s = 0,
      i = Math.max(1, Math.round(a / this.hz)),
      e = Math.min(this.f.length, Math.round(b / this.hz)); // a Bluetooth headset may not go that high
    const n = e - i;
    for (; i < e; i++) s += 10 ** (this.f[i] / 10);
    return s / Math.max(1, n);
  }
  tick(dt) {
    this.a.getFloatFrequencyData(this.f);
    const v = this.vis,
      g = (a, b) => Math.sqrt(this.band(a, b));
    const b0 = g(110, 380),
      b1 = g(380, 700),
      b2 = g(700, 1150),
      b3 = g(1150, 1900),
      b4 = g(1900, 3100),
      s = g(4300, 8500),
      sum = b0 + b1 + b2 + b3 + b4 + 1e-7,
      loud = b0 * 0.6 + b1 + b2 * 1.2 + b3 + b4;
    this.pk = Math.max(this.pk * Math.exp(-dt * 0.25), loud, 0.0016);
    const L = clamp((loud / this.pk) * 1.5 - 0.1),
      on = loud > 0.0011 ? 1 : 0;
    const t = (this.talk = this.talk + (L * on - this.talk) * (1 - Math.exp(-dt * (L * on > this.talk ? 32 : 13))));
    v.fill(0);
    if (t < 0.03) {
      this.jaw *= Math.exp(-dt * 16);
      return this;
    }
    const [n0, n1, n2, n3, n4] = [b0, b1, b2, b3, b4].map(x => x / sum),
      sib = clamp(s / (loud * 0.22 + 1e-6) - 0.75),
      V = (n, x) => {
        v[VIS.indexOf(n)] = clamp(x);
      },
      k = clamp(t * 1.5);
    V('aa', k * clamp((n2 * 2.6 + n1 * 0.8 - 0.62) * 1.8));
    V('E', k * clamp((n3 + n1 * 0.6 - 0.28) * 2.0));
    V('I', k * clamp((n4 * 2.1 + n0 * 0.7 - 0.52) * 1.7));
    V('O', k * clamp((n1 * 1.6 + n2 * 0.7 - n3 * 1.2 - n4 * 1.4 - 0.3) * 2.0));
    V('U', k * clamp((n0 * 1.7 - n2 * 0.9 - n3 - n4 - 0.42) * 1.7));
    V('SS', sib * 0.8);
    V('CH', sib * clamp(n4 * 2) * 0.5);
    V('FF', clamp(sib * 0.5 - k * 0.3));
    const drop = clamp((this.old - t) * 6);
    V('PP', drop * 0.9 * (1 - k));
    V('nn', clamp(n0 * 1.4 - 0.6) * 0.5 * (1 - v[9]));
    this.old = this.old + (t - this.old) * 0.3;
    this.jaw += (clamp(t * (0.25 + n2 * 1.7 + n1 * 0.9) - sib * 0.4) - this.jaw) * (1 - Math.exp(-dt * 30));
    return this;
  }
}

export class Voice {
  constructor(snd, net, on) {
    this.snd = snd;
    this.net = net;
    this.on = on;
    this.sp = new Map();
    this.seq = 0;
    this.opus = false;
    this.room = true;
    this.level = 0;
    this.live = false;
    this.gate = 0;
    this.nf = -60;
    this.pre = [];
    this.out = { bytes: 0, n: 0 };
    this.muted = new Set();
    this.adp = new Adpcm();
  }
  get playing() {
    return !!this.music;
  }
  /** what your microphone is open for, or will be in a moment: 'talk', 'music' or nothing */
  get use() {
    return this.next || (this.live ? (this.music ? 'music' : 'talk') : '');
  }
  /** music: true hears everything as is, for singing and real instruments. Says false if you changed your mind before it was ready */
  async start(music = false) {
    const C = this.snd.ctx,
      my = (this.turn = (this.turn || 0) + 1);
    if (!this.snd.ready) throw new Error('nosound');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('nomic');
    this.next = music ? 'music' : 'talk';
    try {
      if ('audioSession' in navigator) navigator.audioSession.type = 'play-and-record';
    } catch {
      /* older phones */
    }
    let st;
    try {
      st = await navigator.mediaDevices.getUserMedia({
        // without headphones the game's own sound has to be taken out again, or everyone hears themselves come back
        audio: {
          echoCancellation: !music || !this.phones,
          noiseSuppression: !music,
          autoGainControl: !music,
          channelCount: 1,
        },
      });
    } catch (e) {
      if (my === this.turn) this.next = '';
      if (!this.live) this.quiet();
      throw e;
    }
    if (my !== this.turn) {
      for (const t of st.getTracks()) t.stop();
      return false;
    }
    this.next = '';
    this.stop(true);
    this.st = st;
    this.music = music;
    try {
      this.src = C.createMediaStreamSource(st);
      this.node = new AudioWorkletNode(C, 'mic', { numberOfOutputs: 1, outputChannelCount: [1] });
      this.own = new Mouth(C);
      this.src.connect(this.node);
      this.src.connect(this.own.a);
      const z = C.createGain();
      z.gain.value = 0;
      this.node.connect(z).connect(C.destination);
      this.node.port.onmessage = e => this.frame(e.data);
      this.live = true;
      this.pre = [];
      this.gate = 0;
      this.byHand = false;
      for (const t of st.getTracks()) {
        t.onended = () => {
          this.stop();
          this.on('ended');
        };
        // Paused in Safari's own bar: the page is in view and its sound runs on. After a phone call neither is true. Only
        // then may the page ask for the microphone back.
        t.onmute = () => {
          const at = C.currentTime;
          setTimeout(() => (this.byHand = t.muted && !document.hidden && C.currentTime > at + 0.4), 800);
        };
        t.onunmute = () => (this.byHand = false);
      }
      await this.encoder();
    } catch (e) {
      this.stop();
      throw e;
    }
    C.resume();
    return my === this.turn;
  }
  /** back to being an ordinary page that makes sound */
  quiet() {
    try {
      if ('audioSession' in navigator) navigator.audioSession.type = 'playback';
    } catch {
      /* fine */
    }
  }
  stop(swap) {
    if (!swap) {
      this.turn = (this.turn || 0) + 1;
      this.next = '';
    }
    // say that this is the end, or friends take the silence for a bad connection
    if (this.live && (this.gate || this.music)) {
      this.seq = (this.seq + 1) & 65535;
      this.ship(this.seq, CODEC.adpcm | 64, 0, this.adp.enc(new Float32Array(960)));
    }
    this.live = false;
    this.level = this.gate = 0;
    if (!swap) {
      this.music = false;
      this.quiet();
    }
    if (!this.st) return;
    for (const t of this.st.getTracks()) {
      t.onended = null;
      t.stop();
    }
    this.src?.disconnect();
    this.node?.port.postMessage(0);
    this.node?.disconnect();
    this.st = this.own = this.src = this.node = null;
    if (this.enc?.state === 'configured') this.enc.close();
    this.enc = null;
  }
  async encoder() {
    if (!this.opus) return;
    const base = { codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate: this.music ? 96000 : 32000 },
      full = {
        ...base,
        bitrateMode: 'variable',
        opus: {
          frameDuration: 20000,
          application: this.music ? 'audio' : 'voip',
          signal: this.music ? 'music' : 'voice',
          complexity: this.snd.phone ? 4 : 8,
        },
      };
    let cfg = base;
    try {
      if ((await AudioEncoder.isConfigSupported(full)).supported) cfg = full;
    } catch {
      /* plain settings it is */
    }
    // the encoder renumbers its output after a pause, so remember what went in, in order
    this.enc = new AudioEncoder({
      output: c => {
        const b = new Uint8Array(c.byteLength);
        c.copyTo(b);
        const m = this.meta.shift();
        if (m) this.ship(m[0], CODEC.opus | m[2], m[1], b);
      },
      error: () => {
        this.enc = null;
      },
    });
    this.meta = [];
    this.enc.configure(cfg);
  }
  ship(seq, codec, lv, body) {
    const b = new Uint8Array(AUDIO_HEAD + body.length);
    b[0] = T.AUDIO;
    b[1] = seq & 255;
    b[2] = (seq >> 8) & 255;
    b[3] = codec | (this.music ? CODEC.MUSIC : 0);
    b[4] = Math.round(lv * 255);
    b.set(body, AUDIO_HEAD);
    this.out.bytes += b.length;
    this.out.n++;
    this.net.raw(b.buffer);
  }
  frame(x) {
    if (!this.live) return;
    let e = 0;
    for (let i = 0; i < 960; i++) e += x[i] * x[i];
    const db = 10 * Math.log10(e / 960 + 1e-9),
      lv = clamp((db + 58) / 46);
    this.level += (lv - this.level) * (lv > this.level ? 0.6 : 0.18);
    this.seq = (this.seq + 1) & 65535;
    this.onframe?.(x, db);
    if (this.music) {
      this.send(x, lv, 0);
      return;
    }
    this.nf = db < this.nf ? this.nf + (db - this.nf) * 0.2 : this.nf + Math.min(0.05, (db - this.nf) * 0.004);
    const open = db > Math.max(-50, this.nf + 9);
    if (open) {
      if (!this.gate) for (const [q, y, l] of this.pre) this.send(y, l, 0, q);
      this.gate = 16;
      this.pre = [];
    }
    if (this.gate) {
      this.gate--;
      this.send(x, lv, this.gate ? 0 : 64);
      if (!this.gate) this.level *= 0.5;
    } else {
      this.pre.push([this.seq, x, lv]);
      if (this.pre.length > 3) this.pre.shift();
    }
  }
  send(x, lv, end, q = this.seq) {
    if (this.room && this.enc?.state === 'configured') {
      if (this.enc.encodeQueueSize > 12) return;
      this.meta.push([q, lv, end]);
      const a = new AudioData({
        format: 'f32-planar',
        sampleRate: 48000,
        numberOfFrames: 960,
        numberOfChannels: 1,
        timestamp: q * 20000,
        data: x,
      });
      this.enc.encode(a);
      a.close();
    } else this.ship(q, CODEC.adpcm | end, lv, this.adp.enc(x));
  }
  // ---- friends
  speaker(id) {
    let s = this.sp.get(id);
    if (s) return s;
    const C = this.snd.ctx;
    s = { id, lv: 0, last: 0, delay: 0 };
    s.node = new AudioWorkletNode(C, 'speaker', { numberOfInputs: 0, outputChannelCount: [1] });
    s.node.port.onmessage = ({ data: d }) => {
      if (d.played === undefined) {
        s.info = d;
        return;
      }
      s.wait = [d.played, this.net.now() - (C.currentTime - d.t) * 1000];
      this.match(s);
    };
    s.dly = C.createDelay(1.5);
    s.dly.delayTime.value = 0;
    s.m = new Mouth(C);
    s.g = C.createGain();
    s.g.gain.value = this.muted.has(id) ? 0 : 1;
    s.pan = this.snd.panner(0, 1.6, 0, 2.1, 0.95);
    s.node.connect(s.dly);
    s.dly.connect(s.m.a);
    s.dly.connect(s.g).connect(s.pan).connect(this.snd.people);
    s.adp = new Adpcm();
    this.sp.set(id, s);
    return s;
  }
  decoder(s) {
    s.meta = [];
    s.dec = new AudioDecoder({
      output: a => {
        const n = a.numberOfFrames,
          f = new Float32Array(n);
        try {
          a.copyTo(f, { planeIndex: 0, format: 'f32-planar' });
        } catch {
          a.copyTo(f, { planeIndex: 0 });
        }
        const [q, end] = s.meta.shift() || [1, false];
        a.close();
        if (s.bad > 0) s.bad -= 0.05; // twenty failures in a row mean rubbish, now and then one only means a tired phone
        s.node.port.postMessage({ pcm: f, end, music: s.music, tag: s.music && q % 25 === 0 ? q : undefined }, [
          f.buffer,
        ]);
      },
      error: () => {
        s.dec = null;
        s.bad = (s.bad || 0) + 1;
      },
    });
    s.dec.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1 });
  }
  feed(id, seq, codec, lv, body) {
    if (!this.snd.ready) return;
    const s = this.speaker(id),
      end = !!(codec & 64),
      k = codec & 63;
    s.lv = lv / 255;
    s.last = performance.now();
    s.music = !!(codec & CODEC.MUSIC);
    if (k === CODEC.opus) {
      if (!this.opus || s.bad > 20) return;
      if (!s.dec || s.dec.state !== 'configured') this.decoder(s);
      s.meta.push([seq, end]);
      s.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: seq * 20000, duration: 20000, data: body }));
    } else if (body.length === 244) {
      const f = s.adp.dec(body),
        put = () =>
          // somebody stopped in the middle of a note: silence right after it would click, the speaker's own fade doesn't
          end && !lv
            ? s.node.port.postMessage({ end, music: s.music })
            : s.node.port.postMessage(
                { pcm: f, end, music: s.music, tag: s.music && seq % 25 === 0 ? seq : undefined },
                [f.buffer],
              );
      // the last piece must not overtake the ones still being unpacked
      if (s.meta?.length && s.dec?.state === 'configured') s.dec.flush().then(put, put);
      else put();
    }
  }
  /** a musician says which moment of the song a piece of sound belongs to; we know when it was heard here; the difference is how late they run */
  stamp(id, seq, tm) {
    const s = this.sp.get(id);
    // anybody can send anything, and one time that isn't a number would stop the picture for the whole camp
    if (!s || !(Math.abs(this.net.now() - tm) < 3000)) return;
    s.stamps ??= new Map();
    s.stamps.set(seq, tm);
    if (s.stamps.size > 40) s.stamps.delete(s.stamps.keys().next().value);
    this.match(s);
  }
  match(s) {
    const tm = s.wait && s.stamps?.get(s.wait[0]);
    if (tm === undefined || !s.wait) return;
    const l = s.wait[1] - tm;
    s.wait = null;
    s.lag = s.lag === undefined || Math.abs(l - s.lag) > 90 ? l : s.lag + (l - s.lag) * 0.3;
  }
  hold(s, ms) {
    if (Math.abs((s.held || 0) - ms) < 3) return;
    s.held = ms;
    s.dly.delayTime.setTargetAtTime(ms / 1000, this.snd.ctx.currentTime, 0.25);
  }
  at(id, p) {
    const s = this.sp.get(id);
    if (s) this.snd.move(s.pan, p[0], p[1], p[2]);
  }
  mute(id, on) {
    on ? this.muted.add(id) : this.muted.delete(id);
    const s = this.sp.get(id);
    if (s) s.g.gain.setTargetAtTime(on ? 0 : 1, this.snd.ctx.currentTime, 0.03);
  }
  drop(id) {
    const s = this.sp.get(id);
    if (!s) return;
    this.sp.delete(id);
    if (s.dec?.state === 'configured') s.dec.close();
    s.node.port.postMessage({ stop: 1 });
    s.node.disconnect();
    s.dly.disconnect();
    s.g.disconnect();
    s.pan.disconnect();
    // while this line is open the voice stays in memory for good, but closing it at once would lose the word to stop
    setTimeout(() => s.node.port.close(), 300);
  }
  tick(dt) {
    this.own?.tick(dt);
    const t = performance.now();
    for (const s of this.sp.values())
      if (t - s.last < 900) s.m.tick(dt);
      else if (s.m.talk) {
        s.m.talk = s.m.jaw = 0;
        s.m.vis.fill(0);
      }
  }
}
