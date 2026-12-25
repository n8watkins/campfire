// The bear. Its own mesh and skeleton, feet that stay where they're put down, and fur built from thin shells.
import { gl, program, buffer, vao, ATTR } from './gl.js';
import { FRAME, UTIL, LIGHT, DEPTH_FS } from './shaders.js';
import { v3, qt, clamp, lerp, smooth, damp, dampAngle, wrapPi } from './math.js';
import { floorAt } from './world.js';
import { BEAR } from './rules.js';

const VS = `
in vec3 aPos; in vec4 aNrm; in vec4 aTan; in vec4 aCol; in uvec4 aJ; in vec4 aW;
uniform vec4 uB[60]; uniform vec4 uF; out vec3 vP; out vec3 vN; out vec3 vR; out vec3 vRN; out vec4 vC; out float vH; flat out int vM; out vec3 vK; out float vL;
void main(){ vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.); for(int i=0;i<4;i++){ int j=int(aJ[i])*3; float w=aW[i]; a+=uB[j]*w; b+=uB[j+1]*w; c+=uB[j+2]*w; }
  vec4 p=vec4(aPos,1.); vec3 w=vec3(dot(a,p),dot(b,p),dot(c,p)); vec3 n=normalize(vec3(dot(a.xyz,aNrm.xyz),dot(b.xyz,aNrm.xyz),dot(c.xyz,aNrm.xyz))); vec3 k=vec3(dot(a.xyz,aTan.xyz),dot(b.xyz,aTan.xyz),dot(c.xyz,aTan.xyz));
  float h=uF.y>0.?float(gl_InstanceID+1)/uF.y:uF.x; float L=max(aNrm.w,0.)*.10; vec3 g=floor(aPos*31.); w+=(n*h*(.95-.34*h)+k*h*h*.85+vec3(0.,-.20*h*h,0.)+(fract(sin(vec3(dot(g,vec3(12.9,78.2,37.7)),dot(g,vec3(39.3,11.1,83.1)),dot(g,vec3(73.1,52.2,9.1))))*4375.)-.5)*h*h*.35)*L; vH=uF.y>0.?h:0.;
  vP=w; vN=n; vK=k; vR=aPos; vRN=aNrm.xyz; vC=vec4(pow(aCol.rgb,vec3(2.2)),aCol.a); vM=int(aTan.w*127.+.5);
  vL=L;
#ifdef SHADOW
  gl_Position=uSM*vec4(w,1.);
#else
  gl_Position=uVP*vec4(w,1.);
#endif
}`;
const FS = `
in vec3 vP; in vec3 vN; in vec3 vR; in vec3 vRN; in vec4 vC; in float vH; flat in int vM; in vec3 vK; in float vL; uniform vec4 uF; out vec4 oC;
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
void main(){ vec3 N=normalize(vN); Surf s; s.p=vP; s.N=N; s.G=N; s.alb=vC.rgb; s.metal=0.; s.sss=vec3(.18,.13,.09); s.trans=0.; s.cloth=0.; s.ao=vC.a; s.ro=.7; s.f0=.03; vec3 em=vec3(0.); float al=1.;
  if(uF.y>0.){ if(vL<.0025) discard; vec3 q=vR*(vL<.026?310.:vL<.045?190.:118.); float fw=length(fwidth(q))*.55; vec3 c=floor(q),r=h33(c+7.); vec3 f=q-(c+.5+(r-.5)*.55); vec3 n=normalize(vRN); f-=n*dot(f,n); float cl=h33(floor(vR*31.)+3.).x; float ln=(.50+.50*r.x)*(.72+.28*cl); float t=vH/ln; float st=t<1.?1.-smoothstep(.62*(1.-t*.75)-.10,.62*(1.-t*.75)+.10,length(f)):0.; float cov=sat((1.-vH)*1.15); al=mix(st,cov,smoothstep(.45,1.2,fw));
#ifdef A2C
    if(al<.04) discard;
#else
    if(al<.15+.7*ign(gl_FragCoord.xy+vH*17.)) discard; al=1.;
#endif
    float tip=smoothstep(.35,1.,vH); s.alb*=mix(.22,1.30,pow(vH,.8))*(.66+.68*mix(r.y,.5,sat(fw*.7)))*(.82+.36*cl); s.alb=mix(s.alb,s.alb*vec3(1.35,1.22,1.05)+vec3(.02,.014,.008),tip*.55); s.ao*=mix(.25,1.,vH); s.N=normalize(N+(r-.5)*.55*(1.-sat(fw*.6))+vK*.25); s.cloth=.55; s.trans=.22*vH; s.ro=.58;
  } else if(vM==0){ s.alb*=.22; s.ao*=.35; }
  else if(vM==1){ s.ro=.42; s.f0=.04; s.N=normalize(N+(h33(floor(vR*420.))-.5)*.25); }
  else if(vM==2){ s.ro=.10; s.f0=.05; s.ao=1.; vec3 V=normalize(uCam.xyz-vP); vec3 d=uFire.xyz-vP; float back=max(pow(sat(dot(V,normalize(d))),9.)*sat(uFire.w*.05)*1.2,.10); int n=int(uN.x); for(int i=0;i<n;i++) if(uLampD[i].w>-1.){ vec3 e=uLampP[i].xyz-vP; float c=dot(-normalize(e),uLampD[i].xyz); if(c>uLampD[i].w) back+=pow(sat(dot(V,normalize(e))),40.)*3.; } em=vec3(1.,.60,.16)*back*pow(sat(dot(N,V)),1.5)*7.*uF.z; }
  else { s.ro=.38; s.f0=.045; }
  s.ao*=occl(vP,N); oC=vec4(fogged(shade(s)+em,vP),al); }`;

const LEGS = [
  { u: 6, l: 7, f: 8, s: 1, front: true, w: 0.27, g: 0.5 },
  { u: 9, l: 10, f: 11, s: -1, front: true, w: 0.77, g: 0.63 },
  { u: 12, l: 13, f: 14, s: 1, front: false, w: 0, g: 0 },
  { u: 15, l: 16, f: 17, s: -1, front: false, w: 0.5, g: 0.13 },
];
const UP = [0, 1, 0],
  yq = a => qt.axis(0, 1, 0, a),
  xq = a => qt.axis(1, 0, 0, a),
  zq = a => qt.axis(0, 0, 1, a),
  mul = (...q) => q.reduce((a, b) => qt.mul(a, b));

export class Beast {
  constructor(E) {
    this.E = E;
    this.pos = null;
    this.at = null;
    this.hidden = true;
    this.t = 0;
    this.st = 0;
    this.yaw = 0;
    this.sp = 0;
    this.ph = 0;
    this.k = { neck: 0.2, head: 0, jaw: 0, crouch: 0, rear: 0, look: 0, tilt: 0, run: 0, pitch: 0, bend: 0 };
    this.B = new Float32Array(240);
    this.R = [];
    this.P = [];
    this.ear = [0, 0];
    this.look = null;
    this.ready = this.load();
  }
  async load() {
    const r = await fetch(`./assets/mesh/bear_${this.E.hi ? 'hi' : 'lo'}.bin`);
    if (!r.ok) throw new Error('bear ' + r.status);
    const d = await r.arrayBuffer(),
      n = new DataView(d).getUint32(4, true),
      H = JSON.parse(new TextDecoder().decode(new Uint8Array(d, 8, n))),
      o = 8 + n;
    this.J = H.J;
    this.nf = H.nf;
    this.ni = H.ni;
    const vb = buffer(new Uint8Array(d, o, H.nv * 32)),
      A = (loc, size, type, norm, off, int) => ({ loc, buf: vb, size, type, norm, stride: 32, off, int });
    this.va = vao(
      [
        A(ATTR.aPos, 3, gl.FLOAT, false, 0),
        A(ATTR.aNrm, 4, gl.BYTE, true, 12),
        A(ATTR.aTan, 4, gl.BYTE, true, 16),
        A(ATTR.aCol, 4, gl.UNSIGNED_BYTE, true, 20),
        A(ATTR.aJ, 4, gl.UNSIGNED_BYTE, false, 24, true),
        A(ATTR.aW, 4, gl.UNSIGNED_BYTE, true, 28),
      ],
      buffer(new Uint16Array(d.slice(o + H.nv * 32)), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER),
    );
    const D = { QUALITY: this.E.T.q, A2C: this.E.T.aa > 0 },
      C = FRAME + UTIL + LIGHT;
    this.pr = program('bear', FRAME + VS, C + FS, D);
    this.prS = program('bearS', FRAME + 'uniform mat4 uSM;\n' + VS, DEPTH_FS, { ...D, SHADOW: true });
    for (const L of LEGS) {
      L.a = v3.len(v3.sub(this.J[L.l], this.J[L.u]));
      L.b = v3.len(v3.sub(this.J[L.f], this.J[L.l]));
    }
    this.up = true;
  }
  /** follow the server's bear a moment behind real time so it never jerks */
  update(dt, bear, now) {
    if (!this.up) return;
    const b = bear.buf;
    if (!b.length) {
      this.hidden = true;
      return;
    }
    const rt = now - 170;
    while (b.length > 2 && b[1].t <= rt) b.shift();
    const a = b[0],
      c = b[1] || a,
      k = c === a ? 0 : clamp((rt - a.t) / Math.max(1, c.t - a.t)),
      over = clamp((rt - c.t) / 1000, 0, 0.25);
    let x = lerp(a.x, c.x, k),
      z = lerp(a.z, c.z, k);
    const yaw = a.yaw + wrapPi(c.yaw - a.yaw) * k,
      sp = lerp(a.sp, c.sp, k);
    if (over && c.sp > 0.1) {
      x += Math.sin(yaw) * sp * over;
      z += Math.cos(yaw) * sp * over;
    }
    this.pose(dt, x, z, yaw, sp, bear.st);
  }
  pose(dt, x, z, yaw, sp, st) {
    if (!this.up) return;
    const J = this.J,
      K = this.k,
      jump = !this.pos || Math.hypot(this.pos[0] - x, this.pos[2] - z) > 3;
    this.hidden = false;
    this.t += dt;
    if (st !== this.st) {
      this.st = st;
      this.stT = 0;
    }
    this.stT = (this.stT || 0) + dt;
    const rate = jump ? 0 : wrapPi(yaw - this.yaw) / Math.max(dt, 0.001);
    this.yaw = yaw;
    this.sp = jump ? sp : damp(this.sp, sp, 8, dt);
    const T = this.t,
      v = this.sp;
    // ---- mood of the body
    const S = BEAR,
      up = st === S.sniff && this.stT > 0.3 && this.stT < 4.2,
      eat = st === S.eat,
      go = (n, to, r = 3) => {
        K[n] = damp(K[n], to, r, dt);
      };
    go('rear', up ? 1 : 0, up ? 3.2 : 4);
    go('run', clamp((v - 2.3) / 1.0), 4);
    go(
      'neck',
      eat
        ? 0.98
        : st === S.watch
          ? -0.12 + 0.06 * Math.sin(T * 1.1)
          : st === S.stalk
            ? 0.42
            : st === S.charge
              ? 0.22
              : st === S.flee
                ? 0.12
                : up
                  ? -0.1
                  : 0.36,
      3,
    );
    go(
      'head',
      eat ? 0.1 : st === S.watch ? 0.06 : st === S.stalk ? -0.34 : st === S.charge ? -0.18 : up ? 0.75 : -0.16,
      3,
    );
    go(
      'jaw',
      eat
        ? 0.16 + 0.14 * Math.sin(T * 9.5)
        : st === S.charge
          ? 0.42
          : st === S.stalk
            ? 0.1 + 0.06 * Math.sin(T * 5)
            : 0.015,
      eat ? 20 : 6,
    );
    go('crouch', eat ? 0.15 : st === S.stalk ? 0.06 : 0, 3);
    go('bend', clamp(rate * 0.3, -0.32, 0.32), 4);
    const seg = [Math.sin(yaw), 0, Math.cos(yaw)],
      g0 = floorAt(x, z),
      gf = floorAt(x + seg[0] * 0.5, z + seg[2] * 0.5),
      gb = floorAt(x - seg[0] * 0.55, z - seg[2] * 0.55);
    go('pitch', Math.atan2(gb - gf, 1.05), 6);
    // ---- gait
    const run = K.run,
      duty = lerp(0.66, 0.36, run),
      len = lerp(0.62 + 0.52 * Math.min(v, 2.4), 2.55, run);
    if (jump || !this.F) this.F = LEGS.map(L => this.rest(L, x, z, yaw));
    const worst = Math.max(
        ...LEGS.map((L, i) => {
          const r = this.rest(L, x, z, yaw),
            f = this.F[i];
          return f.sw >= 0 ? 0 : Math.hypot(r.p[0] - f.p[0], r.p[2] - f.p[2]);
        }),
      ),
      drive = v > 0.12 ? v : worst > 0.13 && K.rear < 0.1 ? 0.55 : 0,
      per = len / Math.max(drive, 0.3);
    this.ph = (this.ph + (dt / per) * (drive ? 1 : 0)) % 1;
    const ph = this.ph;
    LEGS.forEach((L, i) => {
      const f = this.F[i],
        p = (ph + lerp(L.w, L.g, run > 0.5 ? 1 : 0)) % 1;
      if (p < duty) f.done = false;
      else if (drive && !f.done && f.sw < 0) {
        f.done = true;
        f.sw = 0;
        f.from = f.p;
        f.fy = f.yaw;
        f.dur = clamp((1 - duty) * per, 0.15, 0.55);
      }
      if (f.sw >= 0) {
        f.sw = Math.min(1, f.sw + dt / f.dur);
        const r = this.rest(L, x, z, yaw),
          lead = v * (duty * per * 0.5 + (1 - f.sw) * f.dur),
          to = [r.p[0] + seg[0] * lead, 0, r.p[2] + seg[2] * lead],
          u = f.sw,
          e = u * u * (3 - 2 * u),
          gx = lerp(f.from[0], to[0], e),
          gz = lerp(f.from[2], to[2], e);
        f.up = Math.sin(Math.PI * Math.pow(u, 0.85)) * lerp(L.front ? 0.13 : 0.09, 0.24, run);
        f.p = [gx, floorAt(gx, gz), gz];
        f.yaw = f.fy + wrapPi(yaw - f.fy) * e;
        f.bend =
          Math.sin(Math.PI * Math.min(1, u * 1.15)) * (L.front ? 1.15 : 0.8) -
          0.25 * smooth(0.75, 0.92, u) * smooth(1, 0.95, u);
        if (u >= 1) {
          f.sw = -1;
          f.up = 0;
          f.bend = 0;
          this.onstep?.(f.p, v);
        }
      }
    });
    // ---- spine
    const cyc = ph * Math.PI * 2,
      idle = clamp(1 - v * 2),
      R = this.R,
      P = this.P,
      Y = yq(yaw),
      rear = K.rear,
      br = Math.sin(T * 1.35) * 0.012 * idle;
    const pit = K.pitch * (1 - rear) + run * 0.11 * Math.sin(cyc + 0.6) - rear * 1.16 + K.crouch * 0.2,
      roll = (1 - run) * 0.035 * Math.sin(cyc) * (1 - idle) + rate * 0.02;
    const Q = mul(Y, xq(pit), zq(roll)),
      piv = [0, 0.88, lerp(0, -0.54, rear)],
      y =
        Math.max(g0, (gf + gb) / 2) -
        0.035 * (1 - idle) * (1 - run) +
        (1 - run) * 0.012 * Math.sin(cyc * 2) * (1 - idle) +
        run * 0.06 * Math.sin(cyc + 2) -
        rear * 0.1 -
        K.crouch * 0.35 +
        br * 0.5,
      O = v3.add([x, y, z], qt.rot(Y, [0, 0.88, piv[2] + rear * 0.1]));
    const root = p => v3.add(O, qt.rot(Q, v3.sub(p, piv)));
    const joint = (i, par, q) => {
      P[i] = v3.add(P[par], qt.rot(R[par], v3.sub(J[i], J[par])));
      R[i] = q ? qt.mul(R[par], q) : R[par];
    };
    P[0] = root(J[0]);
    R[0] = Q;
    const fl = run * 0.16 * Math.sin(cyc + 2.4),
      sway = (1 - run) * 0.05 * Math.sin(cyc + 0.8) * (1 - idle);
    joint(1, 0, mul(yq(K.bend * 0.5 + sway), xq(fl)));
    joint(2, 1, mul(yq(K.bend * 0.5 - sway * 1.2), xq(fl * 0.6 + br)));
    let look = 0,
      tilt = 0;
    if (this.look && !eat && st !== S.flee) {
      const d = v3.sub(this.look, P[2]);
      look = clamp(wrapPi(Math.atan2(d[0], d[2]) - yaw), -1.1, 1.1);
    } else if (st === S.prowl) look = 0.28 * Math.sin(T * 0.8);
    go('look', look, 3);
    joint(
      3,
      2,
      mul(yq(K.look * 0.45 + K.bend * 0.4), xq(K.neck + (1 - idle) * (1 - run) * 0.05 * Math.sin(cyc * 2 + 1))),
    );
    const nod = st === S.watch || up ? 0.05 * Math.max(0, Math.sin(T * 7)) * smooth(0.2, 0.6, Math.sin(T * 0.9)) : 0;
    joint(4, 3, mul(yq(K.look * 0.5), xq(K.head - nod + pit * -0.35 * (1 - rear)), zq(K.look * -0.12)));
    joint(5, 4, xq(K.jaw));
    for (const i of [0, 1]) {
      this.ear[i] = Math.max(0, this.ear[i] - dt * 5);
      if (Math.random() < dt * 0.25) this.ear[i] = 1;
      const back = st === S.charge || st === S.stalk ? -0.55 : 0;
      joint(
        18 + i,
        4,
        mul(xq(back - 0.3 * Math.sin(this.ear[i] * 9) * this.ear[i]), yq((i ? -1 : 1) * 0.2 * this.ear[i])),
      );
    }
    // ---- legs
    const fw = qt.rot(Y, [0, 0, 1]),
      side = qt.rot(Y, [1, 0, 0]);
    LEGS.forEach((L, i) => {
      const f = this.F[i],
        par = L.front ? 2 : 0;
      let H = v3.add(P[par], qt.rot(R[par], v3.sub(J[L.u], J[par])));
      let q = qt.mul(yq(f.yaw), xq((f.bend || 0) + 0)),
        a = [f.p[0], f.p[1] + J[L.f][1] + (f.up || 0), f.p[2]];
      const h = J[L.f][1] - 0.035;
      a = v3.add(a, qt.rot(q, [0, 0, 0]));
      if (f.bend) {
        const o = qt.rot(q, [0, -h, L.front ? 0.07 : 0.12]),
          o0 = qt.rot(yq(f.yaw), [0, -h, L.front ? 0.07 : 0.12]);
        a = v3.add(a, v3.mul(v3.sub(o0, o), 0.55));
      }
      if (L.front) {
        const reach = v3.dot(v3.sub(a, H), fw);
        H = v3.add(H, v3.mul(fw, clamp(reach, -0.45, 0.5) * 0.22 * (1 - rear)));
        if (rear > 0.01) {
          const hang = v3.add(
            H,
            v3.add(v3.mul(fw, 0.34), v3.add([0, -0.4 + 0.02 * Math.sin(T * 2 + i), 0], v3.mul(side, L.s * -0.03))),
          );
          a = v3.lerp(a, hang, rear);
          q = qt.nlerp(q, mul(yq(yaw), xq(1.25)), rear);
        }
      }
      let d = v3.sub(a, H),
        l = v3.len(d);
      const mx = (L.a + L.b) * 0.995;
      if (l > mx) {
        a = v3.add(H, v3.mul(d, mx / l));
        d = v3.sub(a, H);
        l = mx;
      }
      const dir = v3.mul(d, 1 / l),
        ca = clamp((L.a * L.a + l * l - L.b * L.b) / (2 * L.a * l), -1, 1),
        pole = L.front ? v3.add(v3.mul(fw, -1), v3.mul(side, L.s * 0.22)) : v3.add(fw, v3.mul(side, L.s * 0.35));
      const pp = v3.norm(v3.sub(pole, v3.mul(dir, v3.dot(pole, dir)))),
        knee = v3.add(H, v3.add(v3.mul(dir, L.a * ca), v3.mul(pp, L.a * Math.sqrt(1 - ca * ca))));
      const b0 = v3.norm(qt.rot(R[par], v3.sub(J[L.l], J[L.u])));
      R[L.u] = qt.mul(qt.arc(b0, v3.norm(v3.sub(knee, H))), R[par]);
      P[L.u] = H;
      const b1 = v3.norm(qt.rot(R[L.u], v3.sub(J[L.f], J[L.l])));
      R[L.l] = qt.mul(qt.arc(b1, v3.norm(v3.sub(a, knee))), R[L.u]);
      P[L.l] = knee;
      R[L.f] = q;
      P[L.f] = a;
    });
    for (let i = 0; i < 20; i++) {
      const [qx, qy, qz, qw] = R[i],
        [px, py, pz] = P[i],
        [jx, jy, jz] = J[i],
        o = i * 12,
        B = this.B;
      const m = [
        1 - 2 * (qy * qy + qz * qz),
        2 * (qx * qy - qz * qw),
        2 * (qx * qz + qy * qw),
        2 * (qx * qy + qz * qw),
        1 - 2 * (qx * qx + qz * qz),
        2 * (qy * qz - qx * qw),
        2 * (qx * qz - qy * qw),
        2 * (qy * qz + qx * qw),
        1 - 2 * (qx * qx + qy * qy),
      ];
      for (let r = 0; r < 3; r++) {
        const a = m[r * 3],
          b = m[r * 3 + 1],
          c = m[r * 3 + 2];
        B[o + r * 4] = a;
        B[o + r * 4 + 1] = b;
        B[o + r * 4 + 2] = c;
        B[o + r * 4 + 3] = [px, py, pz][r] - a * jx - b * jy - c * jz;
      }
    }
    this.pos = [x, g0, z];
    this.at = v3.add(P[4], qt.rot(R[4], [0, 0, 0.3]));
  }
  rest(L, x, z, yaw) {
    const j = this.J[L.f],
      s = Math.sin(yaw),
      c = Math.cos(yaw),
      px = x + j[0] * c + j[2] * s,
      pz = z - j[0] * s + j[2] * c;
    return { p: [px, floorAt(px, pz), pz], yaw, sw: -1, up: 0, bend: 0 };
  }
  occ(o) {
    if (this.pos && !this.hidden) {
      const [a, b] = [this.P[0], this.P[2]];
      o.push([a[0], a[1] - 0.1, a[2], 0.36], [b[0], b[1] - 0.1, b[2], 0.36]);
    }
  }
  bind(p, sh, n) {
    gl.uniform4fv(p.u.uB, this.B);
    p.v4('uF', [sh, n, 1, 0]);
    gl.bindVertexArray(this.va);
  }
  draw(E, lit) {
    if (!this.up || this.hidden) return;
    this.bind(lit(this.pr), 0, 0);
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_SHORT, 0);
    E.tris += this.ni / 3;
  }
  drawHair(E, lit) {
    if (!this.up || this.hidden) return;
    const d = Math.hypot(this.pos[0] - (E.eye?.[0] ?? 0), this.pos[2] - (E.eye?.[2] ?? 0)),
      n = E.hi ? (d < 7 ? 18 : d < 14 ? 12 : 7) : d < 6 ? 8 : 5;
    this.bind(lit(this.pr), 0, n);
    gl.enable(gl.CULL_FACE);
    gl.drawElementsInstanced(gl.TRIANGLES, this.nf, gl.UNSIGNED_SHORT, 0, n);
    gl.disable(gl.CULL_FACE);
    E.tris += (this.nf / 3) * n;
  }
  drawShadow(E, M) {
    if (!this.up || this.hidden) return;
    const p = this.prS.use().m4('uSM', M);
    this.bind(p, 0.55, 0);
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_SHORT, 0);
  }
}
