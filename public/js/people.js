// People: skinned characters with motion-capture clips, layered gestures, foot planting, two-handed props and a face.
import { gl, loadTex, buffer, vao, ATTR } from './gl.js';
import { get as file } from './get.js';
import { v3, qt, clamp, lerp, damp, dampAngle, smooth, wrapPi, TAU } from './math.js';
import { ground, floorAt, SEATS } from './world.js';
import { VIS } from './visemes.js';

export const CAST = ['m04', 'f01', 'm10', 'f12', 'm05', 'f08', 'm12', 'f04', 'm18', 'f11', 'm20', 'f14'];
const NB = 54,
  D2R = Math.PI / 180;
export const B = {
  pelvis: 0,
  spine: 1,
  spine1: 2,
  spine2: 3,
  neck: 4,
  head: 5,
  L: { clav: 8, up: 9, fore: 10, hand: 11, th: 12, f: [15, 18, 21, 24], thigh: 27, calf: 28, foot: 29, toe: 30 },
  R: { clav: 31, up: 32, fore: 33, hand: 34, th: 35, f: [38, 41, 44, 47], thigh: 50, calf: 51, foot: 52, toe: 53 },
};
const UPPER = new Float32Array(NB).fill(1);
for (const b of [0, 27, 28, 29, 30, 50, 51, 52, 53]) UPPER[b] = 0;
UPPER[1] = 0.35;
UPPER[2] = 0.8;
export { VIS };
/** the face shapes a character moves by itself */
const OWN = new Set(
  'EyeBlinkLeft EyeBlinkRight EyeLookInLeft EyeLookOutLeft EyeLookInRight EyeLookOutRight EyeLookUpLeft EyeLookUpRight EyeLookDownLeft EyeLookDownRight MouthSmileLeft MouthSmileRight CheekSquintLeft CheekSquintRight EyeSquintLeft EyeSquintRight BrowInnerUp BrowOuterUpLeft BrowOuterUpRight JawOpen'.split(
    ' ',
  ),
);

const get = async u => (await file(u)).arrayBuffer();
const head = ab => {
  const dv = new DataView(ab),
    n = dv.getUint32(4, true);
  return [JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, n))), 8 + n];
};

// ---------------------------------------------------------------- motion
export class Clips {
  static cache = {};
  static load(sex) {
    return (Clips.cache[sex] ??= get(`assets/people/clips_${sex}.bin`)
      .then(ab => new Clips(ab))
      .catch(e => {
        delete Clips.cache[sex];
        throw e;
      }));
  }
  constructor(ab) {
    const [H, o] = head(ab);
    this.hip = H.hip;
    this.c = {};
    for (const c of H.clips) {
      const k = c.dyn.length,
        a = o + c.o;
      const base = new Int16Array(ab.slice(a, a + 4 * NB * 2)),
        dyn = new Int16Array(ab.slice(a + 4 * NB * 2, a + 4 * NB * 2 + c.k * k * 6)),
        hip = new Int16Array(ab.slice(a + 4 * NB * 2 + c.k * k * 6, a + 4 * NB * 2 + c.k * k * 6 + c.k * 10));
      this.c[c.n] = { ...c, base, dq: dyn, hipd: hip, dur: c.loop ? c.k / c.fps : (c.k - 1) / c.fps };
    }
  }
  /** out.q local rotations, out.h pelvis (root relative), out.r root travel */
  sample(name, t, out) {
    const c = this.c[name],
      n = c.k;
    let f = t * c.fps;
    if (c.loop) {
      f %= n;
      if (f < 0) f += n;
    } else f = clamp(f, 0, n - 1);
    const i = Math.min(n - 1, Math.floor(f)),
      j = c.loop ? (i + 1) % n : Math.min(n - 1, i + 1),
      w = f - i,
      q = out.q,
      s = 1 / 32767;
    for (let k = 0; k < NB * 4; k++) q[k] = c.base[k] * s;
    const m = c.dyn.length,
      d = c.dq;
    for (let k = 0; k < m; k++) {
      const a = (i * m + k) * 3,
        b = (j * m + k) * 3,
        ax = d[a] * s,
        ay = d[a + 1] * s,
        az = d[a + 2] * s,
        aw = Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay - az * az));
      let bx = d[b] * s,
        by = d[b + 1] * s,
        bz = d[b + 2] * s,
        bw = Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz));
      if (ax * bx + ay * by + az * bz + aw * bw < 0) {
        bx = -bx;
        by = -by;
        bz = -bz;
        bw = -bw;
      }
      const x = ax + (bx - ax) * w,
        y = ay + (by - ay) * w,
        z = az + (bz - az) * w,
        u = aw + (bw - aw) * w,
        l = 1 / Math.sqrt(x * x + y * y + z * z + u * u),
        o = c.dyn[k] * 4;
      q[o] = x * l;
      q[o + 1] = y * l;
      q[o + 2] = z * l;
      q[o + 3] = u * l;
    }
    const h = c.hipd,
      A = i * 5,
      G = j * 5,
      e = 1 / 8000;
    for (let k = 0; k < 3; k++) out.h[k] = (h[A + k] + (h[G + k] - h[A + k]) * w) * e;
    out.r[0] = (h[A + 3] + (h[G + 3] - h[A + 3]) * w) * e;
    out.r[1] = (h[A + 4] + (h[G + 4] - h[A + 4]) * w) * e;
    return out;
  }
}
const pose = () => ({ q: new Float32Array(NB * 4), h: new Float32Array(3), r: new Float32Array(2) });
const mixQ = (a, b, w, o) => {
  let bx = b[o],
    by = b[o + 1],
    bz = b[o + 2],
    bw = b[o + 3];
  const ax = a[o],
    ay = a[o + 1],
    az = a[o + 2],
    aw = a[o + 3];
  if (ax * bx + ay * by + az * bz + aw * bw < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  const x = ax + (bx - ax) * w,
    y = ay + (by - ay) * w,
    z = az + (bz - az) * w,
    u = aw + (bw - aw) * w,
    l = 1 / (Math.sqrt(x * x + y * y + z * z + u * u) || 1);
  a[o] = x * l;
  a[o + 1] = y * l;
  a[o + 2] = z * l;
  a[o + 3] = u * l;
};
const blend = (a, b, w, mask) => {
  if (w <= 0) return a;
  for (let k = 0; k < NB; k++) {
    const m = mask ? w * mask[k] : w;
    if (m > 0) mixQ(a.q, b.q, m, k * 4);
  }
  if (!mask) for (let k = 0; k < 3; k++) a.h[k] += (b.h[k] - a.h[k]) * w;
  return a;
};
const copy = (d, s) => {
  d.q.set(s.q);
  d.h.set(s.h);
  d.r.set(s.r);
  return d;
};

// ---------------------------------------------------------------- a body, shared by everyone wearing it
export class Body {
  static cache = {};
  static load(id, tier) {
    return (Body.cache[id] ??= (async () => {
      const base = `assets/people/${id}`,
        s = id[0],
        [ab, clips] = await Promise.all([get(base + '.bin'), Clips.load(s)]);
      const b = new Body(id, ab, clips);
      const T = (n, srgb, e, wrap) =>
        loadTex(`${base}_${n}_${tier}.${e}`, { srgb, aniso: tier === 'hi' ? 8 : 2, wrap: wrap ?? gl.REPEAT });
      const [hc, hn, bc, bn, ho] = await Promise.all([
        T('head_c', true, 'webp'),
        T('head_n', false, 'jpg'),
        T('body_c', true, 'webp'),
        T('body_n', false, 'jpg'),
        b.subs.opacity ? T('hair_c', true, 'webp') : null,
      ]);
      Object.assign(b, { hc, hn, bc, bn, ho });
      return b;
    })().catch(e => {
      delete Body.cache[id]; // a download that failed once shouldn't fail for good
      throw e;
    }));
  }
  constructor(id, ab, clips) {
    const [H, o] = head(ab);
    this.id = id;
    this.H = H;
    this.clips = clips;
    this.sex = id[0];
    const vb = new Uint8Array(ab.slice(o, o + H.nv * 28)),
      io = o + H.nv * 28,
      ib = new Uint16Array(ab.slice(io, io + H.ni * 2));
    let mo = io + Math.ceil((H.ni * 2) / 4) * 4;
    this.vb = buffer(vb);
    this.ib = buffer(ib, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    this.subs = {};
    for (const s of H.subs) this.subs[s.m] = s;
    this.par = Int8Array.from(H.bones.map(b => b.p));
    this.t = new Float32Array(H.bones.flatMap(b => b.t));
    this.rq = new Float32Array(H.bones.flatMap(b => b.q));
    this.ibm = new Float32Array(H.bones.flatMap(b => b.ib));
    this.q0 = [...H.lo, H.ext];
    this.q1 = [...H.uvlo, ...H.uvext];
    this.mor = {};
    let lo = 1e9,
      hi = 0;
    const dv = new DataView(ab),
      uv = new Uint16Array(vb.buffer),
      at = (i, c) => (((H.uvlo[c] + (uv[i * 14 + 8 + c] / 65535) * H.uvext[c]) % 1) + 1) % 1,
      // teeth, tongue and throat share a corner of the face's picture. The shader looks for them there too
      inside = i => at(i, 0) < 0.205 && at(i, 1) > 0.62;
    for (const m of H.morphs) {
      let open = 0; // how far this one lowers the bottom teeth
      const ix = new Uint16Array(m.c),
        p = new Float32Array(m.c * 3),
        n = new Float32Array(m.c * 3),
        k = m.s / 32767;
      for (let i = 0; i < m.c; i++) {
        const a = mo + i * 12;
        ix[i] = dv.getUint16(a, true);
        lo = Math.min(lo, ix[i]);
        hi = Math.max(hi, ix[i]);
        for (let c = 0; c < 3; c++) {
          p[i * 3 + c] = dv.getInt16(a + 2 + c * 2, true) * k;
          n[i * 3 + c] = dv.getInt8(a + 8 + c) / 63;
        }
        if (inside(ix[i])) open = Math.max(open, -p[i * 3 + 1]);
      }
      mo += m.c * 12;
      this.mor[m.n] = { ix, p, n, open };
    }
    this.mlo = lo;
    this.mhi = hi + 1;
    // rest pose in world space, and the axes everything procedural is built from
    const wq = [],
      wp = [];
    for (let b = 0; b < NB; b++) {
      const q = [...this.rq.slice(b * 4, b * 4 + 4)],
        t = [...this.t.slice(b * 3, b * 3 + 3)],
        p = this.par[b];
      wq.push(p < 0 ? q : qt.mul(wq[p], q));
      wp.push(p < 0 ? t : v3.add(wp[p], qt.rot(wq[p], t)));
    }
    this.wq0 = wq;
    this.wp0 = wp;
    this.headF = qt.rot(qt.conj(wq[B.head]), [0, 0, 1]);
    this.headU = qt.rot(qt.conj(wq[B.head]), [0, 1, 0]);
    this.chestF = qt.rot(qt.conj(wq[B.spine2]), [0, 0, 1]);
    this.hand = {};
    this.flex = {};
    for (const s of ['L', 'R']) {
      const h = B[s],
        W = wp[h.hand],
        I = wp[h.f[0]],
        P = wp[h.f[3]],
        M = wp[h.f[1]],
        d = v3.norm(v3.sub(M, W));
      let n = v3.norm(v3.cross(v3.sub(I, W), v3.sub(P, W)));
      if (s === 'L') n = v3.mul(n, -1);
      n = v3.norm(v3.mad(n, d, -v3.dot(n, d)));
      const x = v3.cross(d, n),
        c = qt.conj(wq[h.hand]);
      this.hand[s] = {
        q: qt.conj(qt.basis(qt.rot(c, d), qt.rot(c, n), qt.rot(c, x))),
        d: qt.rot(c, d),
        n: qt.rot(c, n),
        x: qt.rot(c, x),
        len: v3.dist(M, W),
      };
      for (const f of [...h.f, h.th])
        for (let k = 0; k < 3; k++) {
          const b = f + k,
            e = k < 2 ? wp[b + 1] : v3.add(wp[b], v3.sub(wp[b], wp[b - 1])),
            fd = v3.norm(v3.sub(e, wp[b])),
            a =
              f === h.th
                ? v3.norm(v3.cross(fd, v3.norm(v3.add(n, v3.mul(v3.norm(v3.sub(P, I)), 0.9)))))
                : v3.norm(v3.cross(fd, n));
          this.flex[b] = qt.rot(qt.conj(wq[b]), a);
        }
    }
    // walking clips start on different feet: find each one's phase
    this.phase = {};
    const P = pose();
    for (const n of ['stroll', 'walk', 'jog', 'run']) {
      const c = clips.c[n];
      let best = -9;
      for (let i = 0; i < 40; i++) {
        clips.sample(n, (i / 40) * c.dur, P);
        const z = this.footZ(P);
        if (z > best) {
          best = z;
          this.phase[n] = i / 40;
        }
      }
    }
    clips.sample('sit', 0, P);
    this.sitH = P.h[1];
    const c = clips.c;
    const e = clips.sample('sitdown', c.sitdown.dur, P).r;
    this.sitEnd = [e[0], e[1]];
    const u = clips.sample('standup', c.standup.dur, P).r;
    this.upEnd = [u[0], u[1]];
  }
  footZ(P) {
    let z = [];
    for (const s of ['L', 'R']) {
      let q = [...P.q.slice(0, 4)],
        p = [...P.h];
      for (const b of [B.spine, B[s].thigh, B[s].calf, B[s].foot]) {
        p = v3.add(p, qt.rot(q, [...this.t.slice(b * 3, b * 3 + 3)]));
        q = qt.mul(q, [...P.q.slice(b * 4, b * 4 + 4)]);
      }
      z.push(p[2]);
    }
    return z[0] - z[1];
  }
}

// ---------------------------------------------------------------- a person
const X = pose(),
  Y = pose(),
  EMOTE_FULL = new Set(['dance1', 'dance2', 'dance3']);
export const GUITARS = { guitar: 1, banjo: 1 };
let uid = 0;
export class Person {
  constructor(body) {
    this.b = body;
    this.id = ++uid;
    this.pos = [0, 0, 0];
    this.yaw = 0;
    this.speed = 0;
    this.mode = 'stand';
    this.seat = -1;
    this.hold = null;
    this.lookAt = null;
    this.talk = 0;
    this.vis = new Float32Array(14);
    this.jaw = 0;
    this.smile = 0.18;
    this.face = null;
    this.cam = null;
    this.cw = 0;
    this.cq = [0, 0, 0, 1];
    this.cp = [0, 0, 0];
    this.hidden = false;
    this.strum = 0;
    this.strumDir = 1;
    this.fret = 0.3;
    this.hit = [0, 0];
    this.toast = 0;
    this.chop = -1;
    this.aim = 0;
    this.pitch = 0;
    this.P = pose();
    this.S = pose();
    this.F = pose();
    this.wq = new Float32Array(NB * 4);
    this.wp = new Float32Array(NB * 3);
    this.lq = new Float32Array(NB * 4);
    this.ph = Math.random();
    this.t = Math.random() * 30;
    this.bt = Math.random() * 20;
    this.base = 'idle';
    this.fade = 0;
    this.fadeT = 0.3;
    this.gt = 0;
    this.gw = 0;
    this.gest = null;
    this.tw = 0;
    this.talkClip = 'talk1';
    this.off = [0, 0, 0];
    this.vp = [0, 0, 0];
    this.lx = [0, 0, 1];
    this.lw = 0;
    this.blink = 0;
    this.nb = 1 + Math.random() * 3;
    this.gp = 0;
    this.pd = 0;
    this.fy = [0, 0];
    this.fn = 'idle';
    this.first = true;
    this.act = {};
    this.items = [];
    this.sv = 0;
    this.U = new Float32Array(163 * 4);
    this.U.set([1, 1, 1, 0], 648);
    this.ubo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, this.U.byteLength, gl.DYNAMIC_DRAW);
    const n = body.mhi - body.mlo;
    this.mD = new ArrayBuffer(body.H.nv * 12);
    this.mP = new Int16Array(this.mD);
    this.mN = new Int8Array(this.mD);
    this.mb = buffer(this.mP, gl.DYNAMIC_DRAW);
    this.mAcc = new Float32Array(n * 6);
    this.mw = {};
    this.mClean = true;
    const V = body.vb,
      F = (loc, size, type, norm, off, int) => ({ loc, buf: V, size, type, norm, stride: 28, off, int });
    this.va = vao(
      [
        F(0, 3, gl.UNSIGNED_SHORT, true, 0),
        F(1, 4, gl.BYTE, true, 8),
        F(2, 4, gl.BYTE, true, 12),
        F(3, 2, gl.UNSIGNED_SHORT, true, 16),
        F(ATTR.aJ, 4, gl.UNSIGNED_BYTE, false, 20, true),
        F(ATTR.aW, 4, gl.UNSIGNED_BYTE, true, 24),
        { loc: ATTR.aMor, buf: this.mb, size: 3, type: gl.SHORT, norm: true, stride: 12, off: 0 },
        { loc: ATTR.aMorN, buf: this.mb, size: 3, type: gl.BYTE, norm: true, stride: 12, off: 8 },
      ],
      body.ib,
    );
  }
  free() {
    gl.deleteBuffer(this.ubo);
    gl.deleteBuffer(this.mb);
    gl.deleteVertexArray(this.va);
  }
  bone(b) {
    return [this.wp[b * 3], this.wp[b * 3 + 1], this.wp[b * 3 + 2]];
  }
  bq(b) {
    return [this.wq[b * 4], this.wq[b * 4 + 1], this.wq[b * 4 + 2], this.wq[b * 4 + 3]];
  }
  get mouth() {
    return v3.add(
      this.bone(B.head),
      qt.rot(this.bq(B.head), v3.add(v3.mul(this.b.headF, 0.11), v3.mul(this.b.headU, 0.03))),
    );
  }
  get eye() {
    return v3.add(
      this.bone(B.head),
      qt.rot(this.bq(B.head), v3.add(v3.mul(this.b.headF, 0.1), v3.mul(this.b.headU, 0.085))),
    );
  }
  start(n, fade = 0.3) {
    if (this.base === n) return;
    copy(this.S, this.P);
    this.base = n;
    this.bt = this.b.clips.c[n]?.loop ? this.bt : 0;
    this.fade = 1;
    this.fadeT = fade;
  }
  gesture(n) {
    const c = this.b.clips.c[n];
    if (!c) return;
    if (this.gest) {
      this.gw *= 0.5;
    }
    this.gest = n;
    this.gt = 0;
    this.gFull = EMOTE_FULL.has(n);
  }
  sit(i) {
    if (this.mode === 'sit' && this.seat === i) return;
    const s = SEATS[i],
      a = this.vp.slice();
    this.mode = 'sit';
    this.seat = i;
    this.pos = [s.x, floorAt(s.x, s.z), s.z];
    if (s.kind === 'dock') this.pos[1] = s.y;
    this.yaw = this.first ? s.yaw : this.yaw;
    this.syaw = s.yaw;
    this.gest = null;
    if (this.first) {
      this.start('sit', 0.01);
      this.fade = 0;
    } else {
      this.start(s.kind === 'dock' ? 'sit' : 'sitdown', s.kind === 'dock' ? 0.9 : 0.25);
      this.keep = a;
    }
  }
  stand() {
    if (this.mode !== 'sit') {
      this.mode = 'stand';
      return;
    }
    const s = SEATS[this.seat],
      a = this.vp.slice(),
      u = this.b.upEnd,
      S = Math.sin(s.yaw),
      C = Math.cos(s.yaw);
    this.mode = 'stand';
    this.up = s.kind !== 'dock';
    if (this.up) this.pos = [s.x + u[0] * C + u[1] * S, 0, s.z - u[0] * S + u[1] * C];
    else this.pos = [s.x, 0, s.z + 0.5];
    this.pos[1] = floorAt(this.pos[0], this.pos[2]);
    this.start(this.up ? 'standup' : 'idle', this.up ? 0.2 : 0.6);
    this.keep = a;
    this.seat = -1;
  }
  /** true while getting up or down: walking waits */
  get busy() {
    return (this.base === 'standup' && this.bt < this.b.clips.c.standup.dur * 0.72) || this.downT > 0;
  }

  update(dt, near = true) {
    const b = this.b,
      C = b.clips,
      P = this.P,
      rate = { sitdown: b.sex === 'f' ? 2.1 : 1.45, standup: b.sex === 'f' ? 2.0 : 1.6 };
    this.t += dt;
    // ---- choose what the legs are doing
    const sp = (this.sv = damp(this.sv, this.speed, 9, dt)),
      moving = sp > 0.12;
    let want = this.base,
      root = [0, 0];
    if (this.mode === 'sit') {
      if (this.base === 'sitdown') {
        if (this.bt >= C.c.sitdown.dur) want = 'sit';
      } else if (!['sit', 'sit2', 'sitlook', 'sitshrug', 'sitthink', 'sitface'].includes(this.base)) want = 'sit';
      else if (!C.c[this.base].loop && this.bt >= C.c[this.base].dur - 0.05) want = 'sit';
      else if (
        this.base === 'sit' &&
        !this.hold &&
        this.talk < 0.05 &&
        this.t > (this.nx ??= this.t + 8 + Math.random() * 12)
      ) {
        want = ['sit2', 'sitlook', 'sitface', 'sitthink', 'sit2'][(Math.random() * 5) | 0];
        this.nx = this.t + 14 + Math.random() * 16;
      }
    } else if (this.base === 'standup') {
      if (this.bt >= C.c.standup.dur * 0.86 || (moving && !this.busy)) {
        want = moving ? 'move' : 'idle';
      }
    } else if (this.mode === 'crouch') {
      if (this.base === 'crouchin') {
        if (this.bt >= C.c.crouchin.dur) want = 'crouch';
      } else if (this.base !== 'crouch' && this.base !== 'crouchuse') want = 'crouchin';
    } else if (moving) want = 'move';
    else if (this.base === 'move' || this.base.startsWith('crouch') || this.base.startsWith('sit')) want = 'idle';
    else if (!C.c[this.base]?.loop && this.base !== 'move' && this.bt >= C.c[this.base].dur) want = 'idle';
    if (want !== this.base)
      this.start(want, want === 'move' || this.base === 'move' ? 0.22 : want === 'crouchin' ? 0.3 : 0.45);
    if (this.gest && this.gFull && (moving || this.mode === 'sit')) this.gest = null;
    this.bt += dt * (rate[this.base] || (this.base === 'crouchin' ? 1.8 : 1));
    if (this.base === 'move') {
      const L = [
        ['stroll', C.c.stroll.speed],
        ['walk', C.c.walk.speed],
        ['jog', C.c.jog.speed],
        ['run', C.c.run.speed],
      ];
      let i = 0;
      while (i < 2 && sp > L[i + 1][1]) i++;
      const w = clamp((sp - L[i][1]) / (L[i + 1][1] - L[i][1])),
        a = C.c[L[i][0]],
        d = C.c[L[i + 1][0]],
        stride = lerp(a.dur * a.speed, d.dur * d.speed, w);
      this.ph = (this.ph + (dt * sp) / stride) % 1;
      C.sample(L[i][0], ((this.ph + b.phase[L[i][0]]) % 1) * a.dur, P);
      C.sample(L[i + 1][0], ((this.ph + b.phase[L[i + 1][0]]) % 1) * d.dur, X);
      blend(P, X, w);
      const k = clamp(sp / L[0][1]);
      if (k < 1) {
        C.sample('idle', this.bt, X);
        blend(P, X, 1 - k);
      }
      const nh = Math.floor(this.ph * 2);
      if (nh !== this.lastStep) {
        this.lastStep = nh;
        if (sp > 0.5) this.onstep?.(this, sp);
      }
    } else {
      C.sample(this.base, this.bt, P);
      if (this.base === 'sitdown') root = [P.r[0] - b.sitEnd[0], P.r[1] - b.sitEnd[1]];
      if (this.base === 'standup') root = [P.r[0] - b.upEnd[0], P.r[1] - b.upEnd[1]];
    }
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt / this.fadeT);
      const k = this.fade * this.fade * (3 - 2 * this.fade);
      blend(P, this.S, k);
    }
    // ---- gestures over the top
    if (this.gest) {
      const c = C.c[this.gest],
        full = this.gFull && this.mode === 'stand' && !moving;
      this.gt += dt;
      const end = c.loop && this.gFull ? 1e9 : c.dur, // a dance goes on until you walk off
        tgt = this.gt > end - 0.35 ? 0 : 1;
      this.gw = damp(this.gw, tgt, 8, dt);
      if (this.gt >= end && this.gw < 0.03) this.gest = null;
      else {
        C.sample(this.gest, this.gt, X);
        blend(P, X, this.gw * (this.hold ? 0.8 : 1), full ? null : UPPER);
      }
    } else this.gw = 0;
    const tk = this.talk > 0.06 && !this.gest && !this.busyHands ? 1 : 0;
    if (tk && this.tw < 0.05) {
      this.talkClip = ['talk1', 'talk2', 'talk3', 'talk4'][(Math.random() * 4) | 0];
      this.tt = Math.random() * 6;
    }
    this.tw = damp(this.tw, tk, tk ? 3 : 1.6, dt);
    if (this.tw > 0.02 && !this.busyHands) {
      this.tt += dt;
      C.sample(this.talkClip, this.tt, X);
      blend(P, X, this.tw * (this.mode === 'sit' ? 0.55 : moving ? 0.35 : 0.8), UPPER);
    }
    // ---- where the body stands
    if (this.syaw !== undefined && this.mode === 'sit') this.yaw = dampAngle(this.yaw, this.syaw, 7, dt);
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      rp = [this.pos[0] + root[0] * c + root[1] * s, 0, this.pos[2] - root[0] * s + root[1] * c];
    const dock = this.mode === 'sit' && this.seat >= 0 && SEATS[this.seat].kind === 'dock';
    rp[1] = dock ? this.pos[1] : floorAt(rp[0], rp[2]);
    if (this.keep) {
      this.off = v3.sub(this.keep, rp);
      this.keep = null;
    }
    const dk = Math.exp(-dt * 5.5);
    this.off = v3.mul(this.off, dk);
    if (this.first) {
      this.off = [0, 0, 0];
      this.gy = rp[1];
      this.first = false;
    }
    this.gy = damp(this.gy, rp[1], 14, dt);
    this.vp = [rp[0] + this.off[0], this.gy + (Math.abs(this.off[1]) > 0.3 ? 0 : 0), rp[2] + this.off[2]];
    let drop = 0;
    if (this.mode === 'sit' && this.seat >= 0) {
      const k = this.base === 'sitdown' ? smooth(0.35, 0.95, this.bt / C.c.sitdown.dur) : 1;
      drop = (SEATS[this.seat].y + 0.115 - b.sitH - this.pos[1]) * k;
    }
    this.pd = damp(this.pd, drop, 7, dt);
    this.lq.set(P.q);
    this.root = [this.vp[0], this.vp[1] + this.pd, this.vp[2]];
    this.rootQ = [0, Math.sin(this.yaw / 2), 0, Math.cos(this.yaw / 2)];
    this.fk(0, NB);
    if (this.lean) {
      const k = this.lean;
      this.turn(B.spine1, qt.axis(c, 0, -s, k * 0.6));
      this.turn(B.spine2, qt.axis(c, 0, -s, k * 0.5));
    }
    if (near) {
      if (!dock) this.feet(dt);
      this.sway(dt);
      this.arms(dt);
      this.head_(dt);
      if (this.cr) {
        const n = qt.nlerp([0, 0, 0, 1], this.cr, 0.4);
        this.turn(B.neck, n);
        this.turn(B.head, qt.mul(this.cr, qt.conj(n)));
      }
    }
    this.faceTick(dt, near);
    this.skin();
  }
  // ------------------------------------------------ kinematics
  fk(a, z) {
    const { par, t } = this.b,
      q = this.lq,
      W = this.wq,
      p = this.wp,
      h = this.P.h;
    for (let i = a; i < z; i++) {
      const o = i * 4,
        e = i * 3,
        r = par[i];
      let px,
        py,
        pz,
        x,
        y,
        zz,
        w,
        tx = t[e],
        ty = t[e + 1],
        tz = t[e + 2];
      if (r < 0) {
        [px, py, pz] = this.root;
        [x, y, zz, w] = this.rootQ;
        tx = h[0];
        ty = h[1];
        tz = h[2];
      } else {
        const k = r * 3,
          m = r * 4;
        px = p[k];
        py = p[k + 1];
        pz = p[k + 2];
        x = W[m];
        y = W[m + 1];
        zz = W[m + 2];
        w = W[m + 3];
      }
      const ax = 2 * (y * tz - zz * ty),
        ay = 2 * (zz * tx - x * tz),
        az = 2 * (x * ty - y * tx);
      p[e] = px + tx + w * ax + y * az - zz * ay;
      p[e + 1] = py + ty + w * ay + zz * ax - x * az;
      p[e + 2] = pz + tz + w * az + x * ay - y * ax;
      const bx = q[o],
        by = q[o + 1],
        bz = q[o + 2],
        bw = q[o + 3];
      W[o] = w * bx + x * bw + y * bz - zz * by;
      W[o + 1] = w * by - x * bz + y * bw + zz * bx;
      W[o + 2] = w * bz + x * by - y * bx + zz * bw;
      W[o + 3] = w * bw - x * bx - y * by - zz * bz;
    }
  }
  setW(b, q) {
    const r = this.b.par[b],
      l = qt.norm(qt.mul(qt.conj(r < 0 ? this.rootQ : this.bq(r)), q));
    this.lq.set(l, b * 4);
  }
  kids(b) {
    return b === B.spine ? 54 : b <= 5 ? 50 : b < 27 ? 27 : b < 31 ? 31 : b < 50 ? 50 : 54;
  }
  /** rotate a bone in world space and carry everything below it */
  turn(b, r) {
    this.setW(b, qt.mul(r, this.bq(b)));
    this.fk(b, this.kids(b));
  }
  /** two-bone reach. pole: world direction the joint should point */
  reach(a, m, e, T, pole, endQ, w = 1) {
    const S = this.bone(a),
      M = this.bone(m),
      E = this.bone(e);
    if (w < 1) T = v3.lerp(E, T, w);
    const l1 = v3.dist(S, M),
      l2 = v3.dist(M, E);
    let d = v3.sub(T, S),
      D = v3.len(d);
    const mx = (l1 + l2) * 0.999;
    if (D > mx) {
      d = v3.mul(d, mx / D);
      D = mx;
      T = v3.add(S, d);
    }
    const u = v3.mul(d, 1 / D),
      pl = pole || v3.sub(M, S);
    let n = v3.mad(pl, u, -v3.dot(pl, u));
    if (v3.len(n) < 1e-4) n = [0, 0, 1];
    n = v3.norm(n);
    const x = clamp((l1 * l1 - l2 * l2 + D * D) / (2 * D), -l1, l1),
      y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    let J = v3.add(S, v3.add(v3.mul(u, x), v3.mul(n, y)));
    if (pole && w < 1) J = v3.lerp(M, J, w);
    const q0 = this.bq(a),
      q1 = this.bq(m),
      r = qt.arc(v3.norm(v3.sub(M, S)), v3.norm(v3.sub(J, S)));
    this.setW(a, qt.mul(r, q0));
    this.fk(a, m + 1);
    const M2 = this.bone(m),
      E2 = v3.add(M2, qt.rot(this.bq(m), qt.rot(qt.conj(q1), v3.sub(E, M))));
    this.setW(m, qt.mul(qt.arc(v3.norm(v3.sub(E2, M2)), v3.norm(v3.sub(T, M2))), this.bq(m)));
    this.fk(m, e + 1);
    if (endQ) {
      const c = this.bq(e);
      this.setW(e, w < 1 ? qt.nlerp(c, endQ, w) : endQ);
    }
    this.fk(e, this.kids(e));
  }
  feet(dt) {
    const g0 = this.vp[1];
    let low = 0;
    const T = [];
    for (const [i, s] of ['L', 'R'].entries()) {
      const f = this.bone(B[s].foot);
      let dy = floorAt(f[0], f[2]) - g0;
      if (Math.abs(dy) > 0.42) dy = 0;
      this.fy[i] = damp(this.fy[i], dy, 16, dt);
      T.push([f[0], f[1] - this.pd + this.fy[i], f[2]]);
      low = Math.min(low, this.fy[i]);
    }
    if (Math.abs(this.pd) < 0.012 && Math.abs(this.fy[0]) < 0.008 && Math.abs(this.fy[1]) < 0.008) return;
    if (this.mode !== 'sit' && low < -0.005) {
      this.root[1] += low;
      this.fk(0, NB);
    }
    for (const [i, s] of ['L', 'R'].entries()) {
      const q = this.bq(B[s].foot);
      this.reach(B[s].thigh, B[s].calf, B[s].foot, T[i], null, q);
    }
  }
  /** direction of gaze: eases to the target, shared between neck, head and eyes */
  /** a camera's word on how this head is held: lean the body along, and work out what is left for the neck to turn */
  sway(dt) {
    const f = this.cam;
    this.cw = damp(this.cw, f ? 1 : 0, f ? 6 : 4, dt);
    this.cr = null;
    if (this.cw < 0.01) {
      this.cq = [0, 0, 0, 1];
      this.cp = [0, 0, 0];
      return;
    }
    const I = [0, 0, 0, 1],
      w = this.cw;
    if (f) {
      const k = 1 - Math.exp(-dt * 15);
      this.cq = qt.nlerp(this.cq, f.q, k);
      this.cp = v3.lerp(this.cp, f.p, k);
    }
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      half = qt.nlerp(
        I,
        qt.mul(
          qt.axis(c, 0, -s, clamp(this.cp[2] * 1.2, -0.22, 0.3) * w),
          qt.axis(s, 0, c, -clamp(this.cp[0] * 1.5, -0.32, 0.32) * w),
        ),
        0.5,
      );
    this.turn(B.spine1, half);
    this.turn(B.spine2, half);
    const y = [0, Math.sin(this.yaw / 2), 0, Math.cos(this.yaw / 2)],
      a = 2 * Math.acos(clamp(this.cq[3], -1, 1));
    this.cr = qt.mul(
      qt.mul(qt.mul(y, qt.nlerp(I, this.cq, w * Math.min(1, 1.05 / Math.max(a, 0.001)))), qt.conj(y)),
      qt.conj(qt.mul(half, half)),
    );
  }
  head_(dt) {
    const h = this.bone(B.head),
      hq = this.bq(B.head),
      f = qt.rot(hq, this.b.headF);
    let tgt = this.lookAt,
      w = tgt ? 1 : 0;
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    if (tgt) {
      let d = v3.norm(v3.sub(tgt, h)),
        a = Math.atan2(d[0] * c - d[2] * s, d[0] * s + d[2] * c),
        e = Math.asin(clamp(d[1], -1, 1));
      if (Math.abs(a) > 1.9) w = 0;
      a = clamp(a, -1.2 + this.cw * 0.5, 1.2 - this.cw * 0.5);
      e = clamp(e, -0.7, 0.75);
      const ce = Math.cos(e),
        x = Math.sin(a) * ce,
        z = Math.cos(a) * ce;
      this.ltx = [x * c + z * s, Math.sin(e), -x * s + z * c];
    }
    if (!this.ltx) this.ltx = f;
    this.lw = damp(this.lw, w, 3.2, dt);
    this.lx = v3.norm(v3.lerp(this.lx, this.ltx, 1 - Math.exp(-dt * 6)));
    if (this.lw < 0.01) {
      this.gaze = [0, 0];
      return;
    }
    const k = this.lw;
    const r = qt.arc(f, this.lx);
    this.turn(B.neck, qt.nlerp([0, 0, 0, 1], r, 0.38 * k));
    const f2 = qt.rot(this.bq(B.head), this.b.headF);
    this.turn(B.head, qt.nlerp([0, 0, 0, 1], qt.arc(f2, this.lx), 0.78 * k));
    const q = qt.conj(this.bq(B.head)),
      g = qt.rot(q, this.ltx),
      F = this.b.headF,
      U = this.b.headU,
      L = v3.cross(U, F);
    this.gaze = [clamp(v3.dot(g, L) * 1.6, -0.8, 0.8) * k, clamp(v3.dot(g, U) * 1.4, -0.6, 0.6) * k];
  }
  // ------------------------------------------------ hands and what's in them
  handQ(s, d, n) {
    d = v3.norm(d);
    n = v3.norm(v3.mad(n, d, -v3.dot(n, d)));
    return qt.mul(qt.basis(d, n, v3.cross(d, n)), this.b.hand[s].q);
  }
  curl(s, a, th = 0.5, w = 1) {
    const h = B[s];
    for (let i = 0; i < 4; i++) {
      const g = Array.isArray(a[0]) ? a[i] : a;
      for (let k = 0; k < 3; k++) {
        const b = h.f[i] + k,
          q = qt.mul([...this.b.rq.slice(b * 4, b * 4 + 4)], qt.axis(...this.b.flex[b], g[k]));
        this.lq.set(w < 1 ? qt.nlerp([...this.lq.slice(b * 4, b * 4 + 4)], q, w) : q, b * 4);
      }
    }
    for (let k = 0; k < 3; k++) {
      const b = h.th + k,
        q = qt.mul([...this.b.rq.slice(b * 4, b * 4 + 4)], qt.axis(...this.b.flex[b], th * [0.35, 0.8, 0.7][k]));
      this.lq.set(w < 1 ? qt.nlerp([...this.lq.slice(b * 4, b * 4 + 4)], q, w) : q, b * 4);
    }
    this.fk(h.hand, this.kids(h.hand));
  }
  grip(s, k = 0.085, up = 0.028) {
    const h = this.b.hand[s];
    return v3.add(this.bone(B[s].hand), qt.rot(this.bq(B[s].hand), v3.add(v3.mul(h.d, k), v3.mul(h.n, up))));
  }
  /** close a fist round a handle. G: point on the handle, ax: handle direction on the thumb side, n: where the palm faces */
  fist(S, G, ax, n, pole, w, tilt = 0.55, curl = [1.05, 1.3, 0.8]) {
    n = v3.norm(v3.mad(n, ax, -v3.dot(n, ax)));
    let d = S === 'R' ? v3.cross(n, ax) : v3.cross(ax, n);
    d = v3.norm(v3.add(v3.mul(d, Math.cos(tilt)), v3.mul(ax, Math.sin(tilt))));
    const T = v3.mad(v3.mad(G, d, -0.088), n, -0.03);
    this.reach(B[S].up, B[S].fore, B[S].hand, T, pole, this.handQ(S, d, n), w);
    this.curl(S, curl, 0.95, w);
  }
  arms(dt) {
    const it = (this.items = []),
      H = this.hold,
      s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      F = [s, 0, c],
      L = [c, 0, -s],
      U = [0, 1, 0],
      at = (l, u, f, o) => [o[0] + L[0] * l + F[0] * f, o[1] + u, o[2] + L[2] * l + F[2] * f],
      sit = this.mode === 'sit',
      pel = this.bone(B.pelvis);
    this.busyHands = H && H !== 'torch' && H !== 'mug';
    this.lean = 0;
    const mat = (o, x, y, z, k = 1) =>
      new Float32Array([
        x[0] * k,
        x[1] * k,
        x[2] * k,
        0,
        y[0] * k,
        y[1] * k,
        y[2] * k,
        0,
        z[0] * k,
        z[1] * k,
        z[2] * k,
        0,
        o[0],
        o[1],
        o[2],
        1,
      ]);
    this.hw = damp(this.hw ?? 0, H ? 1 : 0, 6, dt);
    const w = this.hw > 0.985 ? 1 : this.hw;
    if (!H) return;
    if (H === 'guitar' || H === 'banjo') {
      const g = H === 'guitar',
        ch = this.bone(B.spine1);
      let o = sit ? at(-0.03, 0.235, 0.235, pel) : at(-0.02, 0.16, 0.2, pel);
      if (!sit) o[1] = Math.min(o[1], ch[1] + 0.02);
      let ny = v3.norm(v3.add(v3.add(v3.mul(L, 0.9), v3.mul(U, sit ? 0.36 : 0.42)), v3.mul(F, 0.16))),
        nz = v3.norm(v3.add(F, v3.mul(U, 0.22)));
      nz = v3.norm(v3.mad(nz, ny, -v3.dot(nz, ny)));
      const nx = v3.cross(ny, nz);
      it.push({ n: H, m: mat(o, nx, ny, nz), cast: true });
      const G = (x, y, z) => [
        o[0] + nx[0] * x + ny[0] * y + nz[0] * z,
        o[1] + nx[1] * x + ny[1] * y + nz[1] * z,
        o[2] + nx[2] * x + ny[2] * y + nz[2] * z,
      ];
      this.fretS = damp(this.fretS ?? 0.3, this.fret, 12, dt);
      const nk = lerp(g ? 0.5 : 0.52, g ? 0.27 : 0.24, this.fretS);
      this.reach(
        B.L.up,
        B.L.fore,
        B.L.hand,
        G(0.052, nk - 0.012, -0.052),
        v3.add(v3.mul(U, -1), v3.mul(L, 0.35)),
        this.handQ(
          'L',
          v3.add(v3.add(v3.mul(nz, 0.62), v3.mul(nx, -0.52)), v3.mul(ny, 0.3)),
          v3.add(v3.mul(nx, -0.62), v3.mul(nz, -0.62)),
        ),
        w,
      );
      const v = Math.sin(this.fret * 40) * 0.12;
      this.curl(
        'L',
        [
          [0.62 + v, 0.95, 0.5],
          [0.72 - v, 1.0, 0.5],
          [0.8 + v, 1.0, 0.5],
          [0.72, 0.9, 0.4],
        ],
        0.35,
        w,
      );
      this.strum = Math.max(0, this.strum - dt * 5.5);
      const e = this.strum,
        ph = this.strumDir * (e > 0 ? Math.cos((1 - e) * Math.PI) : -0.55 * this.strumDir) * 0.055;
      this.sph = damp(this.sph ?? 0, ph, 26, dt);
      const wy = g ? -0.055 : -0.02;
      this.reach(
        B.R.up,
        B.R.fore,
        B.R.hand,
        G(-0.085 + this.sph, wy - 0.085, 0.062),
        v3.add(v3.add(v3.mul(L, -0.9), v3.mul(U, -0.25)), v3.mul(F, -0.35)),
        this.handQ(
          'R',
          v3.add(v3.add(v3.mul(nx, 0.55 + this.sph * 5), v3.mul(ny, 0.74)), v3.mul(nz, -0.18)),
          v3.add(v3.mul(nz, -1), v3.mul(nx, 0.22)),
        ),
        w,
      );
      this.curl(
        'R',
        g
          ? [
              [0.75, 0.85, 0.4],
              [0.55, 0.7, 0.4],
              [0.45, 0.6, 0.35],
              [0.35, 0.5, 0.3],
            ]
          : [
              [0.8, 0.7, 0.3],
              [0.7, 0.7, 0.3],
              [0.5, 0.6, 0.3],
              [0.45, 0.5, 0.3],
            ],
        0.55,
        w,
      );
    } else if (H === 'drum') {
      const o = sit ? at(0, 0, 0.3, [pel[0], this.vp[1], pel[2]]) : at(0, 0.36, 0.3, this.vp);
      const tl = v3.norm(v3.add(U, v3.mul(F, 0.16))),
        rx = L,
        rz = v3.cross(rx, tl);
      it.push({
        n: 'drum',
        m: mat([o[0], floorAt(o[0], o[2]) * (sit ? 1 : 0) + (sit ? 0 : o[1]), o[2]], rx, tl, rz, 1),
        cast: true,
      });
      const top = v3.add([o[0], sit ? floorAt(o[0], o[2]) : o[1], o[2]], v3.mul(tl, 0.585));
      for (const [i, S] of ['L', 'R'].entries()) {
        this.hit[i] = Math.max(0, this.hit[i] - dt * 6.5);
        const k = this.hit[i],
          h = k > 0 ? Math.sin(k * Math.PI * 0.98) * 0.12 : 0.05 + 0.012 * Math.sin(this.t * 2 + i * 2),
          sg = i ? -1 : 1;
        const T = v3.add(v3.add(v3.add(top, v3.mul(L, sg * 0.115)), v3.mul(F, -0.145)), [0, 0.035 + h, 0]);
        this.reach(
          B[S].up,
          B[S].fore,
          B[S].hand,
          T,
          v3.add(v3.add(v3.mul(L, sg * 0.9), v3.mul(U, -0.45)), v3.mul(F, -0.4)),
          this.handQ(
            S,
            v3.add(v3.add(F, v3.mul(L, -sg * 0.42)), v3.mul(U, -0.16 + h * 1.5)),
            v3.add(v3.mul(U, -1), v3.mul(F, -0.1)),
          ),
          w,
        );
        this.curl(S, [0.16, 0.16, 0.12], 0.2, w);
      }
    } else if (H === 'harmonica') {
      const hq = this.bq(B.head),
        f = qt.rot(hq, this.b.headF),
        u = qt.rot(hq, this.b.headU),
        l = v3.cross(u, f),
        m = v3.add(this.bone(B.head), v3.add(v3.mul(f, 0.128), v3.mul(u, 0.022))),
        sl = Math.sin(this.fret * 9) * 0.018,
        o = v3.mad(m, l, sl);
      it.push({ n: 'harmonica', m: mat(o, l, u, f) });
      for (const [S, sg] of [
        ['L', 1],
        ['R', -1],
      ]) {
        const T = v3.add(v3.add(v3.mad(o, l, sg * 0.07), v3.mul(u, -0.075)), v3.mul(f, 0.012));
        this.reach(
          B[S].up,
          B[S].fore,
          B[S].hand,
          T,
          v3.add(v3.mul(L, sg * 0.8), v3.mul(U, -1)),
          this.handQ(
            S,
            v3.add(v3.add(v3.mul(u, 0.85), v3.mul(l, -sg * 0.42)), v3.mul(f, 0.22)),
            v3.add(v3.mul(f, -0.55), v3.mul(l, -sg * 0.8)),
          ),
          w,
        );
        this.curl(S, [0.35, 0.45, 0.3], 0.4, w);
      }
    } else if (H === 'stick') {
      const g = sit
          ? at(-0.19, 0.2, 0.4, pel)
          : this.mode === 'crouch'
            ? at(-0.17, 0.24, 0.42, pel)
            : at(-0.2, 0.1, 0.4, pel),
        D = Math.hypot(g[0], g[2]);
      const near = clamp(D, 0.8, 6) < 3.2 && this.roast;
      const a = Math.atan2(-g[0], -g[2]);
      let dir = near
        ? v3.norm([Math.sin(a), lerp(-0.02, (0.5 - g[1]) * 0.9, 0.8), Math.cos(a)])
        : v3.norm(v3.add(F, v3.mul(U, 0.45)));
      this.sd = v3.norm(v3.lerp(this.sd || dir, dir, 1 - Math.exp(-dt * 4)));
      dir = this.sd;
      const wob = Math.sin(this.t * 1.3) * 0.012;
      const x = v3.norm(v3.cross(U, dir)),
        y = v3.cross(dir, x),
        roll = this.t * (this.roast ? 0.5 : 0),
        cr = Math.cos(roll),
        sr = Math.sin(roll),
        X2 = v3.add(v3.mul(x, cr), v3.mul(y, sr)),
        Y2 = v3.cross(dir, X2),
        hp = [g[0], g[1] + wob, g[2]];
      this.fist('R', hp, dir, x, v3.add(v3.add(v3.mul(L, -0.45), v3.mul(U, -1)), v3.mul(F, -0.5)), w);
      const o = v3.mad(hp, dir, -0.12);
      it.push({ n: 'stick', m: mat(o, X2, Y2, dir), cast: true });
      if (this.mallow)
        it.push({ n: 'mallow', m: mat(v3.mad(o, dir, 1.035), X2, Y2, dir, 1.05), t: [1, 1, 1, this.toast] });
      this.tip = v3.mad(o, dir, 1.035);
    } else if (H === 'log') {
      const o = at(0, sit ? 0.3 : 0.2, 0.34, pel);
      it.push({ n: this.logKind || 'split0', m: mat(o, L, U, F), cast: true });
      for (const [S, sg] of [
        ['L', 1],
        ['R', -1],
      ]) {
        this.reach(
          B[S].up,
          B[S].fore,
          B[S].hand,
          v3.add(v3.add(o, v3.mul(L, sg * 0.13)), v3.add(v3.mul(U, -0.075), v3.mul(F, -0.075))),
          v3.add(v3.mul(L, sg * 0.6), v3.mul(U, -1)),
          this.handQ(S, v3.add(v3.mul(F, 0.9), v3.mul(L, -sg * 0.3)), v3.add(U, v3.mul(L, -sg * 0.15))),
          w,
        );
        this.curl(S, [0.55, 0.7, 0.4], 0.5, w);
      }
    } else if (H === 'axe') {
      let hp,
        d,
        ln = 0;
      const K = [
        [0, [0, 0.96, 0.36], [-0.15, 0.55, 0.82], 0.05],
        [0.42, [0, 1.74, 0.06], [0.0, 0.3, -0.95], -0.22],
        [0.6, [0, 0.86, 0.6], [0, -0.06, 1], 0.62],
        [0.74, [0, 0.84, 0.6], [0, -0.06, 1], 0.62],
        [1, [0, 0.96, 0.36], [-0.15, 0.55, 0.82], 0.05],
      ];
      const t = this.chop < 0 ? 0 : this.chop;
      let i = 0;
      while (i < 3 && t > K[i + 1][0]) i++;
      const a = K[i],
        b = K[i + 1];
      let u = clamp((t - a[0]) / (b[0] - a[0]));
      u = i === 1 ? u * u : u * u * (3 - 2 * u);
      const l3 = v3.lerp(a[1], b[1], u);
      hp = at(l3[0], l3[1], l3[2], this.vp);
      const dl = v3.norm(v3.lerp(a[2], b[2], u));
      d = v3.norm(v3.add(v3.add(v3.mul(L, dl[0]), v3.mul(U, dl[1])), v3.mul(F, dl[2])));
      this.lean = lerp(a[3], b[3], u);
      if (this.chop < 0) {
        hp = at(-0.02, 0.86, 0.3, this.vp);
      }
      const nl = L,
        bl = v3.norm(v3.cross(nl, d)),
        xa = v3.mul(bl, -1),
        za = v3.cross(xa, d),
        o = v3.mad(hp, d, -0.16);
      it.push({ n: 'axe', m: mat(o, xa, d, za), cast: true });
      const out = t > 0.3 && t < 0.5 ? 0.9 : 0.45;
      for (const [S, sg, k] of [
        ['R', -1, 0.36],
        ['L', 1, 0.1],
      ])
        this.fist(
          S,
          v3.mad(o, d, k),
          d,
          v3.add(v3.mul(L, -sg), v3.mul(xa, 0.35)),
          v3.add(v3.mul(L, sg * out), v3.add(v3.mul(U, -0.7), v3.mul(F, -0.2))),
          w,
          0.35,
        );
    } else if (H === 'torch') {
      const e = clamp(this.pitch, -0.9, 0.7),
        dir = v3.norm([s * Math.cos(e), Math.sin(e), c * Math.cos(e)]),
        hp = at(-0.24, 0.2, 0.36, pel),
        x = v3.norm(v3.cross(U, dir)),
        y = v3.cross(dir, x);
      this.fist(
        'R',
        hp,
        dir,
        x,
        v3.add(v3.add(v3.mul(L, -0.35), v3.mul(U, -1)), v3.mul(F, -0.5)),
        w,
        0.6,
        [1.0, 1.2, 0.7],
      );
      it.push({ n: 'torch', m: mat(v3.mad(hp, dir, -0.06), x, y, dir) });
      this.beam = { p: v3.mad(hp, dir, 0.13), d: dir };
    } else if (H === 'mug') {
      const cyc = (this.t % 11) / 11,
        sip = smooth(0.8, 0.86, cyc) * smooth(1, 0.94, cyc) * (this.talk > 0.05 ? 0 : 1);
      const hq = this.bq(B.head),
        f = qt.rot(hq, this.b.headF),
        u = qt.rot(hq, this.b.headU),
        lips = v3.add(this.bone(B.head), v3.add(v3.mul(f, 0.125), v3.mul(u, 0.012)));
      const rest = at(-0.13, 0.3, 0.29, pel),
        up = v3.norm(v3.add(U, v3.mul(F, -0.85 * sip))),
        rim = v3.lerp(v3.mad(rest, U, 0.09), lips, sip),
        o = v3.mad(rim, up, -0.09),
        hx = v3.norm(v3.add(v3.mul(L, -1), v3.mul(F, -0.2))),
        x = v3.norm(v3.mad(hx, up, -v3.dot(hx, up))),
        z = v3.cross(x, up);
      it.push({ n: 'mug', m: mat(o, x, up, z) });
      this.fist(
        'R',
        v3.add(v3.mad(o, up, 0.045), v3.mul(x, 0.052)),
        up,
        v3.add(v3.mul(x, -1), v3.mul(F, 0.15)),
        v3.add(v3.mul(L, -0.6), v3.mul(U, -1)),
        w,
        0.2,
        [1.0, 1.25, 0.7],
      );
    }
  }
  // ------------------------------------------------ face
  faceTick(dt, near) {
    const W = this.mw,
      set = (n, v, k = 14) => {
        const a = W[n] || 0,
          b = a + (v - a) * (1 - Math.exp(-k * dt));
        if (b > 0.004) W[n] = b;
        else delete W[n];
      };
    if ((this.nb -= dt) < 0) {
      this.blink = 1;
      this.nb = 1.6 + Math.random() * 4.2;
    }
    this.blink = Math.max(0, this.blink - dt * 5.6);
    const bl = this.blink > 0 ? Math.sin(Math.min(1, (1 - this.blink) * 1.15) * Math.PI) : 0;
    const f = this.face;
    if (f) {
      this.worn = true;
      for (const k in this.b.mor) if (k.length > 2 && k in f) set(k, f[k], 22);
    } else {
      const g = this.gaze || [0, 0],
        laugh = this.gest === 'laugh' || this.gest === 'chuckle' ? this.gw : 0;
      const e = clamp(this.talk * 1.2);
      W.EyeBlinkLeft = Math.max(bl, clamp(-g[1] * 0.35));
      W.EyeBlinkRight = W.EyeBlinkLeft;
      for (const [n, v] of [
        ['EyeLookInLeft', -g[0]],
        ['EyeLookOutLeft', g[0]],
        ['EyeLookInRight', g[0]],
        ['EyeLookOutRight', -g[0]],
        ['EyeLookUpLeft', g[1]],
        ['EyeLookUpRight', g[1]],
        ['EyeLookDownLeft', -g[1]],
        ['EyeLookDownRight', -g[1]],
      ])
        set(n, clamp(v), 24);
      const sm = clamp(this.smile + laugh * 0.75 + (this.gest === 'cheer' ? 0.5 : 0));
      set('MouthSmileLeft', sm * 0.8, 5);
      set('MouthSmileRight', sm * 0.72, 5);
      set('CheekSquintLeft', sm * 0.5, 5);
      set('CheekSquintRight', sm * 0.5, 5);
      set('EyeSquintLeft', sm * 0.35, 5);
      set('EyeSquintRight', sm * 0.35, 5);
      set('BrowInnerUp', e * (0.25 + 0.35 * Math.max(0, Math.sin(this.t * 1.7))) + laugh * 0.2, 5);
      set('BrowOuterUpLeft', e * 0.3 * Math.max(0, Math.sin(this.t * 1.1 + 1)), 5);
      set('BrowOuterUpRight', e * 0.3 * Math.max(0, Math.sin(this.t * 1.1 + 1)), 5);
      set('JawOpen', Math.max(this.jaw * 0.62, laugh * (0.28 + 0.16 * Math.sin(this.t * 17))), 26);
    }
    if (this.worn && !f) {
      let n = 0;
      for (const k in W)
        if (!OWN.has(k) && !VIS.includes(k)) {
          set(k, 0, 9);
          n++;
        }
      this.worn = n > 0;
    }
    for (let i = 0; i < 14; i++) set(VIS[i], this.vis[i], 26);
    this.mNear = near;
    const names = near ? Object.keys(W) : [];
    this.gap = clamp(names.reduce((a, n) => a + W[n] * (this.b.mor[n]?.open || 0), 0) / 0.012);
    if (!names.length && this.mClean) return;
    const A = this.mAcc,
      b = this.b,
      lo = b.mlo;
    A.fill(0);
    for (const n of names) {
      const m = b.mor[n],
        w = W[n];
      if (!m) continue;
      const ix = m.ix,
        p = m.p,
        q = m.n;
      for (let i = 0; i < ix.length; i++) {
        const o = (ix[i] - lo) * 6,
          e = i * 3;
        A[o] += p[e] * w;
        A[o + 1] += p[e + 1] * w;
        A[o + 2] += p[e + 2] * w;
        A[o + 3] += q[e] * w;
        A[o + 4] += q[e + 1] * w;
        A[o + 5] += q[e + 2] * w;
      }
    }
    const c = b.mhi - lo,
      P = this.mP,
      N = this.mN;
    for (let i = 0; i < c; i++) {
      const o = i * 6,
        d = (i + lo) * 6,
        e = (i + lo) * 12;
      P[d] = clamp(A[o] * 10, -1, 1) * 32767;
      P[d + 1] = clamp(A[o + 1] * 10, -1, 1) * 32767;
      P[d + 2] = clamp(A[o + 2] * 10, -1, 1) * 32767;
      N[e + 8] = clamp(A[o + 3] * 0.5, -1, 1) * 127;
      N[e + 9] = clamp(A[o + 4] * 0.5, -1, 1) * 127;
      N[e + 10] = clamp(A[o + 5] * 0.5, -1, 1) * 127;
    }
    this.mDirty = true;
    this.mClean = !names.length;
  }
  skin() {
    const U = this.U,
      I = this.b.ibm,
      W = this.wq,
      p = this.wp;
    for (let b = 0; b < NB; b++) {
      const o = b * 4,
        x = W[o],
        y = W[o + 1],
        z = W[o + 2],
        w = W[o + 3],
        xx = 2 * x * x,
        yy = 2 * y * y,
        zz = 2 * z * z,
        xy = 2 * x * y,
        xz = 2 * x * z,
        yz = 2 * y * z,
        wx = 2 * w * x,
        wy = 2 * w * y,
        wz = 2 * w * z,
        R = [1 - yy - zz, xy - wz, xz + wy, xy + wz, 1 - xx - zz, yz - wx, xz - wy, yz + wx, 1 - xx - yy],
        i = b * 12,
        u = b * 12;
      for (let r = 0; r < 3; r++) {
        const a = R[r * 3],
          e = R[r * 3 + 1],
          g = R[r * 3 + 2];
        U[u + r * 4] = a * I[i] + e * I[i + 4] + g * I[i + 8];
        U[u + r * 4 + 1] = a * I[i + 1] + e * I[i + 5] + g * I[i + 9];
        U[u + r * 4 + 2] = a * I[i + 2] + e * I[i + 6] + g * I[i + 10];
        U[u + r * 4 + 3] = a * I[i + 3] + e * I[i + 7] + g * I[i + 11] + p[b * 3 + r];
      }
    }
    U[651] = this.vp[1];
  }
  occ(out) {
    const a = this.bone(B.pelvis),
      l = this.bone(B.L.foot),
      r = this.bone(B.R.foot);
    out.push([a[0], a[1], a[2], 0.19], [l[0], l[1], l[2], 0.085], [r[0], r[1], r[2], 0.085]);
  }
  // ------------------------------------------------ gpu
  upload() {
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.U);
    if (this.mDirty) {
      const a = this.b.mlo * 12,
        n = (this.b.mhi - this.b.mlo) * 12;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mb);
      gl.bufferSubData(gl.ARRAY_BUFFER, a, this.mN, a, n);
      this.mDirty = false;
    }
  }
  bind(p) {
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, this.ubo);
    p.v4('uQ0', this.b.q0).v4('uQ1', this.b.q1);
    gl.bindVertexArray(this.va);
  }
  tri(s) {
    gl.drawElements(gl.TRIANGLES, s.c, gl.UNSIGNED_SHORT, s.s * 2);
  }
  drawShadow(E, M) {
    this.bind(E.P.skinS.use().m4('uSM', M));
    this.tri(this.b.subs.head);
    this.tri(this.b.subs.body);
    const h = this.b.subs.opacity;
    if (h && E.hi) {
      this.bind(E.P.hairS.use().m4('uSM', M).tex('uC', this.b.ho.t));
      this.tri(h);
    }
  }
  draw(E, lit) {
    const p = lit(E.P.skin);
    this.bind(p);
    // under a half is the head, and how much of that says how far the mouth is open
    p.f('uPart', (this.gap || 0) * 0.45)
      .tex('uC', this.b.hc.t)
      .tex('uNS', this.b.hn.t);
    if (!this.noHead) this.tri(this.b.subs.head);
    p.f('uPart', 1).tex('uC', this.b.bc.t).tex('uNS', this.b.bn.t);
    this.tri(this.b.subs.body);
    E.tris += (this.b.subs.head.c + this.b.subs.body.c) / 3;
  }
  drawHair(E, lit) {
    const h = this.b.subs.opacity;
    if (!h || this.noHead) return;
    const p = lit(E.P.hair);
    this.bind(p);
    p.tex('uC', this.b.ho.t);
    this.tri(h);
  }
}
