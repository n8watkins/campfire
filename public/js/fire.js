// The campfire: a live 2D combustion simulation (velocity, pressure, fuel, heat, soot) on the GPU.
// Its own light output is read back every frame and drives the light that hits the camp.
import { gl, program, target, fullscreen, FSV, buffer, vao } from './gl.js';
import { FRAME, UTIL } from './shaders.js';
import { clamp, lerp, damp } from './math.js';

const DOM = [1.9, 3.3]; // metres covered by the grid
const COMMON = `precision highp float; in vec2 vUV; uniform vec4 uG; uniform float uDt,uT; const vec2 DOM=vec2(${DOM[0].toFixed(2)},${DOM[1].toFixed(2)});`;
const NO = `float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`;

export class Fire {
  constructor(hi) {
    const w = (this.w = hi ? 224 : 144),
      h = (this.h = hi ? 384 : 248);
    this.iters = hi ? 26 : 16;
    const HF = gl.HALF_FLOAT,
      mk = (i, f) => [target(w, h, i, f, HF), target(w, h, i, f, HF)];
    this.vel = mk(gl.RG16F, gl.RG);
    this.st = mk(gl.RGBA16F, gl.RGBA);
    this.pr = mk(gl.R16F, gl.RED);
    this.div = target(w, h, gl.R16F, gl.RED, HF);
    this.curl = target(w, h, gl.R16F, gl.RED, HF);
    this.em = target(16, 32, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.g = [1 / w, 1 / h, w / DOM[0], h / DOM[1]];
    const P = (n, f) => program('fire-' + n, FSV, COMMON + f);
    this.pAdv = P(
      'advect',
      `uniform sampler2D uV; out vec4 o; void main(){ vec2 v=texture(uV,vUV).xy; vec2 m=texture(uV,vUV-v*uDt*.5/DOM).xy; o=vec4(texture(uV,vUV-m*uDt/DOM).xy*(1.-.12*uDt),0.,0.); }`,
    );
    this.pCurl = P(
      'curl',
      `uniform sampler2D uV; out vec4 o; void main(){ vec2 e=uG.xy; float a=texture(uV,vUV+vec2(e.x,0.)).y-texture(uV,vUV-vec2(e.x,0.)).y; float b=texture(uV,vUV+vec2(0.,e.y)).x-texture(uV,vUV-vec2(0.,e.y)).x; o=vec4((a-b)*.5*uG.z); }`,
    );
    this.pForce = P(
      'force',
      NO +
        `uniform sampler2D uV,uS,uC; uniform vec4 uK; out vec4 o; void main(){ vec2 e=uG.xy; vec2 v=texture(uV,vUV).xy; vec4 s=texture(uS,vUV); float c=texture(uC,vUV).x;
      vec2 g=vec2(abs(texture(uC,vUV+vec2(e.x,0.)).x)-abs(texture(uC,vUV-vec2(e.x,0.)).x),abs(texture(uC,vUV+vec2(0.,e.y)).x)-abs(texture(uC,vUV-vec2(0.,e.y)).x)); g/=length(g)+1e-3; vec2 f=vec2(g.y,-g.x)*clamp(c,-24.,24.)*uK.x*(.25+min(s.g,.8));
      f.y+=s.g*uK.y; vec2 p=vUV*DOM; f.x+=((n1(vec2(p.x*9.,p.y*7.-uT*5.))-.5)+(n1(vec2(p.x*23.+7.,p.y*17.-uT*21.))-.5)*1.1)*uK.z*(.3+min(s.g,1.)); f.y-=v.y*(.25+1.3*smoothstep(.8,1.9,p.y)); f.x+=uK.w*smoothstep(.1,1.4,p.y);
      v+=f*uDt; float ed=smoothstep(0.,.03,vUV.x)*smoothstep(1.,.97,vUV.x); v*=mix(.9,1.,ed); if(vUV.y<uG.y*1.6) v.y=max(v.y,0.); o=vec4(clamp(v,-9.,9.),0.,0.); }`,
    );
    this.pDiv = P(
      'div',
      `uniform sampler2D uV,uS; uniform float uEx; out vec4 o; void main(){ vec2 e=uG.xy; float d=(texture(uV,vUV+vec2(e.x,0.)).x-texture(uV,vUV-vec2(e.x,0.)).x)*.5*uG.z+(texture(uV,vUV+vec2(0.,e.y)).y-texture(uV,vUV-vec2(0.,e.y)).y)*.5*uG.w; vec4 s=texture(uS,vUV); o=vec4(d-s.a*uEx); }`,
    );
    this.pJac = P(
      'jacobi',
      `uniform sampler2D uP,uD; out vec4 o; void main(){ vec2 e=uG.xy; float l=texture(uP,vUV-vec2(e.x,0.)).x,r=texture(uP,vUV+vec2(e.x,0.)).x,b=texture(uP,vUV-vec2(0.,e.y)).x,t=texture(uP,vUV+vec2(0.,e.y)).x; float d=texture(uD,vUV).x/(uG.z*uG.w); float p=(l+r+b+t-d)*.25; vec2 k=step(vec2(1.5*e.x,-1.),vUV)*step(vUV,vec2(1.-1.5*e.x,1.-1.5*e.y)); o=vec4(p*k.x*k.y); }`,
    );
    this.pProj = P(
      'project',
      `uniform sampler2D uP,uV; out vec4 o; void main(){ vec2 e=uG.xy; vec2 g=vec2(texture(uP,vUV+vec2(e.x,0.)).x-texture(uP,vUV-vec2(e.x,0.)).x,texture(uP,vUV+vec2(0.,e.y)).x-texture(uP,vUV-vec2(0.,e.y)).x)*.5*uG.zw; vec2 v=texture(uV,vUV).xy-g; o=vec4(v,0.,0.); }`,
    );
    // r fuel, g heat, b soot, a burn rate this step
    this.pState = P(
      'state',
      NO +
        `uniform sampler2D uV,uS; uniform vec4 uF; uniform float uJets[8]; out vec4 o; void main(){ vec2 v=texture(uV,vUV).xy; vec2 m=texture(uV,vUV-v*uDt*.5/DOM).xy; vec2 q=vUV-m*uDt/DOM; vec4 s=texture(uS,q); vec2 e=uG.xy*1.0;
      vec4 bl=(texture(uS,q+vec2(e.x,0.))+texture(uS,q-vec2(e.x,0.))+texture(uS,q+vec2(0.,e.y))+texture(uS,q-vec2(0.,e.y)))*.25; vec2 p=vec2((vUV.x-.5)*DOM.x,vUV.y*DOM.y); 
      s.rgb=mix(s.rgb,bl.rgb,.10); float air=1.-smoothstep(.15,.95,bl.r); float burn=s.r*(uF.y*(.35+1.5*air)*(.55+.9*n1(vec2(p.x*13.,p.y*9.-uT*19.)))*(1.+2.4*smoothstep(.55,1.35,p.y)))*uDt; burn=min(burn,s.r); s.r-=burn; 
      s.g+=burn*3.3; s.g-=s.g*(1.05+1.9*s.g*s.g)*uDt*(1.+1.2*(1.-smoothstep(.0,.25,s.r)))*(1.+.9*smoothstep(.7,1.5,p.y)); s.b+=burn*.8; s.b*=1.-1.1*uDt;
      float src=0.; for(int i=0;i<8;i++){ float fi=float(i); float x=(fi-3.5)/3.5*uF.z; x+=(n1(vec2(fi*7.3,uT*.55))-.5)*.10; float top=.05+uF.w*(1.-abs(x)/(uF.z+.12))*.9; float r=.045+.028*n1(vec2(fi*3.1,uT*.8)); float d=length((p-vec2(x,top))*vec2(1.,.62)); src+=uJets[i]*smoothstep(r,r*.35,d); }
      src*=.45+.9*n1(vec2(p.x*22.,uT*3.7))*n1(vec2(p.x*9.+31.,uT*2.1+p.y*6.))*1.6; float add=sat1(src)*uF.x*uDt*14.; s.r=min(1.15,s.r+add); s.g=max(s.g,add*1.1*.9); 
      o=vec4(max(s.rgb,0.),burn/uDt); }`.replace(/sat1\(/g, 'min(1.,'),
    );
    this.pEm = P(
      'emit',
      `uniform sampler2D uS; out vec4 o; void main(){ float e=0.; for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec4 s=texture(uS,vUV+(vec2(x,y)-1.5)/4./vec2(16.,32.)); e+=s.r*.9+s.g*.35; } o=vec4(e/16.*.8,0.,0.,1.); }`,
    );
    this.jets = new Float32Array(8).fill(1);
    this.jt = [...Array(8)].map(() => ({ v: 1, n: Math.random() * 2 }));
    this.pbo = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 2048, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.px = new Uint8Array(2048);
    this.sync = null;
    this.raw = 0;
    this.cx = 0;
    this.cy = 0.4;
    this.level = 1;
    this.glow = 1;
    this.lx = 0;
    this.ly = 0.55;
    this.lz = 0;
    this.t = 0;
    this.live = false;
    this.avg = 0.05;
    this.draw_ = program(
      'fire-draw',
      FRAME +
        `out vec2 vQ; out vec3 vP; uniform vec4 uB,uX; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); vQ=vec2(uX.x>.5?1.-q.x:q.x,q.y); vec3 f=uB.xyz-uCam.xyz; f.y*=.0; f=normalize(f); vec3 r=normalize(cross(f,vec3(0.,1.,0.))); vP=uB.xyz+r*(q.x-.5)*${DOM[0].toFixed(2)}*uB.w+vec3(0.,q.y*${DOM[1].toFixed(2)}*uB.w,0.); gl_Position=uVP*vec4(vP,1.); }`,
      FRAME +
        UTIL +
        `in vec2 vQ; in vec3 vP; uniform sampler2D uS,uD; uniform vec4 uL,uX; out vec4 o; 
      void main(){ vec2 px=gl_FragCoord.xy*uL.xy; float zs=texture(uD,px).r; vec4 c=uIVP*vec4(px*2.-1.,zs*2.-1.,1.); vec3 sp=c.xyz/c.w; vec3 V=normalize(vP-uCam.xyz); float ds=dot(sp-uCam.xyz,V),df=length(vP-uCam.xyz); float soft=sat((ds-df+.20)/.30);
        vec2 e=1./vec2(textureSize(uS,0)); vec4 s=texture(uS,vQ); vec4 l=texture(uS,vQ-vec2(e.x*1.5,0.)),r=texture(uS,vQ+vec2(e.x*1.5,0.)),b=texture(uS,vQ-vec2(0.,e.y*1.5)),t=texture(uS,vQ+vec2(0.,e.y*1.5)); float ed=length(vec2(r.r-l.r,t.r-b.r));
        float f=s.r; float body=smoothstep(.02,.42,f); float sheet=sat(ed*1.9)*smoothstep(.008,.10,f+s.g*.12); float hot=sat(s.g*.9);
        float up=vQ.y*${DOM[1].toFixed(2)}; float I=(body*.34+sheet*1.05)*(.26+1.35*hot); I*=.45+.75*I; I=min(I,3.2); I*=smoothstep(.0,.16,up+f*.05);
        vec3 col=mix(vec3(1.,.17,.012),vec3(1.,.355,.055),sat(hot*1.15+body*.15-.1)); col=mix(col,vec3(1.,.50,.14),sat(I*.45-.55)); I*=uX.y; vec3 em=col*I*uL.z; em+=vec3(.05,.13,.55)*sat(ed*1.4)*smoothstep(.34,.05,up)*(1.-hot)*.45*uL.z*.35; float w=smoothstep(0.,.05,vQ.x)*smoothstep(1.,.95,vQ.x)*smoothstep(1.,.82,vQ.y); 
        float smoke=sat(s.b*.16*smoothstep(.5,1.6,up))*(1.-body); em+=uFireC.rgb*smoke*.10*exp(-up*.9); o=vec4(em*soft*w,sat(I*.35+smoke*.3)*soft*w); }`,
    );
    this.dv = gl.createVertexArray();
  }
  pass(p, dst, tex, f) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
    p.use();
    p.v4('uG', this.g);
    p.f('uDt', this.dt);
    p.f('uT', this.t);
    for (const k in tex) p.tex(k, tex[k].t);
    f && f(p);
    fullscreen();
  }
  /** level 0..1.6: how well fed the fire is. wind: sideways push */
  step(dt, level, wind = 0) {
    this.level = damp(this.level, level, 1.6, dt);
    const L = this.level,
      n = dt > 0.024 ? 2 : 1;
    this.dt = Math.min(dt, 0.05) / n;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.viewport(0, 0, this.w, this.h);
    for (let k = 0; k < n; k++) {
      this.t += this.dt;
      for (let i = 0; i < 8; i++) {
        const j = this.jt[i];
        if ((j.n -= this.dt) < 0) {
          j.n = 0.25 + Math.random() * 1.6;
          const c = 1 - Math.abs(i - 3.5) / 5;
          j.g = Math.random() < 0.22 ? 0.12 : (0.45 + Math.random() * 0.75) * c * 1.15;
        }
        j.v += ((j.g ?? 1) - j.v) * Math.min(1, this.dt * 5);
        this.jets[i] = j.v;
      }
      const sw = a => a.reverse();
      this.pass(this.pAdv, this.vel[1], { uV: this.vel[0] });
      sw(this.vel);
      this.pass(this.pCurl, this.curl, { uV: this.vel[0] });
      this.pass(this.pForce, this.vel[1], { uV: this.vel[0], uS: this.st[0], uC: this.curl }, p =>
        p.v4('uK', [0.06, 6.2 + 1.3 * L, 5.5, wind]),
      );
      sw(this.vel);
      this.pass(this.pDiv, this.div, { uV: this.vel[0], uS: this.st[0] }, p => p.f('uEx', 0.85));
      for (let i = 0; i < this.iters; i++) {
        this.pass(this.pJac, this.pr[1], { uP: this.pr[0], uD: this.div });
        sw(this.pr);
      }
      this.pass(this.pProj, this.vel[1], { uP: this.pr[0], uV: this.vel[0] });
      sw(this.vel);
      const f = clamp(L, 0, 1.6);
      this.pass(this.pState, this.st[1], { uV: this.vel[0], uS: this.st[0] }, p => {
        p.v4('uF', [
          f < 0.04 ? 0 : lerp(0.25, 1.0, clamp(f)) * (f > 1 ? 1 + (f - 1) * 0.3 : 1),
          lerp(3.6, 2.15, clamp(f / 1.5)),
          lerp(0.1, 0.3, clamp(f / 1.3)),
          lerp(0.05, 0.26, clamp(f)),
        ]);
        gl.uniform1fv(p.u.uJets, this.jets);
      });
      sw(this.st);
    }
    this.meter(dt);
  }
  meter(dt) {
    // asynchronous: never stalls the frame
    if (this.sync) {
      const r = gl.clientWaitSync(this.sync, 0, 0);
      if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) {
        gl.deleteSync(this.sync);
        this.sync = null;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.px);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        let s = 0,
          x = 0,
          y = 0;
        for (let i = 0; i < 512; i++) {
          const v = this.px[i * 4];
          s += v;
          x += v * ((i & 15) + 0.5);
          y += v * ((i >> 4) + 0.5);
        }
        this.raw = s / 512 / 255;
        if (s > 0) {
          this.cx = (x / s / 16 - 0.5) * DOM[0];
          this.cy = (y / s / 32) * DOM[1];
        }
        this.live = true;
      }
    }
    if (!this.sync) {
      gl.viewport(0, 0, 16, 32);
      this.pass(this.pEm, this.em, { uS: this.st[0] });
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
      gl.readPixels(0, 0, 16, 32, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
    this.avg = damp(this.avg, Math.max(this.raw, 0.004), 0.5, dt);
    const rel = clamp(this.raw / this.avg, 0.5, 1.6);
    const tgt =
      this.level < 0.04
        ? 0
        : (0.05 + 0.95 * clamp(this.level) + 0.35 * clamp(this.level - 1, 0, 1)) *
          (0.55 + 0.45 * rel) *
          (0.94 + 0.06 * Math.sin(this.t * 31 + Math.sin(this.t * 17) * 2));
    this.glow = damp(this.glow, tgt, 16, dt);
    this.lx = damp(this.lx, clamp(this.cx * 0.9, -0.2, 0.2), 9, dt);
    this.lz = damp(this.lz, Math.sin(this.t * 3.1) * 0.035 + Math.sin(this.t * 7.7) * 0.02, 9, dt);
    this.ly = damp(this.ly, clamp(this.cy * 0.75 + 0.12, 0.34, 0.95), 8, dt);
  }
  draw(pos, depth, gain, eye) {
    const p = this.draw_.use();
    p.tex('uS', this.st[0].t)
      .tex('uD', depth.t)
      .v4('uL', [1 / depth.w, 1 / depth.h, gain, 0]);
    gl.bindVertexArray(this.dv);
    const dx = pos[0] - eye[0],
      dz = pos[2] - eye[2],
      l = Math.hypot(dx, dz) || 1,
      f = [dx / l, dz / l],
      r = [-f[1], f[0]];
    for (const [side, back, sc, flip, k, lag] of [
      [-0.13, 0.15, 0.66, 1, 0.62, 0.02],
      [0, 0, 1, 0, 0.8, 0],
      [0.15, -0.14, 0.56, 1, 0.6, 0.05],
    ]) {
      p.v4('uB', [pos[0] + r[0] * side + f[0] * back, pos[1], pos[2] + r[1] * side + f[1] * back, sc]).v4('uX', [
        flip,
        k,
        lag,
        0,
      ]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}
