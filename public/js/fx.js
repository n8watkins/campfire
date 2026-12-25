// Sparks, drifting smoke, fireflies, breath. CPU particles, drawn as camera-facing quads after the opaque scene.
import { gl, program, buffer, tex2D, ATTR } from './gl.js';
import { FRAME, UTIL } from './shaders.js';
import { rng, noise2, clamp, TAU } from './math.js';

const quadVS = body =>
  FRAME +
  UTIL +
  `in vec4 iA,iB,iC; out vec2 vQ; out vec4 vC; out vec3 vP; flat out float vS; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vQ=q; ${body} gl_Position=uVP*vec4(vP,1.); }`;
const SOFT = `uniform sampler2D uD; float soft(float k){ vec2 px=gl_FragCoord.xy*uRes.zw; vec4 c=uIVP*vec4(px*2.-1.,texture(uD,px).r*2.-1.,1.); vec3 V=vP-uCam.xyz; float d=length(V); return sat((dot(c.xyz/c.w-uCam.xyz,V/d)-d)/k+.5); }`;
export class FX {
  constructor(hi) {
    this.hi = hi;
    this.r = rng(5);
    this.cap = 700;
    this.a = new Float32Array(this.cap * 12);
    this.buf = buffer(this.a.byteLength, gl.STREAM_DRAW);
    this.va = gl.createVertexArray();
    this.sp = [];
    this.maxSp = hi ? 190 : 90;
    this.pu = [];
    this.acc = 0;
    this.puffT = 0;
    this.bursts = 0;
    this.ff = [...Array(hi ? 46 : 24)].map((_, i) => {
      const a = this.r() * TAU,
        R = 8 + this.r() * 16;
      return {
        x: Math.sin(a) * R,
        z: Math.cos(a) * R,
        y: 0.5 + this.r() * 1.8,
        p: this.r() * 9,
        s: this.r() * 100,
        per: 2.8 + this.r() * 3.5,
      };
    });
    this.pS = program(
      'sparks',
      quadVS(
        `vec3 v=iB.xyz; vec3 V=normalize(iA.xyz-uCam.xyz); vec3 s=normalize(cross(v,V)+vec3(1e-5)); float d=distance(iA.xyz,uCam.xyz); float w=max(iA.w*.8,d*uRes.w*.55); vP=iA.xyz+v*q.y+s*q.x*w*1.5; vC=vec4(iC.rgb*iC.a*min(1.,iA.w*1.3/w),1.);`,
      ),
      FRAME +
        UTIL +
        `in vec2 vQ; in vec4 vC; in vec3 vP; out vec4 o; ${SOFT} void main(){ float r=length(vQ*vec2(1.,.92)); float g=exp(-r*r*3.6)*(1.-smoothstep(.75,1.,r)); o=vec4(vC.rgb*g*soft(.12),0.); }`,
    );
    this.pP = program(
      'smoke',
      quadVS(
        `vec3 V=normalize(iA.xyz-uCam.xyz); vec3 R=normalize(cross(V,vec3(0.,1.,0.))),U=cross(R,V); float c=cos(iB.x),s=sin(iB.x); vec2 k=vec2(q.x*c-q.y*s,q.x*s+q.y*c); vP=iA.xyz+(R*k.x+U*k.y)*iA.w; vC=iC; vS=iB.y;`,
      ),
      FRAME +
        UTIL +
        `in vec2 vQ; in vec4 vC; in vec3 vP; flat in float vS; uniform sampler2D uT; out vec4 o; ${SOFT} void main(){ float r=length(vQ); if(r>1.) discard; vec2 u=vQ*.23+vec2(vS*.37,vS*.71); float n=texture(uT,u+uCam.w*.006).r*.65+texture(uT,u*2.1-uCam.w*.011).r*.35; float a=smoothstep(1.,.15,r)*smoothstep(.30,.75,n+(.45-r*.4))*vC.a*soft(.7); a*=smoothstep(.3,2.2,distance(vP,uCam.xyz)); vec3 d=uFire.xyz-vP; float r2=dot(d,d); float under=.5+.5*(vQ.y<0.?1.:.4); vec3 c=uFireC.rgb*vec3(1.,.8,.62)*uFire.w/(r2+.8)*.030*under+uMoonC.rgb*.05*(.6+.4*n)+uSkyA.rgb*.6; o=vec4(c*a,a); }`,
    );
    const N = 128,
      d = new Uint8Array(N * N),
      w = (x, y, f) => {
        let s = 0;
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const a = x * f - i * f,
              b = y * f - j * f,
              wx = i ? x : 1 - x,
              wy = j ? y : 1 - y;
            s += noise2(a + 60, b + 60) * wx * wy;
          }
        return s;
      };
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N,
          v = y / N;
        let s = 0,
          a = 0.5;
        for (let f = 4; f < 70; f *= 2) {
          s += a * w(u, v, f);
          a *= 0.5;
        }
        d[y * N + x] = clamp((s - 0.28) * 2.2) * 255;
      }
    this.nt = tex2D(N, N, gl.R8, gl.RED, gl.UNSIGNED_BYTE, d, { mips: true, wrap: gl.REPEAT });
  }
  burst(n = 60, p = [0, 0.35, 0], v = 1) {
    for (let i = 0; i < n; i++) this.spark(p, v);
  }
  spark(p = null, k = 0) {
    if (this.sp.length >= this.maxSp * 1.7) return;
    const r = this.r,
      a = r() * TAU,
      R = Math.sqrt(r()) * 0.26;
    this.sp.push({
      x: (p ? p[0] : 0) + Math.sin(a) * R,
      y: (p ? p[1] : 0.25) + r() * 0.3,
      z: (p ? p[2] : 0) + Math.cos(a) * R,
      vx: (r() - 0.5) * (0.7 + k * 1.7),
      vy: 1.1 + r() * 1.9 + k * r() * 1.9,
      vz: (r() - 0.5) * (0.7 + k * 1.7),
      t: 0,
      l: 0.9 + r() * r() * 4.4,
      s: 0.0022 + r() * 0.0034,
      n: r() * 99,
    });
  }
  tick(dt, level, wind, time) {
    dt = Math.min(dt, 0.05);
    this.acc +=
      dt * (level < 0.05 ? 0 : (3 + 30 * level) * (0.25 + 1.5 * noise2(time * 0.9, 3.3) ** 2)) * (this.hi ? 1 : 0.6);
    while (this.acc > 1) {
      this.acc--;
      this.spark();
    }
    for (let i = this.sp.length - 1; i >= 0; i--) {
      const s = this.sp[i];
      s.t += dt;
      if (s.t > s.l) {
        this.sp[i] = this.sp[this.sp.length - 1];
        this.sp.pop();
        continue;
      }
      const f = s.y * 0.9,
        T = time * 0.8,
        up = 2.5 * Math.exp(-s.y * 0.22) * (1 - (0.55 * s.t) / s.l);
      const ax = (noise2(s.x * 1.4 + s.n, f - T) - 0.5) * 15,
        az = (noise2(s.z * 1.4 + s.n + 40, f - T) - 0.5) * 15;
      s.vx += (ax + (wind[0] * 0.8 - s.vx) * 1.1) * dt;
      s.vz += (az + (wind[1] * 0.8 - s.vz) * 1.1) * dt;
      s.vy += ((up - s.vy) * 2.2 + (noise2(s.n, T * 3 + f) - 0.5) * 6) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < 0.02) {
        s.y = 0.02;
        s.vy = 0;
      }
    }
    if ((this.puffT -= dt) < 0 && this.pu.length < 22) {
      this.puffT = 0.42;
      this.pu.push({
        x: (this.r() - 0.5) * 0.2,
        y: 1.25,
        z: (this.r() - 0.5) * 0.2,
        t: 0,
        l: 8 + this.r() * 3,
        r: this.r() * 6.3,
        vr: (this.r() - 0.5) * 0.3,
        s: this.r() * 9,
        k: 0.55 + 0.8 * clamp(1.1 - level) + 0.25,
      });
    }
    for (let i = this.pu.length - 1; i >= 0; i--) {
      const p = this.pu[i];
      p.t += dt;
      if (p.t > p.l) {
        this.pu.splice(i, 1);
        continue;
      }
      const u = p.t / p.l;
      p.y += (1.45 - 0.75 * u) * dt;
      p.x += (wind[0] * (0.25 + 0.8 * u) + (noise2(p.s, time * 0.3) - 0.5) * 0.5) * dt;
      p.z += (wind[1] * (0.25 + 0.8 * u) + (noise2(p.s + 9, time * 0.3) - 0.5) * 0.5) * dt;
      p.r += p.vr * dt;
    }
    for (const f of this.ff) {
      f.x += (noise2(f.s, time * 0.22) - 0.5) * dt * 0.9;
      f.z += (noise2(f.s + 30, time * 0.22) - 0.5) * dt * 0.9;
      f.y += (noise2(f.s + 60, time * 0.3) - 0.5) * dt * 0.5;
      f.y = clamp(f.y, 0.3, 2.6);
    }
  }
  put(n, a) {
    this.a.set(a, n * 12);
  }
  bind(first) {
    gl.bindVertexArray(this.va);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (let i = 0; i < 3; i++) {
      const l = ATTR.iA + i;
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, first * 48 + i * 16);
      gl.vertexAttribDivisor(l, 1);
    }
  }
  draw(depth, cam, time, floorAt) {
    let n = 0;
    const P = this.pu
      .slice()
      .sort(
        (a, b) =>
          Math.hypot(b.x - cam[0], b.y - cam[1], b.z - cam[2]) - Math.hypot(a.x - cam[0], a.y - cam[1], a.z - cam[2]),
      );
    for (const p of P) {
      const u = p.t / p.l;
      this.put(n++, [
        p.x,
        p.y,
        p.z,
        0.32 + 2.1 * Math.pow(u, 0.8),
        p.r,
        p.s,
        0,
        0,
        1,
        1,
        1,
        0.17 * p.k * Math.min(1, u * 7) * Math.pow(1 - u, 1.6),
      ]);
    }
    const nP = n;
    for (const s of this.sp) {
      const u = s.t / s.l,
        h = clamp(1.25 - u * 1.05),
        e = (0.75 + 0.25 * Math.sin(s.t * 31 + s.n)) * Math.min(1, s.t * 18),
        k = 0.0085;
      this.put(n++, [
        s.x,
        s.y,
        s.z,
        s.s * (1 - 0.4 * u),
        s.vx * k,
        s.vy * k,
        s.vz * k,
        0,
        1,
        0.16 + 0.42 * h,
        0.02 + 0.13 * h * h,
        62 * h * h * e,
      ]);
      if (n > this.cap - 60) break;
    }
    for (const f of this.ff) {
      const u = ((time + f.p) % f.per) / f.per,
        b = Math.pow(Math.max(0, Math.sin(clamp(u * 2.6) * Math.PI)), 1.5);
      if (b < 0.02 || Math.hypot(f.x, f.z) < 6.5) continue;
      const y = floorAt(f.x, f.z) + f.y;
      this.put(n++, [f.x, y, f.z, 0.01, 0, 0.01, 0, 0, 0.62, 1, 0.16, 5.5 * b]);
    }
    if (!n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.a.byteLength, gl.STREAM_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.a, 0, n * 12);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (nP) {
      this.pP.use().tex('uD', depth.t).tex('uT', this.nt.t);
      this.bind(0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nP);
    }
    if (n > nP) {
      this.pS.use().tex('uD', depth.t);
      this.bind(nP);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n - nP);
    }
    gl.disable(gl.BLEND);
  }
}
