// The renderer. Forward-lit HDR with real shadows from the fire and the moon.
import {
  gl,
  caps,
  initGL,
  program,
  buffer,
  vao,
  tex2D,
  loadTex,
  target,
  depthTex,
  bindTex,
  fullscreen,
  FSV,
  ATTR,
} from './gl.js';
import { m4, v3, clamp, lerp, smooth, damp, frustum, inFrustum, rng, noise2 } from './math.js';
import {
  FRAME,
  UTIL,
  LIGHT,
  MATS,
  PROP_VS,
  PROP_FS,
  LEAF_FS,
  TERR_VS,
  TERR_FS,
  SKIN_VS,
  SKIN_FS,
  DEPTH_FS,
} from './shaders.js';
import * as W from './world.js';
import { Fire } from './fire.js';
import { Sky, Lake, MOON } from './sky.js';
import { FX } from './fx.js';

const TIER = {
  hi: { q: 2, aa: 4, shF: 2048, shM: 2048, lamps: 8, occ: 40, px: 2.1e6, grid: 220, lod: 24, bloom: 6 },
  lo: { q: 1, aa: 0, shF: 1024, shM: 1024, lamps: 3, occ: 12, px: 0.95e6, grid: 150, lod: 13, bloom: 5 },
};
const f16 = (() => {
  const f = new Float32Array(1),
    i = new Uint32Array(f.buffer);
  return v => {
    f[0] = v;
    const x = i[0],
      s = (x >> 16) & 0x8000,
      e = ((x >> 23) & 255) - 112,
      m = x & 0x7fffff;
    if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >> (14 - e));
    if (e >= 31) return s | 0x7c00;
    return s | (e << 10) | (m >> 13);
  };
})();

async function texArray(urls, size, srgb) {
  const bm = await Promise.all(
    urls.map(async u => {
      const r = await fetch(u);
      if (!r.ok) throw new Error(u + ' ' + r.status);
      return createImageBitmap(await r.blob(), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
        resizeWidth: size,
        resizeHeight: size,
        resizeQuality: 'high',
      });
    }),
  );
  const T = gl.TEXTURE_2D_ARRAY,
    t = gl.createTexture();
  bindTex(14, T, t);
  gl.activeTexture(gl.TEXTURE14);
  gl.bindTexture(T, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texStorage3D(T, Math.log2(size) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, urls.length);
  bm.forEach((b, i) => {
    gl.texSubImage3D(T, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
    b.close?.();
  });
  gl.generateMipmap(T);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT);
  if (caps.anisoExt)
    gl.texParameterf(T, caps.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(size > 1024 ? 8 : 4, caps.aniso));
  return { t, target: T };
}

/** plant cards share the prop vertex format */
class CardMesh {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  strip(pts, wdir, w, cell, nrm, tint, occ0) {
    // pts: spine from base to tip
    const [cx, cy, cw, ch] = cell,
      k = pts.length,
      b = this.n;
    pts.forEach((p, i) => {
      const f = i / (k - 1);
      for (const s of [-1, 1]) {
        this.v.push([
          p[0] + wdir[0] * w * s * 0.5,
          p[1] + wdir[1] * w * s * 0.5,
          p[2] + wdir[2] * w * s * 0.5,
          ...nrm(p, f),
          cx + cw * (0.5 + s * 0.49),
          cy + ch * (0.985 - 0.97 * f),
          tint,
          lerp(occ0, 1, Math.min(1, f * 1.6)),
        ]);
        this.n++;
      }
      if (i) {
        const a = b + i * 2;
        this.i.push(a - 2, a - 1, a + 1, a - 2, a + 1, a);
      }
    });
  }
  pack() {
    const b = new ArrayBuffer(this.n * 24),
      d = new DataView(b);
    this.v.forEach((v, i) => {
      const o = i * 24;
      d.setFloat32(o, v[0], true);
      d.setFloat32(o + 4, v[1], true);
      d.setFloat32(o + 8, v[2], true);
      const l = Math.hypot(v[3], v[4], v[5]) || 1;
      for (let k = 0; k < 3; k++) d.setInt8(o + 12 + k, Math.round((v[3 + k] / l) * 127));
      d.setUint8(o + 15, 16);
      d.setUint16(o + 16, f16(v[6]), true);
      d.setUint16(o + 18, f16(v[7]), true);
      for (let k = 0; k < 3; k++) d.setUint8(o + 20 + k, clamp(v[8][k]) * 255);
      d.setUint8(o + 23, clamp(v[9]) * 255);
    });
    return { v: b, i: new Uint16Array(this.i) };
  }
}
function plantMeshes() {
  const r = rng(77),
    out = [],
    C = {
      fern: [0, 0.5, 0.25, 0.25],
      fernB: [0.25, 0.5, 0.25, 0.25],
      g: [0.5, 0.5, 0.25, 0.25],
      gd: [0.75, 0.5, 0.25, 0.25],
      gs: [0, 0.75, 0.25, 0.25],
      sh: [0.25, 0.75, 0.25, 0.25],
    };
  const fern = cell => {
    const m = new CardMesh();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996 + r() * 0.3,
        d = [Math.sin(a), 0, Math.cos(a)],
        s = [Math.cos(a), 0, -Math.sin(a)],
        L = 0.8 + r() * 0.35,
        up = 1.15 - (i % 3) * 0.22,
        P = [];
      let x = 0,
        y = 0,
        e = up;
      for (let k = 0; k <= 5; k++) {
        P.push([d[0] * x, y, d[2] * x]);
        x += (Math.cos(e) * L) / 5;
        y += (Math.sin(e) * L) / 5;
        e -= 0.34 + r() * 0.06;
      }
      m.strip(P, s, L * 0.95, cell, (p, f) => [d[0] * f * 0.5, 1, d[2] * f * 0.5], [1, 1, 1], 0.25);
    }
    return m.pack();
  };
  const tuft = (cell, n, w, h, lean) => {
    const m = new CardMesh();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI + r() * 0.3,
        s = [Math.cos(a), 0, -Math.sin(a)],
        o = [(r() - 0.5) * 0.12, (r() - 0.5) * 0.12],
        d = [Math.sin(a) * (r() - 0.5) * lean, Math.cos(a) * (r() - 0.5) * lean];
      m.strip(
        [0, 0.5, 1].map(f => [o[0] + d[0] * f * f, f * h, o[1] + d[1] * f * f]),
        s,
        w,
        cell,
        (p, f) => [p[0] * 0.8, 1, p[2] * 0.8],
        [1, 1, 1],
        0.25,
      );
    }
    return m.pack();
  };
  out.push(
    fern(C.fern),
    fern(C.fernB),
    tuft(C.g, 3, 1.1, 1, 0.5),
    tuft(C.gd, 3, 1.1, 1, 0.5),
    tuft(C.gs, 3, 1.1, 1, 0.3),
    tuft(C.sh, 4, 1.15, 1.1, 0.3),
  );
  return out;
}

export class Engine {
  static async create(canvas, tier, onProgress = () => {}) {
    if (!initGL(canvas)) throw new Error('nogl');
    const E = new Engine();
    E.canvas = canvas;
    E.tier = tier;
    E.T = TIER[tier];
    E.hi = tier === 'hi';
    E.time = 0;
    E.scale = 1;
    E.frames = 0;
    E.ms = 16;
    E.expo = 1;
    E.people = [];
    if (!caps.halfRT) throw new Error('nohdr');
    await E.load(onProgress);
    return E;
  }
  async load(prog) {
    const t = this.tier,
      base = 'assets/',
      L = ['bark', 'wood', 'endgrain', 'rock', 'char', 'cloth'],
      G = ['floor', 'dirt', 'shore'];
    let done = 0;
    const step = async p => {
      const v = await p;
      prog(++done / 8);
      return v;
    };
    const [ab, mc, mn, gc, gn, fc, fn] = await Promise.all([
      step(
        fetch(base + 'mesh/camp.bin').then(r => {
          if (!r.ok) throw new Error('camp.bin ' + r.status);
          return r.arrayBuffer();
        }),
      ),
      step(
        texArray(
          L.map(n => `${base}tex/${n}_c_${t}.webp`),
          this.hi ? 1024 : 512,
          true,
        ),
      ),
      step(
        texArray(
          L.map(n => `${base}tex/${n}_n_${t}.jpg`),
          this.hi ? 1024 : 512,
          false,
        ),
      ),
      step(
        texArray(
          G.map(n => `${base}tex/${n}_c_${t}.webp`),
          this.hi ? 2048 : 1024,
          true,
        ),
      ),
      step(
        texArray(
          G.map(n => `${base}tex/${n}_n_${t}.jpg`),
          this.hi ? 1024 : 512,
          false,
        ),
      ),
      step(loadTex(`${base}tex/foliage_c_${t}.webp`, { srgb: true, wrap: gl.CLAMP_TO_EDGE, aniso: 8 })),
      step(loadTex(`${base}tex/foliage_n_${t}.jpg`, { wrap: gl.CLAMP_TO_EDGE, aniso: 4 })),
    ]);
    Object.assign(this, { mc, mn, gc, gn, fc, fn });
    this.meshes(ab);
    this.terrain();
    this.programs();
    this.targetsFixed();
    this.fire = new Fire(this.hi);
    this.sky = new Sky(this.hi);
    this.lake = new Lake(W.WL, (x, z) => W.ground(x, z), [-70, -92, 70, -10], this.hi);
    this.fx = new FX(this.hi);
    this.place();
    prog(1);
  }
  meshes(ab) {
    const dv = new DataView(ab),
      n = dv.getUint32(4, true),
      H = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, n))),
      b0 = 8 + n;
    const cards = plantMeshes();
    this.M = {};
    const extra = cards.reduce((s, c) => s + c.v.byteLength, 0),
      VB = new Uint8Array(ab.byteLength - b0 + extra);
    VB.set(new Uint8Array(ab, b0));
    let vo = ab.byteLength - b0;
    const I = [];
    let io = 0;
    const add = (name, vOff, nv, idx, two, lo, hi) => {
      const mat = i => VB[vOff + i * 24 + 15],
        solid = [],
        leaf = [];
      for (let i = 0; i < idx.length; i += 3) (mat(idx[i]) === 16 ? leaf : solid).push(idx[i], idx[i + 1], idx[i + 2]);
      const R = Math.max(...lo.map(Math.abs), ...hi.map(Math.abs));
      this.M[name] = {
        n: name,
        vo: vOff,
        two,
        lo,
        hi,
        r: Math.hypot((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2),
        cy: (lo[1] + hi[1]) / 2,
        R,
        s: [io, solid.length],
        l: [io + solid.length * 2, leaf.length],
      };
      I.push(...solid, ...leaf);
      io += idx.length * 2;
    };
    for (const h of H)
      add(h.n, h.vo, h.nv, new Uint16Array(ab.slice(b0 + h.io, b0 + h.io + h.ni * 2)), !!h.two, h.lo, h.hi);
    cards.forEach((c, i) => {
      VB.set(new Uint8Array(c.v), vo);
      add('plant' + i, vo, c.v.byteLength / 24, c.i, true, [-0.9, 0, -0.9], [0.9, 1.1, 0.9]);
      vo += c.v.byteLength;
    });
    this.vb = buffer(VB);
    this.ib = buffer(new Uint16Array(I), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    this.cap = 9000;
    this.inst = new Float32Array(this.cap * 16);
    this.ibuf = gl.createBuffer();
    for (const k in this.M) {
      const m = this.M[k],
        v = m.vo;
      m.v = vao(
        [
          { loc: 0, buf: this.vb, size: 3, type: gl.FLOAT, stride: 24, off: v },
          { loc: ATTR.aUV, buf: this.vb, size: 2, type: gl.HALF_FLOAT, stride: 24, off: v + 16 },
          { loc: ATTR.aCol, buf: this.vb, size: 4, type: gl.UNSIGNED_BYTE, norm: true, stride: 24, off: v + 20 },
        ],
        this.ib,
      );
      gl.bindVertexArray(m.v);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.BYTE, false, 24, v + 12);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(ATTR.iA + i);
        gl.vertexAttribDivisor(ATTR.iA + i, 1);
      }
      gl.bindVertexArray(null);
    }
  }
  terrain() {
    const N = this.T.grid,
      S = 92,
      w = u => S * (0.115 * u + 0.885 * u * u * u),
      V = new Float32Array((N + 1) * (N + 1) * 6),
      I = new Uint16Array(N * N * 6);
    let k = 0;
    const X = [...Array(N + 1)].map((_, i) => w((i / N) * 2 - 1)),
      Hh = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) Hh[j * (N + 1) + i] = W.ground(X[i], X[j]);
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const e = Math.max(0.12, Math.hypot(X[i], X[j]) * 0.012),
          x = X[i],
          z = X[j],
          hx = W.ground(x + e, z) - W.ground(x - e, z),
          hz = W.ground(x, z + e) - W.ground(x, z - e),
          l = Math.hypot(hx, 2 * e, hz);
        V.set([x, Hh[j * (N + 1) + i], z, -hx / l, (2 * e) / l, -hz / l], k);
        k += 6;
      }
    k = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i,
          b = a + N + 1;
        I[k++] = a;
        I[k++] = b;
        I[k++] = a + 1;
        I[k++] = a + 1;
        I[k++] = b;
        I[k++] = b + 1;
      }
    const vb = buffer(V);
    this.tv = vao(
      [
        { loc: 0, buf: vb, size: 3, type: gl.FLOAT, stride: 24 },
        { loc: 1, buf: vb, size: 3, type: gl.FLOAT, stride: 24, off: 12 },
      ],
      buffer(I, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER),
    );
    this.tn = I.length;
    const Z = this.hi ? 512 : 320,
      R = 30,
      d = new Uint8Array(Z * Z * 4);
    for (let y = 0; y < Z; y++)
      for (let x = 0; x < Z; x++) {
        const s = W.splat(((x + 0.5) / Z) * 2 * R - R, ((y + 0.5) / Z) * 2 * R - R),
          o = (y * Z + x) * 4;
        for (let c = 0; c < 4; c++) d[o + c] = clamp(s[c]) * 255;
      }
    this.splat = tex2D(Z, Z, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, d, { mips: true });
    this.splatR = [-R, -R, 1 / (2 * R), 1 / (2 * R)];
  }
  programs() {
    const D = { QUALITY: this.T.q, A2C: this.T.aa > 0 },
      S = { ...D, SHADOW: true },
      SM = 'uniform mat4 uSM;\n',
      C = FRAME + UTIL + LIGHT;
    this.P = {
      prop: program('prop', FRAME + PROP_VS, C + MATS + PROP_FS, D),
      leaf: program('leaf', FRAME + PROP_VS, C + LEAF_FS, { ...D, WIND: true }),
      plant: program('plant', FRAME + PROP_VS, C + LEAF_FS, { ...D, WIND: true, PLANT: true }),
      trunk: program('trunk', FRAME + PROP_VS, C + MATS + PROP_FS, { ...D, WIND: true }),
      propS: program('propS', FRAME + SM + PROP_VS, DEPTH_FS, S),
      leafS: program(
        'leafS',
        FRAME + SM + PROP_VS,
        UTIL + 'uniform sampler2D uFolC; in vec2 vUV; in vec3 vP; void main(){ if(texture(uFolC,vUV).a<.42) discard; }',
        { ...S, WIND: true },
      ),
      terr: program('terrain', FRAME + UTIL + TERR_VS, C + TERR_FS, D),
      skin: program(
        'skin',
        FRAME + SKIN_VS,
        C + SKIN_FS.replace('in vec3 vP;', 'layout(std140) uniform Bones { vec4 uB[162]; vec4 uTint; };\nin vec3 vP;'),
        D,
      ),
      hair: program(
        'hair',
        FRAME + SKIN_VS,
        C + SKIN_FS.replace('in vec3 vP;', 'layout(std140) uniform Bones { vec4 uB[162]; vec4 uTint; };\nin vec3 vP;'),
        { ...D, HAIR: true },
      ),
      skinS: program('skinS', FRAME + SM + SKIN_VS, DEPTH_FS, S),
      hairS: program('hairS', FRAME + SM + SKIN_VS, UTIL + SKIN_FS, { ...S, HAIR: true }),
      down: program(
        'down',
        FSV,
        `in vec2 vUV; uniform sampler2D uT; uniform vec4 uE; out vec4 o; vec3 s(vec2 d){ vec3 c=texture(uT,vUV+d*uE.xy).rgb; return min(c,vec3(uE.w)); } void main(){ vec3 a=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); vec3 b=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)); vec3 c=s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)); vec3 r=a*.125+b*.03125+c*.0625+s(vec2(0))*.125; if(uE.z>0.){ float l=max(r.r,max(r.g,r.b)); r*=l/(l+uE.z); } o=vec4(r,1.); }`,
      ),
      up: program(
        'up',
        FSV,
        `in vec2 vUV; uniform sampler2D uT; uniform vec4 uE; out vec4 o; vec3 s(vec2 d){ return texture(uT,vUV+d*uE.xy).rgb; } void main(){ vec3 r=s(vec2(0))*.25+(s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1))+s(vec2(0,1)))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.0625; o=vec4(r*uE.z,1.); }`,
      ),
      final: program(
        'final',
        FSV,
        C.replace(LIGHT, '') +
          `in vec2 vUV; uniform sampler2D uH,uBl,uD; uniform vec4 uP,uHz; out vec4 o;
        vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
        vec3 T(vec2 u){ return texture(uH,u).rgb; } float L(vec3 c){ float l=dot(c,vec3(.3,.6,.1))*uSkyA.w; return l/(l+.35); }
        void main(){ vec2 uv=vUV; 
          if(uHz.z>0.){ vec2 q=(uv-uHz.xy)/uHz.zw; float m=smoothstep(1.,.2,abs(q.x))*smoothstep(-.1,.25,q.y)*smoothstep(1.5,.35,q.y); if(m>0.) uv+=vec2(vn(vec2(q.x*7.,q.y*5.-TIME*3.2))-.5,vn(vec2(q.x*6.+9.,q.y*5.-TIME*2.7))-.5)*m*uHz.zw*.018; }
          vec3 c=T(uv);
        #ifndef A2C
          { vec2 e=uRes.zw; float m=L(c),n=L(T(uv+vec2(0.,-e.y))),s=L(T(uv+vec2(0.,e.y))),w=L(T(uv+vec2(-e.x,0.))),a=L(T(uv+vec2(e.x,0.))); float hi=max(m,max(max(n,s),max(w,a))),lo=min(m,min(min(n,s),min(w,a))); if(hi-lo>max(.018,hi*.11)){ vec2 d=vec2(-(n-s),w-a); vec2 g=abs(n+s-2.*m)>abs(w+a-2.*m)?vec2(0.,(abs(n-m)>abs(s-m)?-1.:1.)*e.y):vec2((abs(w-m)>abs(a-m)?-1.:1.)*e.x,0.); vec2 t=normalize(abs(g.x)>0.?vec2(0.,1.):vec2(1.,0.))*e; float b=sat(abs((n+s+w+a)*.25-m)/(hi-lo+1e-4)); b=smoothstep(0.,1.,b)*.75; c=mix(c,(T(uv+g*.5+t)+T(uv+g*.5-t))*.5,b); } }
        #endif
          float z=texture(uD,uv).r; vec4 w=uIVP*vec4(uv*2.-1.,z*2.-1.,1.); vec3 rd=w.xyz/w.w-uCam.xyz; float d=length(rd); rd/=d; d=min(d,55.); vec3 q=uFire.xyz+vec3(0.,.25,0.)-uCam.xyz; float t0=dot(q,rd),h=sqrt(max(dot(q,q)-t0*t0,.0)+.10); float sc=(atan((d-t0)/h)+atan(t0/h))/h; c+=uFireC.rgb*vec3(1.,.82,.62)*uFire.w*uFog.y*sc;
          int nl=int(uN.x); for(int i=0;i<nl;i++){ if(uLampD[i].w>-1.) continue; vec3 l=uLampP[i].xyz-uCam.xyz; float a=dot(l,rd),b=sqrt(max(dot(l,l)-a*a,0.)+.02); c+=uLampC[i].rgb*uFog.y*.8*(atan((d-a)/b)+atan(a/b))/b; }
          c+=texture(uBl,uv).rgb*uP.x; c*=uSkyA.w; float l=dot(c,vec3(.2,.7,.1)); c=mix(c,l*vec3(.62,.80,1.22),.42*exp(-l*30.)); 
          vec2 v=(vUV-.5)*vec2(1.,.86); float vg=1.-dot(v,v)*uP.y; c*=vg*vg; c=aces(c*1.55); c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.18); float g=ign(gl_FragCoord.xy+vec2(uP.z*37.,uP.z*17.))-.5; float lu=dot(c,vec3(.3,.6,.1)); c+=g*(.012+.020*(1.-lu))*.75; o=vec4(c*uP.w,1.); }`,
        { A2C: this.T.aa > 0 },
      ),
    };
  }
  targetsFixed() {
    this.ubo = gl.createBuffer();
    this.fd = new Float32Array(432);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, 1728, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    this.shF = depthTex(this.T.shF, this.T.shF, { compare: true, ifmt: gl.DEPTH_COMPONENT24 });
    this.shM = depthTex(this.T.shM, this.T.shM, { compare: true, ifmt: gl.DEPTH_COMPONENT24 });
    this.shMs = depthTex(this.T.shM, this.T.shM, { compare: true, ifmt: gl.DEPTH_COMPONENT24 });
    this.moonC = [1e9, 0];
    const a = v3.norm(v3.cross([0, 1, 0], MOON));
    this.moonV = null;
  }
  resize(force) {
    const c = this.canvas,
      cw = c.clientWidth || innerWidth,
      ch = c.clientHeight || innerHeight,
      dpr = Math.min(devicePixelRatio || 1, 3);
    let s = Math.min(dpr, Math.sqrt(this.T.px / (cw * ch))) * this.scale;
    const w = Math.max(160, Math.round((cw * s) / 2) * 2),
      h = Math.max(160, Math.round((ch * s) / 2) * 2);
    if (!force && w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    c.width = w;
    c.height = h;
    for (const t of [this.hdr, this.dep, this.scr, ...(this.bl || [])]) t?.free();
    if (this.ms) {
      gl.deleteFramebuffer(this.ms.f);
      gl.deleteRenderbuffer(this.ms.c);
      gl.deleteRenderbuffer(this.ms.d);
      this.ms = null;
    }
    this.dep = depthTex(w, h, { ifmt: gl.DEPTH_COMPONENT24 });
    this.hdr = target(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, { depth: this.T.aa ? null : this.dep });
    if (this.T.aa && caps.msaa >= 2) {
      const f = gl.createFramebuffer(),
        cb = gl.createRenderbuffer(),
        db = gl.createRenderbuffer(),
        n = Math.min(this.T.aa, caps.msaa);
      gl.bindRenderbuffer(gl.RENDERBUFFER, cb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, db);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, cb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, db);
      this.ms = { f, c: cb, d: db };
    }
    this.bl = [];
    let bw = w >> 1,
      bh = h >> 1;
    for (let i = 0; i < this.T.bloom && Math.min(bw, bh) > 3; i++) {
      this.bl.push(target(bw, bh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT));
      bw = Math.max(2, bw >> 1);
      bh = Math.max(2, bh >> 1);
    }
  }
  // ------------------------------------------------------------ static world -> instance records
  rec(m, t = [1, 1, 1, 0]) {
    return new Float32Array([
      m[0],
      m[4],
      m[8],
      m[12],
      m[1],
      m[5],
      m[9],
      m[13],
      m[2],
      m[6],
      m[10],
      m[14],
      t[0],
      t[1],
      t[2],
      t[3],
    ]);
  }
  place() {
    const r = rng(4);
    this.st = [];
    const add = (n, m, t, o = {}) => {
      const M = this.M[n],
        s = Math.hypot(m[0], m[1], m[2]);
      const c = m4.pt(m, [0, M.cy, 0]);
      this.st.push({ n, d: this.rec(m, t), c, r: M.r * s * 1.05, R: Math.hypot(c[0], c[2]), ...o });
    };
    for (const p of W.PROPS) {
      let m;
      if (p.lean) {
        m = m4.mul(
          m4.trs(
            [p.x, p.y + (p.n === 'guitar' ? 0.33 : 0.17), p.z],
            Math.atan2(W.CRATE.x - p.x, W.CRATE.z - p.z) + Math.PI,
          ),
          m4.fromTQ([0, 0, 0], [Math.sin(-0.13), 0, 0, Math.cos(-0.13)]),
        );
      } else m = m4.trs([p.x, p.y, p.z], p.yaw, p.s || 1);
      add(p.n, m, [...(p.tint || [1, 1, 1]), p.glow ? p.glow * 0.02 : p.n === 'lantern' ? 1 : 0], { prop: p });
    }
    for (const p of W.ROCKS) add(p.n, m4.trs([p.x, p.y, p.z], p.yaw, p.s), [0.95, 0.97, 0.92, 0]);
    this.trees = W.TREES.map(t => {
      const m = m4.trs([t.x, t.y, t.z], t.yaw, t.s),
        k = 0.86 + r() * 0.26,
        M = this.M[t.n];
      return {
        n: t.n,
        d: this.rec(m, [k * (0.94 + r() * 0.1), k, k * (0.92 + r() * 0.1), 0]),
        x: t.x,
        z: t.z,
        y: t.y + M.cy * t.s,
        r: M.r * t.s,
        R: Math.hypot(t.x, t.z),
      };
    });
    const ch = new Map();
    for (const p of W.PLANTS) {
      const k = Math.floor(p.x / 8) + ',' + Math.floor(p.z / 8);
      if (!ch.has(k)) ch.set(k, { x: 0, y: 0, z: 0, n: 0, k: [[], [], [], [], [], []] });
      const c = ch.get(k);
      c.x += p.x;
      c.y += p.y;
      c.z += p.z;
      c.n++;
      const b = 0.75 + p.r * 0.45;
      c.k[p.k].push(...this.rec(m4.trs([p.x, p.y, p.z], p.yaw, p.s), [b, b * (0.95 + p.r * 0.08), b * 0.92, 0]));
    }
    this.chunks = [...ch.values()].map(c => ({
      x: c.x / c.n,
      y: c.y / c.n + 0.4,
      z: c.z / c.n,
      r: 6.6,
      k: c.k.map(a => new Float32Array(a)),
    }));
    // what the fire throws shadows of
    this.fireCast = [];
    for (const s of this.st)
      if ((s.R < 13 && s.R > 0.75 && !['dock', 'mug'].includes(s.n)) || s.n.startsWith('stone'))
        this.fireCast.push({ n: s.n, d: s.d, x: s.c[0], z: s.c[2], r: s.r });
    for (const t of this.trees)
      if (t.R < 19)
        this.fireCast.push({
          n: t.n === 'young' ? 'young' : t.n + (t.R < 12.5 && this.hi ? '' : '_lo'),
          d: t.d,
          x: t.x,
          z: t.z,
          r: t.n === 'young' ? 1.4 : 3,
        });
    // ember bed and burnt-down logs; live fuel is added by the game
    this.coals = [];
    for (let i = 0; i < (this.hi ? 120 : 70); i++) {
      const a = r() * 6.2832,
        R = Math.sqrt(r()) * 0.4,
        s = 0.014 + r() * 0.026,
        x = Math.sin(a) * R,
        z = Math.cos(a) * R;
      const q = m4.trs([x, W.ground(x, z) + 0.012 + (1 - R / 0.42) * 0.05 * r(), z], r() * 6.28, [s, s * 0.7, s]);
      this.coals.push({ m: q, h: 0.35 + r() * 0.9 * (1 - R * 1.4) });
    }
  }
  /** the wood on the fire. logs: [{k: mesh, s: slot, b: burnt 0..1}] */
  fuel(logs) {
    const out = [],
      up = [0, 1, 0];
    for (const g of logs) {
      const b = clamp(g.b),
        i = g.s,
        a = i * 2.39996 + 0.4;
      let p, q;
      if (i < 2) {
        const o = i ? 0.13 : -0.13,
          t = 0.5 + i * 0.35;
        p = [Math.sin(t) * 0.3 + Math.cos(t) * o, 0.055, Math.cos(t) * 0.3 - Math.sin(t) * o];
        q = [-Math.sin(t) * 0.3 + Math.cos(t) * o, 0.06 + i * 0.02, -Math.cos(t) * 0.3 - Math.sin(t) * o];
      } else {
        const h = lerp(0.47, 0.17, smooth(0.35, 1, b)) + (i % 3) * 0.03;
        p = [Math.sin(a) * 0.33, 0.03, Math.cos(a) * 0.33];
        q = [-Math.sin(a) * 0.07, h, -Math.cos(a) * 0.07];
      }
      const d = v3.sub(q, p),
        L = v3.len(d),
        x = v3.mul(d, 1 / L),
        z = v3.norm(v3.cross(x, up)),
        y = v3.cross(z, x),
        r = 1.0 - 0.34 * b,
        M = this.M[g.k],
        k = (L / (M.hi[0] - M.lo[0])) * 1.12,
        m = new Float32Array(16);
      const c = v3.lerp(p, q, 0.5);
      m.set([
        x[0] * k,
        x[1] * k,
        x[2] * k,
        0,
        y[0] * r,
        y[1] * r,
        y[2] * r,
        0,
        z[0] * r,
        z[1] * r,
        z[2] * r,
        0,
        c[0],
        c[1] - 0.03 + (g.drop || 0),
        c[2],
        1,
      ]);
      out.push({ n: g.k, m, t: [1, 1, 1, g.k === 'char0' ? 0.55 + 0.5 * b : Math.max(0.02, b)] });
    }
    return out;
  }
  // ------------------------------------------------------------ per-frame instance stream
  begin() {
    this.ni = 0;
  }
  push(rec) {
    if (this.ni < this.cap) {
      this.inst.set(rec, this.ni * 16);
      this.ni++;
    }
  }
  pushM(m, t) {
    const a = this.inst,
      o = this.ni * 16;
    if (this.ni >= this.cap) return;
    a[o] = m[0];
    a[o + 1] = m[4];
    a[o + 2] = m[8];
    a[o + 3] = m[12];
    a[o + 4] = m[1];
    a[o + 5] = m[5];
    a[o + 6] = m[9];
    a[o + 7] = m[13];
    a[o + 8] = m[2];
    a[o + 9] = m[6];
    a[o + 10] = m[10];
    a[o + 11] = m[14];
    a[o + 12] = t[0];
    a[o + 13] = t[1];
    a[o + 14] = t[2];
    a[o + 15] = t[3];
    this.ni++;
  }
  drawInst(mesh, leaf, start, count) {
    const p = leaf ? mesh.l : mesh.s;
    if (!p[1] || !count) return;
    gl.bindVertexArray(mesh.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    for (let i = 0; i < 4; i++) gl.vertexAttribPointer(ATTR.iA + i, 4, gl.FLOAT, false, 64, start * 64 + i * 16);
    gl.drawElementsInstanced(gl.TRIANGLES, p[1], gl.UNSIGNED_SHORT, p[0], count);
    this.dc++;
    this.tris += (p[1] / 3) * count;
  }
  group(list, key) {
    const g = new Map();
    for (const o of list) {
      const k = key ? key(o) : o.n;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(o);
    }
    const out = [];
    for (const [n, a] of g) {
      const s = this.ni;
      for (const o of a) o.m ? this.pushM(o.m, o.t || [1, 1, 1, 0]) : this.push(o.d);
      out.push([this.M[n], s, this.ni - s]);
    }
    return out;
  }
  // ------------------------------------------------------------ frame
  /** view:{eye,at,fov,roll} S:{people,items,lamps,level,wind,fade,occ} */
  render(dt, view, S) {
    this.eye = view.eye;
    this.time += dt;
    this.dc = 0;
    this.tris = 0;
    this.resize();
    const F = this.fd,
      T = this.T,
      asp = this.w / this.h,
      eye = view.eye,
      t = this.time;
    const wind = S.wind || [0.5 + 0.35 * Math.sin(t * 0.13), 0.3 * Math.sin(t * 0.09 + 1)];
    this.fire.step(Math.min(dt, 0.05), S.level, wind[0] * 0.22 + (noise2(t * 0.5, 7) - 0.5) * 0.8);
    this.lake.tick(dt);
    this.sky.tick(dt);
    this.fx.tick(dt, S.level, wind, t);
    const P = m4.persp(view.fov, asp, 0.06, 260),
      V = m4.look(eye, view.at),
      VP = m4.mul(P, V),
      IVP = m4.inv(VP),
      fp = [this.fire.lx, 0.1 + this.fire.ly, this.fire.lz],
      glow = this.fire.glow;
    F.set(VP, 0);
    F.set(V, 16);
    F.set(IVP, 32);
    // moon frustum follows the viewer in 4 m steps
    const mx = Math.round(eye[0] / 4) * 4,
      mz = Math.round(eye[2] / 4) * 4,
      mc = [mx, 0, mz],
      Mv = m4.look(v3.mad(mc, MOON, 60), mc),
      Mm = m4.mul(m4.ortho(-23, 23, -23, 23, 1, 130), Mv);
    F.set(Mm, 48);
    const FM = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].map(d => m4.mul(m4.perspTan(1.06, 1.35, 0.35, 40), m4.look(fp, [fp[0] + d[0], fp[1], fp[2] + d[1]])));
    FM.forEach((m, i) => F.set(m, 64 + i * 16));
    // eyes get used to the dark: brighter the further you are from the fire, more so with your back to it
    const dF = Math.hypot(eye[0], eye[2]),
      vd = v3.norm(v3.sub(view.at, eye)),
      back = smooth(0.45, -0.35, -(vd[0] * eye[0] + vd[2] * eye[2]) / (dF * Math.hypot(vd[0], vd[2]) + 1e-4)),
      far = smooth(4.5, 15, dF);
    this.expo = damp(
      this.expo,
      lerp(1, 3.1, clamp(far * (0.45 + 0.55 * back) + 0.3 * back * smooth(3.5, 7, dF))) *
        lerp(1.7, 1, clamp(S.level * 1.4)),
      1.2,
      dt,
    );
    const U = (i, a, b, c, d) => {
      F[128 + i * 4] = a;
      F[129 + i * 4] = b;
      F[130 + i * 4] = c;
      F[131 + i * 4] = d;
    };
    U(0, eye[0], eye[1], eye[2], t);
    U(1, this.w, this.h, 1 / this.w, 1 / this.h);
    U(2, fp[0], fp[1], fp[2], 52 * glow);
    U(3, 1, 0.485, 0.165, 0.55 + 0.6 * clamp(S.level));
    U(4, MOON[0], MOON[1], MOON[2], this.moonSh ?? 0.96);
    U(5, 0.56, 0.74, 1.1, 1 / T.shM);
    U(6, 0.02, 0.031, 0.06, this.expo);
    U(7, 0.01, 0.0122, 0.015, W.WL);
    U(8, 0.012, 0.0003, 0.16, 1.9);
    const wl = Math.hypot(...wind) || 1;
    U(9, wind[0] / wl, wind[1] / wl, clamp(wl, 0.2, 2), t);
    U(10, 1 / T.shF, this.hi ? 2.4 : 1.7, 0.02, glow > 0.01 ? 1 : 0);
    const lamps = (S.lamps || [])
      .map(l => ({ ...l, k: (l.dir ? 60 : l.i * 10) / (v3.dist(l.p, eye) + 2) }))
      .sort((a, b) => b.k - a.k)
      .slice(0, T.lamps);
    lamps.forEach((l, i) => {
      F.set([...l.p, l.r || 9], 176 + i * 4);
      F.set([l.c[0] * l.i, l.c[1] * l.i, l.c[2] * l.i, 0], 208 + i * 4);
      F.set(l.dir ? [...l.dir, l.cos] : [0, -1, 0, -2], 240 + i * 4);
    });
    const occ = (S.occ || []).slice(0, T.occ);
    occ.forEach((o, i) => F.set(o, 272 + i * 4));
    U(11, lamps.length, occ.length, T.q, clamp(this.bed ?? 1, 0, 1.3));
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, F);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    // ---- gather
    this.begin();
    const fr = frustum(VP),
      vis = (x, y, z, r) => inFrustum(fr, x, y, z, r);
    const items = [
      ...(S.items || []),
      ...this.fuel(
        S.logs || [
          { k: 'char0', s: 0, b: 0.8 },
          { k: 'char0', s: 1, b: 0.6 },
          { k: 'split0', s: 2, b: 0.55 },
          { k: 'round0', s: 3, b: 0.42 },
          { k: 'split1', s: 4, b: 0.3 },
          { k: 'split2', s: 5, b: 0.7 },
        ],
      ),
    ];
    const solid = this.st.filter(
      s => s.hide !== true && vis(...s.c, s.r) && (s.R < 16 || Math.hypot(s.c[0] - eye[0], s.c[2] - eye[2]) < 60),
    );
    const L1 = this.group([
      ...solid,
      ...items.filter(i => {
        const M = this.M[i.n];
        return vis(i.m[12], i.m[13], i.m[14], M.R + 0.2);
      }),
      ...this.coals.map(c => ({ n: 'coal', m: c.m, t: [1, 1, 1, c.h] })),
    ]);
    const Lt = this.group(
      this.trees.filter(o => vis(o.x, o.y, o.z, o.r)),
      o => o.n + (Math.hypot(o.x - eye[0], o.z - eye[2]) > T.lod ? '_lo' : ''),
    );
    const Lp = [];
    const vc = this.chunks.filter(c => {
      const d = Math.hypot(c.x - eye[0], c.z - eye[2]);
      c.q = d;
      return d < (this.hi ? 46 : 30) && vis(c.x, c.y, c.z, c.r);
    });
    for (let k = 0; k < 6; k++) {
      const s = this.ni;
      for (const c of vc) {
        if (k > 1 && k < 5 && c.q > (this.hi ? 30 : 19)) continue;
        const a = c.k[k];
        if (this.ni + a.length / 16 > this.cap) break;
        this.inst.set(a, this.ni * 16);
        this.ni += a.length / 16;
      }
      if (this.ni > s) Lp.push([this.M['plant' + k], s, this.ni - s]);
    }
    const castD = items.filter(i => i.cast && Math.hypot(i.m[12], i.m[14]) < 13 && Math.hypot(i.m[12], i.m[14]) > 0.8),
      Lf = [0, 1, 2, 3].map(f => {
        const ax = f < 2,
          sg = f & 1 ? -1 : 1,
          w = (x, z, r) => {
            const a = (ax ? x : z) * sg,
              b = Math.abs(ax ? z : x);
            return a + r > 0 && b < a * 1.06 + r * 1.5;
          };
        return this.group([
          ...this.fireCast.filter(o => !this.st.some(s => s.hide && s.d === o.d) && w(o.x, o.z, o.r)),
          ...castD.filter(i => w(i.m[12], i.m[14], this.M[i.n].R)),
        ]);
      });
    const moonDirty = this.moonC[0] !== mx || this.moonC[1] !== mz;
    let Lm = [];
    if (moonDirty) {
      const mf = frustum(Mm);
      Lm = this.group([
        ...this.st.filter(s => s.r > 0.2 && inFrustum(mf, ...s.c, s.r)).map(s => ({ n: s.n, d: s.d })),
        ...this.trees.filter(o => inFrustum(mf, o.x, o.y, o.z, o.r)).map(o => ({ n: o.n + '_lo', d: o.d })),
      ]);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.inst.subarray(0, this.ni * 16), gl.STREAM_DRAW);
    const people = S.people || [];
    for (const p of people) p.upload?.();
    // ---- shadows
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    const depthPass = (list, M) => {
      this.P.propS.use().m4('uSM', M);
      for (const [m, s, n] of list) this.drawInst(m, false, s, n);
      let any = false;
      for (const [m, s, n] of list)
        if (m.l[1]) {
          if (!any) {
            this.P.leafS.use().m4('uSM', M).tex('uFolC', this.fc);
            any = true;
          }
          this.drawInst(m, true, s, n);
        }
    };
    if (glow > 0.01) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF.f);
      gl.viewport(0, 0, T.shF, T.shF);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.polygonOffset(1.4, 3);
      const h = T.shF / 2;
      for (let f = 0; f < 4; f++) {
        gl.viewport((f & 1) * h, (f >> 1) * h, h, h);
        depthPass(Lf[f], FM[f]);
        const ff = frustum(FM[f]);
        for (const p of people)
          if (p.pos && Math.hypot(p.pos[0], p.pos[2]) < 16 && inFrustum(ff, p.pos[0], p.pos[1] + 0.9, p.pos[2], 1.2))
            p.drawShadow(this, FM[f]);
      }
    }
    gl.polygonOffset(1.2, 2);
    if (moonDirty) {
      this.moonC = [mx, mz];
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shMs.f);
      gl.viewport(0, 0, T.shM, T.shM);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      depthPass(Lm, Mm);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.shMs.f);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.shM.f);
    gl.blitFramebuffer(0, 0, T.shM, T.shM, 0, 0, T.shM, T.shM, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shM.f);
    gl.viewport(0, 0, T.shM, T.shM);
    const mfr = frustum(Mm);
    for (const p of people)
      if (p.pos && inFrustum(mfr, p.pos[0], p.pos[1] + 0.9, p.pos[2], 1.2)) p.drawShadow(this, Mm);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // ---- main
    const main = this.ms ? this.ms.f : this.hdr.f;
    gl.bindFramebuffer(gl.FRAMEBUFFER, main);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const lit = p => p.use().tex('uShF', this.shF.t).tex('uShM', this.shM.t);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    const pp = lit(this.P.prop).tex('uMatC', this.mc).tex('uMatN', this.mn);
    for (const [m, s, n] of L1) {
      if (m.two) {
        gl.disable(gl.CULL_FACE);
        pp.f('uTwo', 1);
      }
      this.drawInst(m, false, s, n);
      if (m.two) {
        gl.enable(gl.CULL_FACE);
        pp.f('uTwo', 0);
      }
    }
    for (const p of people) if (p.pos && !p.hidden && vis(p.pos[0], p.pos[1] + 0.9, p.pos[2], 1.3)) p.draw(this, lit);
    lit(this.P.trunk).tex('uMatC', this.mc).tex('uMatN', this.mn);
    for (const [m, s, n] of Lt) this.drawInst(m, false, s, n);
    lit(this.P.terr).tex('uGC', this.gc).tex('uGN', this.gn).tex('uSplat', this.splat).v4('uSplatR', this.splatR);
    gl.bindVertexArray(this.tv);
    gl.drawElements(gl.TRIANGLES, this.tn, gl.UNSIGNED_SHORT, 0);
    this.tris += this.tn / 3;
    gl.disable(gl.CULL_FACE);
    if (this.ms) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    lit(this.P.leaf).tex('uFolC', this.fc).tex('uFolN', this.fn);
    for (const [m, s, n] of Lt) this.drawInst(m, true, s, n);
    lit(this.P.plant).tex('uFolC', this.fc).tex('uFolN', this.fn);
    for (const [m, s, n] of Lp) this.drawInst(m, true, s, n);
    for (const p of people)
      if (p.pos && !p.hidden && p.drawHair && vis(p.pos[0], p.pos[1] + 0.9, p.pos[2], 1.3)) p.drawHair(this, lit);
    if (this.ms) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    this.sky.draw(Math.max(1, this.h / 1000));
    this.lake.draw(this.sky, null, { f: this.shF, m: this.shM });
    // ---- resolve
    if (this.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hdr.f);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.dep.f);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    if (!this.hdrC) this.hdrC = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdrC);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.hdr.t, 0);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.DEPTH_TEST);
    // ---- fire, smoke, sparks
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (S.level > 0.02) this.fire.draw([0, -0.02, 0], this.dep, 3.1, eye);
    gl.disable(gl.BLEND);
    this.fx.draw(this.dep, eye, t, W.floorAt);
    // ---- bloom
    const B = this.bl,
      d = this.P.down.use();
    for (let i = 0; i < B.length; i++) {
      const s = i ? B[i - 1] : this.hdr;
      gl.bindFramebuffer(gl.FRAMEBUFFER, B[i].f);
      gl.viewport(0, 0, B[i].w, B[i].h);
      d.tex('uT', s.t).v4('uE', [1 / s.w, 1 / s.h, i ? 0 : 0.5 / this.expo, 60]);
      fullscreen();
    }
    const u = this.P.up.use();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.length - 1; i > 0; i--) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, B[i - 1].f);
      gl.viewport(0, 0, B[i - 1].w, B[i - 1].h);
      u.tex('uT', B[i].t).v4('uE', [1 / B[i].w, 1 / B[i].h, 0.82, 0]);
      fullscreen();
    }
    gl.disable(gl.BLEND);
    // ---- to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const a = m4.proj(VP, [0, 0.9, 0]),
      b = m4.proj(VP, [0, 2.6, 0]),
      hz =
        a[2] > 1 && this.hi && S.level > 0.1
          ? [
              a[0] * 0.5 + 0.5,
              a[1] * 0.5 + 0.5,
              (Math.abs(b[1] - a[1]) * 0.5 * 0.42) / asp,
              Math.abs(b[1] - a[1]) * 0.5,
            ]
          : [0, 0, 0, 0];
    this.P.final
      .use()
      .tex('uH', this.hdr.t)
      .tex('uBl', B[0].t)
      .tex('uD', this.dep.t)
      .v4('uP', [0.032, 0.62, this.hi ? (this.frames % 61) / 61 : 0, S.fade ?? 1])
      .v4('uHz', hz);
    fullscreen();
    this.VP = VP;
    this.frames++;
  }
}
export { W, MOON };
