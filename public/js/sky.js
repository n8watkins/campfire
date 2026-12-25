// Night sky: Milky Way + ridgelines baked once, real star points, a cratered moon, the odd shooting star. And the lake.
import { gl, program, target, fullscreen, FSV, buffer, vao, tex2D } from './gl.js';
import { FRAME, UTIL, LIGHT } from './shaders.js';
import { rng, v3 } from './math.js';
export const MOON = v3.norm([0.42, 0.4, -0.81]);
// pole of the Milky Way, chosen so the band climbs out of the far shore to the left of the moon
export const GAL = v3.norm(v3.cross([-0.42, 0.1, -0.9], [0.1, 0.95, -0.28]));
const EQ = `vec2 eq(vec3 d){ return vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5); }`;
export class Sky {
  constructor(hi) {
    const W = hi ? 2048 : 1024;
    this.bake = target(W, W / 2, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, { wrap: gl.REPEAT, wrapT: gl.CLAMP_TO_EDGE });
    const pb = program(
      'sky-bake',
      FSV,
      UTIL +
        `in vec2 vUV; uniform vec3 uM,uG; out vec4 o; float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=mix(mix(hash12(i.xy+i.z*37.),hash12(i.xy+vec2(1,0)+i.z*37.),f.x),mix(hash12(i.xy+vec2(0,1)+i.z*37.),hash12(i.xy+vec2(1,1)+i.z*37.),f.x),f.y); i.z+=1.; float b=mix(mix(hash12(i.xy+i.z*37.),hash12(i.xy+vec2(1,0)+i.z*37.),f.x),mix(hash12(i.xy+vec2(0,1)+i.z*37.),hash12(i.xy+vec2(1,1)+i.z*37.),f.x),f.y); return mix(a,b,f.z); } float f3(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n3(p); p=p*2.07+vec3(11.3,7.1,3.7); a*=.52; } return s; }
      void main(){ float az=(vUV.x-.5)*6.2831853, el=(vUV.y-.5)*PI; vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el)); float h=max(d.y,0.);
        vec3 c=mix(vec3(.0125,.0190,.0330),vec3(.0032,.0056,.0135),pow(h,.45)); float md=max(dot(d,uM),0.); c+=vec3(.55,.68,1.)*(.010*pow(md,6.)+.035*pow(md,60.)+.10*pow(md,700.)); c+=vec3(.05,.045,.03)*.16*exp(-h*13.);
        vec3 ax=uG; float b=dot(d,ax); vec3 u=normalize(cross(ax,vec3(0.,1.,0.))),w=cross(ax,u); vec3 q=vec3(b*3.2,dot(d,u)*1.6,dot(d,w)*1.6); float wr=(f3(q*1.7)-.5)*.30; float band=exp(-sq((b+wr*.5)/.21)); float core=exp(-sq((b+wr*.3)/.085)); float cl=f3(q*4.2+2.); float dust=smoothstep(.47,.66,f3(q*vec3(3.4,2.4,2.4)+9.))*exp(-sq((b+.02)/.10)); vec3 mw=(vec3(.62,.72,1.)*band*.55+vec3(1.,.83,.66)*core*.75)*pow(cl,2.2)*(1.-dust*.88); c+=mw*.19*smoothstep(-.02,.30,d.y)*(1.-.85*pow(md,5.));
        float wisps=smoothstep(.50,.86,f3(vec3(d.xz/(h+.22)*1.3,3.)))*smoothstep(.03,.30,d.y)*smoothstep(.95,.4,d.y); c=mix(c,vec3(.020,.026,.040)*(1.+5.*pow(md,10.)),wisps*.45);
        float r1=.085+.085*fbm(vec2(az*1.9+3.,1.))+.035*abs(sin(az*2.3+1.))+.015*vn(vec2(az*26.,3.)), r2=.050+.055*fbm(vec2(az*2.7+9.,4.))+.010*vn(vec2(az*40.,5.)); float tr=.014+.020*fbm(vec2(az*9.,8.)); for(int i=0;i<3;i++){ float f=52.+float(i)*31.; float c=az*f+float(i)*.37; float id=floor(c); float x=fract(c)-.5+(hash12(vec2(id,float(i)))-.5)*.5; float hh=(.35+.65*hash12(vec2(id,float(i)+7.)))*.030; tr=max(tr,.010+.014*fbm(vec2(az*9.,8.))+hh*(1.-abs(x)*2.3)+.0016*sin(el*900.)*step(abs(x),.4)); }
        float px=PI/float(textureSize0); vec3 m1=mix(vec3(.0060,.0090,.0170),vec3(.0100,.0140,.0240),smoothstep(r1,r1-.08,el))+vec3(.4,.5,.8)*.010*smoothstep(.12,.0,r1-el)*pow(md,4.); c=mix(m1,c,smoothstep(-px,px,el-r1)); vec3 m2=mix(vec3(.0030,.0050,.0095),vec3(.0062,.0090,.0150),smoothstep(r2,r2-.05,el)); c=mix(m2,c,smoothstep(-px,px,el-r2)); c=mix(vec3(.0013,.0021,.0036),c,smoothstep(-px,px,el-tr)); if(el<0.) c=vec3(.0012,.0019,.0032);
        o=vec4(c,1.); }`.replace('float(textureSize0)', `${(W / 2).toFixed(1)}`),
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bake.f);
    gl.viewport(0, 0, W, W / 2);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    pb.use().v3('uM', MOON).v3('uG', GAL);
    fullscreen();
    // height of the ridge+treeline so stars don't shine through the hills is handled by the baked colour's alpha test below
    this.p = program(
      'sky',
      `out vec3 vD; ${FRAME} void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; gl_Position=vec4(p,1.,1.); vec4 a=uIVP*vec4(p,1.,1.); vD=a.xyz/a.w-uCam.xyz; }`,
      FRAME +
        UTIL +
        EQ +
        `in vec3 vD; uniform sampler2D uSky; out vec4 o; void main(){ vec3 d=normalize(vD); vec3 c=texture(uSky,eq(d)).rgb; vec3 M=uMoonD.xyz; float a=dot(d,M); const float R=.0185; if(a>.99){ vec3 x=normalize(cross(vec3(0.,1.,0.),M)),y=cross(M,x); vec2 q=vec2(dot(d,x),dot(d,y))/R; float r=length(q); if(r<1.06){ float z=sqrt(max(0.,1.-r*r)); vec3 n=vec3(q,z); float mar=smoothstep(.42,.72,fbm(q*1.9+7.))*.42; float cr=0.; for(int i=0;i<3;i++){ vec2 g=q*(3.+float(i)*4.)+float(i)*5.; vec2 id=floor(g); vec2 f=fract(g)-.5; vec2 h=hash22(id)-.5; float l=length(f-h*.5); float rr=.10+.18*hash12(id+3.); cr+=(smoothstep(rr,rr*.7,l)*-.10+smoothstep(rr*.35,.0,abs(l-rr))*.13)/(1.+float(i)*.5); } float ray=.12*smoothstep(.75,0.,length(q-vec2(-.2,-.62)))*vn(vec2(atan(q.y+.62,q.x+.2)*9.,1.)); float lit=smoothstep(-.10,.45,dot(n,normalize(vec3(.62,.16,.72)))); vec3 mc=vec3(1.,.965,.90)*(.86-mar+cr+ray)*lit*1.9; c=mix(c,mc+c*.4,smoothstep(1.02,.985,r)); } }
        o=vec4(c,1.); }`,
    );
    // stars as points
    const r = rng(9),
      n = hi ? 9000 : 4600,
      a = new Float32Array(n * 6);
    const ax = GAL;
    for (let i = 0; i < n; i++) {
      let d;
      do {
        const z = r() * 2 - 1,
          t = r() * 6.2832,
          s = Math.sqrt(1 - z * z);
        d = [Math.cos(t) * s, z, Math.sin(t) * s];
      } while (d[1] < 0.015 || (i > n * 0.45 && r() > Math.exp(-Math.pow(v3.dot(d, ax) / 0.28, 2)) + 0.08));
      const m = Math.pow(r(), 9) * 1.0 + Math.pow(r(), 3) * 0.1 + 0.012,
        k = r();
      a.set([d[0], d[1], d[2], m, k, r()], i * 6);
    }
    this.n = n;
    const b = buffer(a);
    this.sv = vao([
      { loc: 0, buf: b, size: 3, type: gl.FLOAT, stride: 24 },
      { loc: 1, buf: b, size: 3, type: gl.FLOAT, stride: 24, off: 12 },
    ]);
    this.ps = program(
      'stars',
      FRAME +
        UTIL +
        EQ +
        `in vec3 aPos; in vec3 aNrm; uniform sampler2D uSky; uniform float uPx; out vec3 vC; void main(){ vec3 d=aPos; vec4 p=uVP*vec4(uCam.xyz+d*100.,1.); gl_Position=p.xyww; float m=aNrm.x; float tw=1.+(.22+.5*exp(-d.y*7.))*sin(TIME*(3.+aNrm.z*7.)+aNrm.z*60.)*.6; vec3 col=mix(vec3(1.,.72,.48),vec3(.62,.76,1.),smoothstep(.12,.75,aNrm.y)); col=mix(col,vec3(1.),.35); float ext=smoothstep(.02,.30,d.y); vec3 sk=texture(uSky,eq(d)).rgb; float hid=step(.0035,sk.b); float sz=uPx*(.95+1.9*sqrt(m)); gl_PointSize=max(sz,1.6); vC=col*(m*3.4+.085)*min(1.,sz*sz/2.56)*tw*ext*hid*(1.-.93*smoothstep(.90,.998,dot(d,uMoonD.xyz))); }`,
      `in vec3 vC; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); o=vec4(vC*exp(-r*3.2)*step(r,1.),0.); }`,
    );
    this.pm = program(
      'meteor',
      FRAME +
        `uniform vec4 uA,uE; out vec2 vQ; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); vec4 a=uVP*vec4(uCam.xyz+uA.xyz*90.,1.),b=uVP*vec4(uCam.xyz+uE.xyz*90.,1.); vec2 s=normalize((b.xy/b.w-a.xy/a.w)*uRes.xy); vec4 p=mix(a,b,q.x); p.xy+=vec2(-s.y,s.x)*(q.y*2.-1.)*uE.w/uRes.xy*p.w*q.x; vQ=q; gl_Position=p.xyww; }`,
      `in vec2 vQ; uniform vec4 uA; out vec4 o; void main(){ float y=vQ.y*2.-1.; o=vec4(vec3(.85,.93,1.)*pow(vQ.x,3.)*exp(-y*y*4.)*uA.w,0.); }`,
    );
    this.met = null;
    this.next = 14;
    this.ev = gl.createVertexArray();
  }
  tick(dt) {
    if (this.met) {
      this.met.t += dt;
      if (this.met.t > this.met.d) this.met = null;
    } else if ((this.next -= dt) < 0) {
      this.next = 18 + Math.random() * 45;
      this.shoot();
    }
  }
  shoot() {
    const az = (Math.random() - 0.5) * 2.4,
      el = 0.5 + Math.random() * 0.5,
      d = v3.norm([Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]),
      s = v3.norm([Math.random() - 0.5, -0.45, Math.random() - 0.5]);
    this.met = { a: d, s, t: 0, d: 0.55 + Math.random() * 0.5 };
  }
  draw(px) {
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    this.p.use().tex('uSky', this.bake.t);
    fullscreen();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.ps.use().tex('uSky', this.bake.t).f('uPx', px);
    gl.bindVertexArray(this.sv);
    gl.drawArrays(gl.POINTS, 0, this.n);
    if (this.met) {
      const m = this.met,
        u = m.t / m.d,
        h = v3.norm(v3.mad(m.a, m.s, u * 0.55)),
        t = v3.norm(v3.mad(m.a, m.s, Math.max(0, u * 0.55 - 0.2)));
      this.pm
        .use()
        .v4('uA', [...t, Math.sin(Math.min(1, u * 1.2) * Math.PI) * 1.6])
        .v4('uE', [...h, px * 2.2]);
      gl.bindVertexArray(this.ev);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }
}
// ---------------------------------------------------------------- lake
export class Lake {
  constructor(level, depthAt, box, hi) {
    this.y = level;
    const N = 256,
      h = new Float32Array(N * N),
      r = rng(31),
      wv = [];
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.2832,
        f = 2 + Math.pow(r(), 1.4) * 26;
      const kx = Math.round(Math.cos(a) * f),
        ky = Math.round(Math.sin(a) * f);
      wv.push([kx, ky, r() * 6.2832, 1 / Math.pow(Math.hypot(kx, ky) + 1, 1.25)]);
    }
    const T = (2 * Math.PI) / N,
      S = new Float32Array(N * 4);
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let gx = 0,
          gy = 0;
        for (const [kx, ky, p, a] of wv) {
          const c = Math.cos((x * kx + y * ky) * T + p) * a;
          gx += c * kx;
          gy += c * ky;
        }
        const i = (y * N + x) * 4;
        d[i] = 127.5 + gx * 14;
        d[i + 1] = 127.5 + gy * 14;
        d[i + 2] = 0;
        d[i + 3] = 255;
      }
    this.nt = tex2D(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, d, { mips: true, wrap: gl.REPEAT, aniso: 8 });
    const [x0, z0, x1, z1] = box,
      nx = 120,
      nz = 90,
      V = new Float32Array((nx + 1) * (nz + 1) * 4),
      I = [];
    let k = 0;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = x0 + ((x1 - x0) * i) / nx,
          v = j / nz,
          z = z1 + (z0 - z1) * v * v;
        V[k++] = x;
        V[k++] = z;
        V[k++] = level - depthAt(x, z);
        V[k++] = 0;
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i,
          b = a + nx + 1;
        if (Math.max(V[a * 4 + 2], V[(a + 1) * 4 + 2], V[b * 4 + 2], V[(b + 1) * 4 + 2]) > -0.05)
          I.push(a, a + 1, b + 1, a, b + 1, b);
      }
    this.n = I.length;
    const vb = buffer(V),
      ib = buffer(new Uint16Array(I), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    this.v = vao([{ loc: 0, buf: vb, size: 3, type: gl.FLOAT, stride: 16 }], ib);
    this.p = program(
      'lake',
      FRAME +
        `in vec3 aPos; out vec3 vP; out float vD; void main(){ vP=vec3(aPos.x,uGndA.w,aPos.y); vD=aPos.z; gl_Position=uVP*vec4(vP,1.); }`,
      FRAME +
        UTIL +
        LIGHT +
        EQ +
        `in vec3 vP; in float vD; uniform sampler2D uNT,uSky,uRef; uniform float uHasRef; uniform vec4 uRip[8]; out vec4 o; void main(){ vec2 p=vP.xz; float t=TIME; vec3 V=normalize(uCam.xyz-vP); float dist=length(uCam.xyz-vP);
        vec2 n=(texture(uNT,p*.115+vec2(t*.010,t*.016)).rg-.5)*1.1+(texture(uNT,p.yx*.27+vec2(-t*.021,t*.013)).rg-.5)*.75+(texture(uNT,p*.031+vec2(t*.004,-t*.006)).rg-.5)*.9; float calm=.30+.70*smoothstep(.35,.7,vn(p*.055+t*.01)); n*=.085*calm*(uWind.z*.7+.5); n*=mix(.35,1.,smoothstep(0.,1.6,vD));
        for(int i=0;i<8;i++){ if(uRip[i].w<=0.) continue; vec2 q=p-uRip[i].xy; float l=length(q); float a=uRip[i].z; n+=q/max(l,.05)*sin(l*16.-a*11.)*exp(-sq(l-a*.75)*5.)*uRip[i].w*.12; }
        vec3 N=normalize(vec3(n.x,1.,n.y)); vec3 R=reflect(-V,N); R.y=abs(R.y); float F=.02+.98*pow(1.-sat(dot(N,V)),5.); F=min(F,.92);
        vec3 rc=texture(uSky,eq(R)).rgb; if(uHasRef>.5){ vec2 uv=gl_FragCoord.xy*uRes.zw+n*vec2(1.15,.75)*(1./(1.+dist*.02)); vec4 q=texture(uRef,clamp(uv,.002,.998)); rc=q.rgb; }
        vec3 H=normalize(V+uMoonD.xyz); float nh=sat(dot(N,H)); float ro=.0016+dist*.00006; float gg=ro/(PI*sq(nh*nh*(ro-1.)+1.)); vec3 c=rc*F+uMoonC.rgb*min(gg,240.)*.010*F*8.; 
        vec3 fd=uFire.xyz-vP; float r2=dot(fd,fd); vec3 FH=normalize(V+fd/sqrt(r2)); float fh=sat(dot(N,FH)); float ra=.004; if(uHasRef<.5) c+=uFireC.rgb*uFire.w/(r2)*min(ra/(PI*sq(fh*fh*(ra-1.)+1.)),60.)*F*1.6;
        for(int i=0;i<int(uN.x);i++){ vec3 ld=uLampP[i].xyz-vP; float q2=dot(ld,ld); if(uLampD[i].w>-1.) continue; vec3 LH=normalize(V+ld/sqrt(q2)); float lh=sat(dot(N,LH)); c+=uLampC[i].rgb/(q2+.1)*min(.002/(PI*sq(lh*lh*(.002-1.)+1.)),60.)*F*.3; }
        vec3 body=vec3(.004,.010,.012)*(uSkyA.rgb*30.+.4)+uFireC.rgb*vec3(.5,.7,.5)*uFire.w/(r2+4.)*.010; float dp=vD/max(V.y,.12); vec3 sh=exp(-dp*vec3(1.9,1.1,1.0)); c+=body*(1.-sh)*(1.-F); float foam=smoothstep(.10,.0,vD+.018*sin(t*.9+vn(p*1.3)*7.))*smoothstep(-.03,.03,vD); c+=vec3(.5,.6,.8)*foam*.012;
        float a=sat(max(1.-dot(sh,vec3(.34)),F))*smoothstep(-.02,.05,vD); o=vec4(mix(c,uGndA.rgb*uFog.w,1.-exp(-dist*uFog.x*.55)),a); }`,
      { QUALITY: hi ? 2 : 1 },
    );
    this.rip = new Float32Array(32);
    this.ri = 0;
  }
  ripple(x, z, a = 1) {
    const i = (this.ri++ % 8) * 4;
    this.rip[i] = x;
    this.rip[i + 1] = z;
    this.rip[i + 2] = 0;
    this.rip[i + 3] = a;
  }
  tick(dt) {
    for (let i = 0; i < 8; i++) {
      this.rip[i * 4 + 2] += dt;
      this.rip[i * 4 + 3] *= Math.exp(-dt * 0.75);
      if (this.rip[i * 4 + 3] < 0.01) this.rip[i * 4 + 3] = 0;
    }
  }
  draw(sky, ref, S) {
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const p = this.p.use();
    p.tex('uNT', this.nt.t)
      .tex('uSky', sky.bake.t)
      .tex('uRef', (ref || sky.bake).t)
      .f('uHasRef', ref ? 1 : 0)
      .v4a('uRip', this.rip)
      .tex('uShF', S.f.t)
      .tex('uShM', S.m.t);
    gl.bindVertexArray(this.v);
    gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);
  }
}
