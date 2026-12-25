// Thin WebGL2 layer: programs, meshes, targets, textures.
import { get } from './get.js';
export let gl = null;
export const caps = { floatRT: false, halfRT: false, msaa: 0, aniso: 0, maxUBO: 0, lines: '' };
export function initGL(canvas) {
  gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
    desynchronized: false,
  });
  if (!gl) return null;
  // Phones take the graphics memory back while you're in another app. There's nothing to save, so come back in fresh.
  // One that keeps losing it within a minute isn't helped by trying for ever.
  canvas.addEventListener('webglcontextlost', () => {
    // Taken away while you were looking: a tablet that can't hold the richer picture, or a computer that lost it twice.
    // Come back with the simpler one, which the people list can change.
    if (!document.hidden)
      try {
        const k = 1 + (+sessionStorage.getItem('camp.gone') || 0);
        sessionStorage.setItem('camp.gone', k);
        if (k > 1 || matchMedia('(pointer: coarse)').matches) localStorage.setItem('camp.look', 'lo');
      } catch {
        /* private window */
      }
    const again = () => {
      if (document.hidden) return;
      const long = performance.now() > 60000;
      let n = 2;
      try {
        n = long ? 0 : +sessionStorage.getItem('camp.lost') || 0;
        sessionStorage.setItem('camp.lost', n + 1);
      } catch {
        /* private window */
      }
      if (long || n < 2) location.reload();
      else dispatchEvent(new Event('nopicture'));
    };
    again();
    document.addEventListener('visibilitychange', again);
  });
  caps.floatRT = !!gl.getExtension('EXT_color_buffer_float');
  caps.halfRT = caps.floatRT || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  gl.getExtension('EXT_float_blend');
  const an = gl.getExtension('EXT_texture_filter_anisotropic');
  caps.anisoExt = an;
  caps.aniso = an ? gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 0;
  caps.maxUBO = gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE);
  caps.uboAlign = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT);
  try {
    const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    caps.msaa = s && s.length ? Math.min(4, Math.max(...s)) : 0;
  } catch {
    caps.msaa = 0;
  }
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  caps.gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  return gl;
}

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; precision highp sampler3D; precision highp sampler2DArray;
`;
/** compiles lazily-checked programs; uniforms cached by name */
export function program(name, vs, fs, defs = {}) {
  const d =
    Object.entries(defs)
      .filter(([, v]) => v !== false && v != null)
      .map(([k, v]) => `#define ${k} ${v === true ? 1 : v}`)
      .join('\n') + '\n';
  const mk = (t, s) => {
    const o = gl.createShader(t);
    gl.shaderSource(o, HEAD + d + s);
    gl.compileShader(o);
    return o;
  };
  const p = gl.createProgram(),
    a = mk(gl.VERTEX_SHADER, vs),
    b = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a);
  gl.attachShader(p, b);
  for (const [n, l] of Object.entries(ATTR)) gl.bindAttribLocation(p, l, n);
  gl.linkProgram(p);
  const o = {
    p,
    name,
    u: null,
    units: {},
    ready() {
      if (o.u) return o;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const e = [gl.getShaderInfoLog(a), gl.getShaderInfoLog(b), gl.getProgramInfoLog(p)].filter(Boolean).join('\n');
        const src = (HEAD + d + (gl.getShaderInfoLog(a) ? vs : fs)).split('\n');
        const ln = /ERROR: 0:(\d+)/.exec(e);
        const ctx = ln
          ? src
              .slice(Math.max(0, ln[1] - 4), +ln[1] + 2)
              .map((s, i) => `${Math.max(1, ln[1] - 3) + i}: ${s}`)
              .join('\n')
          : '';
        throw new Error(`shader ${name}: ${e}\n${ctx}`);
      }
      o.u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      let unit = 0;
      gl.useProgram(p);
      for (let i = 0; i < n; i++) {
        const f = gl.getActiveUniform(p, i),
          k = f.name.replace(/\[0\]$/, ''),
          loc = gl.getUniformLocation(p, f.name);
        if (!loc) continue;
        o.u[k] = loc;
        if (SAMP.has(f.type)) {
          o.units[k] = unit;
          gl.uniform1i(loc, unit);
          unit += f.size;
        }
      }
      for (const [bn, idx] of Object.entries(BLOCK)) {
        const bi = gl.getUniformBlockIndex(p, bn);
        if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, bi, idx);
      }
      gl.deleteShader(a);
      gl.deleteShader(b);
      return o;
    },
    use() {
      o.ready();
      if (cur !== p) {
        gl.useProgram(p);
        cur = p;
      }
      return o;
    },
    tex(k, t) {
      const u = o.units[k];
      if (u === undefined || !t) return o;
      bindTex(u, t.target || gl.TEXTURE_2D, t.t || t);
      return o;
    },
    f(k, x) {
      const l = o.u[k];
      if (l) gl.uniform1f(l, x);
      return o;
    },
    i(k, x) {
      const l = o.u[k];
      if (l) gl.uniform1i(l, x);
      return o;
    },
    v2(k, x, y) {
      const l = o.u[k];
      if (l) gl.uniform2f(l, x, y);
      return o;
    },
    v3(k, v) {
      const l = o.u[k];
      if (l) gl.uniform3f(l, v[0], v[1], v[2]);
      return o;
    },
    v4(k, v) {
      const l = o.u[k];
      if (l) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      return o;
    },
    v4a(k, v) {
      const l = o.u[k];
      if (l) gl.uniform4fv(l, v);
      return o;
    },
    m4(k, m) {
      const l = o.u[k];
      if (l) gl.uniformMatrix4fv(l, false, m);
      return o;
    },
  };
  return o;
}
let cur = null;
export const resetState = () => {
  cur = null;
  bound.length = 0;
  active = -1;
};
const bound = [];
let active = -1;
export function bindTex(u, target, t) {
  if (bound[u] === t) return;
  if (active !== u) {
    gl.activeTexture(gl.TEXTURE0 + u);
    active = u;
  }
  gl.bindTexture(target, t);
  bound[u] = t;
}
export const ATTR = {
  aPos: 0,
  aNrm: 1,
  aTan: 2,
  aUV: 3,
  aCol: 4,
  aJ: 5,
  aW: 6,
  aMor: 7,
  aMorN: 8,
  iA: 9,
  iB: 10,
  iC: 11,
  iD: 12,
};
export const BLOCK = { Frame: 0, Bones: 1 };
const SAMP = new Set([0x8b5e, 0x8b62, 0x8b5f, 0x8dc1, 0x8b60, 0x8dd2, 0x8dd3]);

export function buffer(data, usage = gl.STATIC_DRAW, target = gl.ARRAY_BUFFER) {
  const b = gl.createBuffer();
  gl.bindVertexArray(null);
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, usage);
  return b;
}
/** attrs: [{loc, buf, size, type, norm, stride, off, int, div}] */
export function vao(attrs, ibuf) {
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  for (const a of attrs) {
    gl.bindBuffer(gl.ARRAY_BUFFER, a.buf);
    gl.enableVertexAttribArray(a.loc);
    if (a.int) gl.vertexAttribIPointer(a.loc, a.size, a.type, a.stride || 0, a.off || 0);
    else gl.vertexAttribPointer(a.loc, a.size, a.type, !!a.norm, a.stride || 0, a.off || 0);
    if (a.div) gl.vertexAttribDivisor(a.loc, a.div);
  }
  if (ibuf) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
  gl.bindVertexArray(null);
  return v;
}
const levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
export function tex2D(w, h, ifmt, fmt, type, data = null, o = {}) {
  const t = gl.createTexture();
  bindTex(15, gl.TEXTURE_2D, t);
  if (active !== 15) {
    gl.activeTexture(gl.TEXTURE15);
    active = 15;
  }
  const mips = o.mips ? levels(w, h) : 1;
  gl.texStorage2D(gl.TEXTURE_2D, mips, ifmt, w, h);
  if (data) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, fmt, type, data);
    if (o.mips) gl.generateMipmap(gl.TEXTURE_2D);
  }
  sampler(o);
  return { t, w, h, ifmt, fmt, type };
}
function sampler(o) {
  const T = gl.TEXTURE_2D,
    f = o.filter ?? gl.LINEAR;
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : f);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, o.wrap ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, o.wrapT ?? o.wrap ?? gl.CLAMP_TO_EDGE);
  if (o.aniso && caps.anisoExt)
    gl.texParameterf(T, caps.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, caps.aniso));
}
/** image file -> texture. o.srgb picks an sRGB format so sampling is linear. */
export async function loadTex(url, o = {}) {
  const bmp = await createImageBitmap(await get(url), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = gl.createTexture();
  bindTex(15, gl.TEXTURE_2D, t);
  if (active !== 15) {
    gl.activeTexture(gl.TEXTURE15);
    active = 15;
  }
  const w = bmp.width,
    h = bmp.height;
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texStorage2D(gl.TEXTURE_2D, levels(w, h), o.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.generateMipmap(gl.TEXTURE_2D);
  bmp.close?.();
  sampler({ mips: true, wrap: o.wrap ?? gl.REPEAT, aniso: o.aniso ?? 4 });
  return { t, w, h };
}
export function target(w, h, ifmt, fmt, type, o = {}) {
  const tx = tex2D(w, h, ifmt, fmt, type, null, o),
    f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx.t, 0);
  if (o.depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, o.depth.t, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    ...tx,
    f,
    ok,
    free() {
      gl.deleteTexture(tx.t);
      gl.deleteFramebuffer(f);
      const i = bound.indexOf(tx.t);
      if (i >= 0) bound[i] = null;
    },
  };
}
export function depthTex(w, h, o = {}) {
  const t = gl.createTexture();
  bindTex(15, gl.TEXTURE_2D, t);
  if (active !== 15) {
    gl.activeTexture(gl.TEXTURE15);
    active = 15;
  }
  gl.texStorage2D(gl.TEXTURE_2D, 1, o.ifmt ?? gl.DEPTH_COMPONENT24, w, h);
  const f = o.compare ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (o.compare) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  }
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    t,
    w,
    h,
    f: fb,
    free() {
      gl.deleteTexture(t);
      gl.deleteFramebuffer(fb);
      const i = bound.indexOf(t);
      if (i >= 0) bound[i] = null;
    },
  };
}
let fsVAO = null;
export function fullscreen() {
  if (!fsVAO) fsVAO = gl.createVertexArray();
  gl.bindVertexArray(fsVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
export const FSV = `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
