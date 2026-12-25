// Small column-major matrix / vector / quaternion kit.
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export const wrapPi = a => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash1 = n => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  norm: a => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

export const m4 = {
  id: () => {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  },
  mul(a, b, o = new Float32Array(16)) {
    for (let c = 0; c < 4; c++) {
      const x = b[c * 4],
        y = b[c * 4 + 1],
        z = b[c * 4 + 2],
        w = b[c * 4 + 3];
      for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w;
    }
    return o;
  },
  persp(fovy, asp, n, f, o = new Float32Array(16)) {
    const t = 1 / Math.tan(fovy / 2);
    return m4.perspTan((1 / t) * asp, 1 / t, n, f, o);
  },
  perspTan(tx, ty, n, f, o = new Float32Array(16)) {
    o.fill(0);
    o[0] = 1 / tx;
    o[5] = 1 / ty;
    o[10] = (f + n) / (n - f);
    o[11] = -1;
    o[14] = (2 * f * n) / (n - f);
    return o;
  },
  ortho(l, r, b, t, n, f, o = new Float32Array(16)) {
    o.fill(0);
    o[0] = 2 / (r - l);
    o[5] = 2 / (t - b);
    o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l);
    o[13] = -(t + b) / (t - b);
    o[14] = -(f + n) / (f - n);
    o[15] = 1;
    return o;
  },
  look(e, c, up = [0, 1, 0], o = new Float32Array(16)) {
    const z = v3.norm(v3.sub(e, c));
    let x = v3.cross(up, z);
    if (v3.len(x) < 1e-5) x = [1, 0, 0];
    x = v3.norm(x);
    const y = v3.cross(z, x);
    o[0] = x[0];
    o[1] = y[0];
    o[2] = z[0];
    o[3] = 0;
    o[4] = x[1];
    o[5] = y[1];
    o[6] = z[1];
    o[7] = 0;
    o[8] = x[2];
    o[9] = y[2];
    o[10] = z[2];
    o[11] = 0;
    o[12] = -v3.dot(x, e);
    o[13] = -v3.dot(y, e);
    o[14] = -v3.dot(z, e);
    o[15] = 1;
    return o;
  },
  inv(m, o = new Float32Array(16)) {
    const a = m,
      b00 = a[0] * a[5] - a[1] * a[4],
      b01 = a[0] * a[6] - a[2] * a[4],
      b02 = a[0] * a[7] - a[3] * a[4],
      b03 = a[1] * a[6] - a[2] * a[5],
      b04 = a[1] * a[7] - a[3] * a[5],
      b05 = a[2] * a[7] - a[3] * a[6],
      b06 = a[8] * a[13] - a[9] * a[12],
      b07 = a[8] * a[14] - a[10] * a[12],
      b08 = a[8] * a[15] - a[11] * a[12],
      b09 = a[9] * a[14] - a[10] * a[13],
      b10 = a[9] * a[15] - a[11] * a[13],
      b11 = a[10] * a[15] - a[11] * a[14];
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!d) return o;
    d = 1 / d;
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d;
    o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
    o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d;
    o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d;
    o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
    o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d;
    o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d;
    o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
    o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d;
    o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d;
    o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
    o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d;
    o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    return o;
  },
  /** translation + yaw + uniform (or per-axis) scale */
  trs(t, yaw = 0, s = 1, o = new Float32Array(16)) {
    const c = Math.cos(yaw),
      n = Math.sin(yaw),
      sx = s[0] ?? s,
      sy = s[1] ?? s,
      sz = s[2] ?? s;
    o[0] = c * sx;
    o[1] = 0;
    o[2] = -n * sx;
    o[3] = 0;
    o[4] = 0;
    o[5] = sy;
    o[6] = 0;
    o[7] = 0;
    o[8] = n * sz;
    o[9] = 0;
    o[10] = c * sz;
    o[11] = 0;
    o[12] = t[0];
    o[13] = t[1];
    o[14] = t[2];
    o[15] = 1;
    return o;
  },
  fromTQ(t, q, s = 1, o = new Float32Array(16)) {
    const [x, y, z, w] = q,
      x2 = x + x,
      y2 = y + y,
      z2 = z + z,
      xx = x * x2,
      xy = x * y2,
      xz = x * z2,
      yy = y * y2,
      yz = y * z2,
      zz = z * z2,
      wx = w * x2,
      wy = w * y2,
      wz = w * z2;
    o[0] = (1 - yy - zz) * s;
    o[1] = (xy + wz) * s;
    o[2] = (xz - wy) * s;
    o[3] = 0;
    o[4] = (xy - wz) * s;
    o[5] = (1 - xx - zz) * s;
    o[6] = (yz + wx) * s;
    o[7] = 0;
    o[8] = (xz + wy) * s;
    o[9] = (yz - wx) * s;
    o[10] = (1 - xx - yy) * s;
    o[11] = 0;
    o[12] = t[0];
    o[13] = t[1];
    o[14] = t[2];
    o[15] = 1;
    return o;
  },
  pt: (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ],
  dir: (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ],
  /** place with a quaternion and per-axis scale */
  trq(t, q, s) {
    const [x, y, z, w] = q,
      [a, b, c] = s;
    return new Float32Array([
      (1 - 2 * (y * y + z * z)) * a,
      2 * (x * y + z * w) * a,
      2 * (x * z - y * w) * a,
      0,
      2 * (x * y - z * w) * b,
      (1 - 2 * (x * x + z * z)) * b,
      2 * (y * z + x * w) * b,
      0,
      2 * (x * z + y * w) * c,
      2 * (y * z - x * w) * c,
      (1 - 2 * (x * x + y * y)) * c,
      0,
      t[0],
      t[1],
      t[2],
      1,
    ]);
  },
  /** clip-space project -> [ndc x, ndc y, w] */
  proj: (m, p) => {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [
      (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
      (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w,
      w,
    ];
  },
};

export const qt = {
  id: () => [0, 0, 0, 1],
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  conj: a => [-a[0], -a[1], -a[2], a[3]],
  axis: (x, y, z, a) => {
    const s = Math.sin(a / 2),
      l = Math.hypot(x, y, z) || 1;
    return [(x / l) * s, (y / l) * s, (z / l) * s, Math.cos(a / 2)];
  },
  rot: (q, v) => {
    const [x, y, z, w] = q,
      tx = 2 * (y * v[2] - z * v[1]),
      ty = 2 * (z * v[0] - x * v[2]),
      tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  },
  norm: a => {
    const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l, a[3] / l];
  },
  nlerp: (a, b, t) => {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    return qt.norm([
      a[0] + (b[0] * s - a[0]) * t,
      a[1] + (b[1] * s - a[1]) * t,
      a[2] + (b[2] * s - a[2]) * t,
      a[3] + (b[3] * s - a[3]) * t,
    ]);
  },
  /** shortest arc from unit a to unit b */
  arc: (a, b) => {
    const d = v3.dot(a, b);
    if (d < -0.9999) {
      const p = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0],
        c = v3.norm(v3.cross(a, p));
      return [c[0], c[1], c[2], 0];
    }
    const c = v3.cross(a, b);
    return qt.norm([c[0], c[1], c[2], 1 + d]);
  },
  /** quaternion from orthonormal basis columns */
  basis: (x, y, z) => {
    const m00 = x[0],
      m10 = x[1],
      m20 = x[2],
      m01 = y[0],
      m11 = y[1],
      m21 = y[2],
      m02 = z[0],
      m12 = z[1],
      m22 = z[2],
      tr = m00 + m11 + m22;
    let s;
    if (tr > 0) {
      s = Math.sqrt(tr + 1) * 2;
      return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
    }
    if (m00 > m11 && m00 > m22) {
      s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    }
    if (m11 > m22) {
      s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
    }
    s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  },
};

/** frustum planes from a view-projection matrix; test spheres against them */
export function frustum(m) {
  const p = [];
  for (const [i, s] of [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [2, 1],
    [2, -1],
  ]) {
    const a = [m[3] + s * m[i], m[7] + s * m[4 + i], m[11] + s * m[8 + i], m[15] + s * m[12 + i]],
      l = Math.hypot(a[0], a[1], a[2]);
    p.push(a.map(x => x / l));
  }
  return p;
}
export function inFrustum(p, x, y, z, r) {
  for (let i = 0; i < 6; i++) {
    const a = p[i];
    if (a[0] * x + a[1] * y + a[2] * z + a[3] < -r) return false;
  }
  return true;
}

/** value noise used by both terrain height and prop scatter (CPU side) */
const P = new Float32Array(65536);
{
  const r = rng(77);
  for (let i = 0; i < 65536; i++) P[i] = r();
}
const h2 = (x, y) => P[((x & 255) << 8) | (y & 255)];
export function noise2(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let fx = x - xi,
    fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), fx), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), fx), fy);
}
export function fbm2(x, y, o = 4) {
  let a = 0.5,
    s = 0,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise2(x, y);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.01 + 9.7;
  }
  return s / n;
}
