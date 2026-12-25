// Your camera moves your character's face and head. The picture stays on your device: what friends receive is the row of numbers below, about 7 kbit/s.
import { T } from './wire.js';
import { clamp, smooth, qt } from './math.js';

/** the face shapes the tracker can see, in the order they are sent */
export const SHAPES =
  'BrowDownLeft BrowDownRight BrowInnerUp BrowOuterUpLeft BrowOuterUpRight CheekPuff CheekSquintLeft CheekSquintRight EyeBlinkLeft EyeBlinkRight EyeLookDownLeft EyeLookDownRight EyeLookInLeft EyeLookInRight EyeLookOutLeft EyeLookOutRight EyeLookUpLeft EyeLookUpRight EyeSquintLeft EyeSquintRight EyeWideLeft EyeWideRight JawForward JawLeft JawOpen JawRight MouthClose MouthDimpleLeft MouthDimpleRight MouthFrownLeft MouthFrownRight MouthFunnel MouthLeft MouthLowerDownLeft MouthLowerDownRight MouthPressLeft MouthPressRight MouthPucker MouthRight MouthRollLower MouthRollUpper MouthShrugLower MouthShrugUpper MouthSmileLeft MouthSmileRight MouthStretchLeft MouthStretchRight MouthUpperUpLeft MouthUpperUpRight NoseSneerLeft NoseSneerRight'.split(
    ' ',
  );
const AT = Object.fromEntries(SHAPES.map((n, i) => [n, i])),
  BL = AT.EyeBlinkLeft,
  BR = AT.EyeBlinkRight,
  LEN = 8 + SHAPES.length,
  STALE = 1200;
const GAIN = SHAPES.map(n =>
  /^EyeLook/.test(n) ? 0.7 : /^(Mouth(Smile|Frown|Funnel|Pucker)|Brow|JawOpen)/.test(n) ? 1.15 : 1,
);

/** what one camera says about one face: first a second of "this is my resting face", then differences from it */
export class Reader {
  constructor() {
    this.n = 0;
    this.q0 = null;
    this.p0 = [0, 0, 0];
    this.lid = 0.1;
    this.at = 0;
  }
  read(s, m, now) {
    const q = fromM(m),
      p = [m[12], m[13], m[14]],
      dt = Math.min(0.3, (now - this.at) / 1000 || 0.05);
    this.at = now;
    if (!this.q0) {
      this.q0 = q;
      this.p0 = p;
      this.lid = Math.min(0.4, (s[BL] + s[BR]) / 2);
    }
    // settle on the resting pose quickly at first, then let it drift so that moving your phone doesn't leave your head crooked
    this.n += dt;
    const rel = qt.mul(qt.conj(this.q0), q),
      far = Math.hypot(rel[0], rel[1], rel[2]),
      k = 1 - Math.exp(-dt / (this.n < 1.2 ? 0.35 : far < 0.3 ? 25 : 60));
    this.q0 = qt.nlerp(this.q0, q, k);
    for (let i = 0; i < 3; i++) this.p0[i] += (p[i] - this.p0[i]) * (this.n < 1.2 ? k : 1 - Math.exp(-dt / 12));
    if (this.n < 1.2) this.lid = Math.min(this.lid, (s[BL] + s[BR]) / 2, 0.4);
    const f = new Float32Array(SHAPES.length);
    for (let i = 0; i < f.length; i++) {
      const v = s[i] * GAIN[i];
      f[i] = v < 0.03 ? 0 : Math.min(1, v);
    }
    // eyelids: from this person's open eye to shut, and both together unless it's clearly a wink
    const lid = i => smooth(this.lid + 0.16, this.lid + 0.44, s[i]);
    let a = lid(BL),
      b = lid(BR);
    if (Math.abs(a - b) < 0.45) a = b = Math.max(a, b);
    f[BL] = a;
    f[BR] = b;
    return {
      f,
      q: rel[3] < 0 ? rel.map(v => -v) : rel,
      p: qt
        .rot(
          qt.conj(this.q0),
          p.map((v, i) => (v - this.p0[i]) / 100),
        )
        .map(v => clamp(v, -0.25, 0.25)),
    };
  }
}
/** rotation out of the tracker's column-major matrix */
function fromM(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1,
    sy = Math.hypot(m[4], m[5], m[6]) || 1,
    sz = Math.hypot(m[8], m[9], m[10]) || 1,
    a = m[0] / sx,
    b = m[4] / sy,
    c = m[8] / sz,
    d = m[1] / sx,
    e = m[5] / sy,
    f = m[9] / sz,
    g = m[2] / sx,
    h = m[6] / sy,
    i = m[10] / sz,
    t = a + e + i;
  let q;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4];
  } else if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s];
  } else if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s];
  } else {
    const s = Math.sqrt(1 + i - a - e) * 2;
    q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
  }
  return qt.norm(q);
}
const i8 = v => Math.max(-127, Math.min(127, Math.round(v))) & 255,
  s8 = v => (v << 24) >> 24;
/** [4][flags] head turn xyz, head shift xyz (both signed bytes), then one byte per shape */
export function pack({ f, q, p }) {
  const b = new Uint8Array(LEN);
  b[0] = T.FACE;
  for (let i = 0; i < 3; i++) {
    b[2 + i] = i8(q[i] * 127);
    b[5 + i] = i8(p[i] * 508);
  }
  for (let i = 0; i < SHAPES.length; i++) b[8 + i] = Math.round(clamp(f[i]) * 255);
  return b;
}
export function unpack(b) {
  if (b.length < LEN - 1) return null;
  const q = [s8(b[1]) / 127, s8(b[2]) / 127, s8(b[3]) / 127],
    n = q[0] ** 2 + q[1] ** 2 + q[2] ** 2;
  if (n > 1) for (let i = 0; i < 3; i++) q[i] /= Math.sqrt(n);
  q[3] = Math.sqrt(Math.max(0, 1 - n));
  const f = new Float32Array(SHAPES.length);
  for (let i = 0; i < f.length; i++) f[i] = b[7 + i] / 255;
  return { f, q, p: [s8(b[4]) / 508, s8(b[5]) / 508, s8(b[6]) / 508] };
}

/** give a character this face, until told otherwise */
export function wear(person, r) {
  const o = (person.face ??= {});
  for (let i = 0; i < SHAPES.length; i++) o[SHAPES[i]] = r.f[i];
  person.cam = { q: r.q, p: r.p, at: performance.now() };
}
/** no word from the camera for a moment: the character's own face takes over again */
export function fade(person, now = performance.now()) {
  if (person?.face && now - person.cam.at > STALE) person.face = person.cam = null;
}

export class Face {
  constructor(G) {
    this.G = G;
    this.on = false;
    this.busy = false;
    this.sent = this.took = this.seen = 0;
    this.ms = 0;
  }
  get state() {
    return !this.on ? 'off' : !this.ready ? 'loading' : this.seen ? 'on' : 'looking';
  }
  async toggle() {
    if (this.on) {
      this.stop();
      this.G.ui.say("Your camera's off.");
    } else await this.start();
  }
  async start() {
    const { ui } = this.G;
    this.on = true;
    this.reader = new Reader();
    this.seen = 0;
    this.told = false;
    const run = (this.run = {});
    this.show();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
      });
      if (run !== this.run) return s.getTracks().forEach(t => t.stop());
      this.stream = s;
      s.getVideoTracks()[0].onended = () => {
        if (run === this.run) {
          this.stop();
          ui.say('Your camera was disconnected.');
        }
      };
      const v = (this.v = document.createElement('video'));
      v.muted = v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.className = 'eye';
      v.srcObject = s;
      document.body.append(v);
      v.play().catch(() => {});
      if (!this.w) ui.say('Setting up your camera. The first time takes a moment.', 20000);
      await this.work();
      if (run !== this.run) return;
      this.since = performance.now();
      ui.say('Look at your camera with a relaxed face.', 6000);
      this.show();
    } catch (e) {
      if (run !== this.run) return;
      this.stop();
      console.info('camera', e?.name, e?.message);
      ui.say(
        e?.name === 'NotAllowedError'
          ? "Your camera is blocked. Allow it in your browser's site settings."
          : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError'
            ? 'No camera found.'
            : e?.name === 'NotReadableError'
              ? 'Another app is using your camera. Close it and try again.'
              : "This browser can't follow your face. Everything else still works.",
        6000,
      );
    }
  }
  /** the face reader loads once and is kept for the next time */
  work() {
    return (this.w ??= new Promise((ok, no) => {
      const w = new Worker(new URL('./facework.js', import.meta.url), { type: 'module' }),
        drop = why => {
          w.terminate();
          this.w = this.port = null;
          this.ready = false;
          no(new Error(why));
          if (this.on) this.lost?.();
        },
        late = setTimeout(() => drop('too slow'), 90000);
      w.onmessage = ({ data: d }) => {
        if (d.t === 'ready') {
          clearTimeout(late);
          this.port = w;
          this.ready = true;
          this.busy = false;
          ok();
        } else if (d.t === 'bad') {
          clearTimeout(late);
          if (this.ready) {
            this.busy = false;
            if (++this.bad > 20) {
              this.stop();
              this.G.ui.say("Your camera stopped working here. Your character's own face is back.");
            }
          } else drop(d.why);
        } else {
          this.busy = false;
          this.bad = 0;
          this.ms = this.ms ? this.ms * 0.9 + d.ms * 0.1 : d.ms;
          this.got(d);
        }
      };
      w.onerror = e => {
        clearTimeout(late);
        drop(e.message || 'worker');
      };
      w.postMessage({ shapes: SHAPES });
      this.bad = 0;
    }));
  }
  stop() {
    this.run = null;
    this.on = false;
    this.seen = 0;
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    if (this.v) {
      this.v.srcObject = null;
      this.v.remove();
      this.v = null;
    }
    const p = this.G.me.p;
    if (p) p.face = p.cam = null;
    this.G.cam.mirror = 0;
    this.show();
  }
  show() {
    const b = document.querySelector('#b-cam');
    if (!b) return;
    b.setAttribute('aria-pressed', this.on);
    b.setAttribute('aria-label', this.on ? 'Turn your camera off' : "Let your camera move your character's face");
    b.classList.toggle('wait', this.on && !this.seen);
  }
  /** a picture for the reader whenever it's free, twenty times a second at most */
  tick(now = performance.now()) {
    const { G, v } = this;
    if (
      this.on &&
      this.ready &&
      v &&
      v.readyState >= 2 &&
      v.videoWidth &&
      !this.busy &&
      now - this.took > 48 &&
      v.currentTime !== this.vt
    ) {
      this.busy = true;
      this.took = now;
      this.vt = v.currentTime;
      const run = this.run,
        k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
      createImageBitmap(
        v,
        ...(k < 1
          ? [
              {
                resizeWidth: Math.round(v.videoWidth * k),
                resizeHeight: Math.round(v.videoHeight * k),
                resizeQuality: 'low',
              },
            ]
          : []),
      ).then(
        img => {
          if (run === this.run && this.port) this.port.postMessage({ img }, [img]);
          else {
            img.close();
            this.busy = false;
          }
        },
        () => {
          this.busy = false;
        },
      );
    }
    if (this.on && this.ready && !this.seen && !this.told && now - this.since > 7000) {
      this.told = true;
      G.ui.say("Can't see your face yet. Hold the camera level and find some light.", 6000);
    }
    fade(G.me.p, now);
    for (const r of G.R.values()) fade(r.p, now);
  }
  got(d) {
    if (!this.on || d.t !== 'face') return;
    const { G } = this,
      now = performance.now(),
      r = this.reader.read(d.s, d.m, now);
    if (!G.me.p) return;
    if (!this.seen) {
      G.cam.mirror = 6.5;
      G.ui.say("That's you. Your face and head move your character. The video itself never leaves this device.", 7000);
    }
    this.seen = now;
    wear(G.me.p, r);
    this.show();
    if (now - this.sent > 62 && G.R.size && !G.me.out) {
      this.sent = now;
      G.net.raw(pack(r));
    }
  }
  /** somebody else's face came in */
  in(person, b) {
    const r = unpack(b);
    if (r) wear(person, r);
  }
}
