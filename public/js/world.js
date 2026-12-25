// The place itself. Pure data + maths, shared by the browser and the server, identical for everyone.
import { rng, smooth, lerp, clamp, fbm2, noise2 } from './math.js';
export const WL = -0.62,
  BOUND = 56,
  FIRE = [0, 0, 0];
export const shoreZ = x => -15.8 + 2.0 * Math.sin(x * 0.085 + 0.8) + 1.1 * Math.sin(x * 0.23 + 2.0) - x * x * 0.0045;
export const DOCK = { x: 3.4, z0: 0, z1: 0, y: WL + 0.42, w: 1.5 };
DOCK.z0 = shoreZ(DOCK.x) + 1.35;
DOCK.z1 = DOCK.z0 - 4.2;
const pathX = z => 1.6 * Math.sin(z * 0.13) - 1.2 * smooth(10, 40, z);

export function ground(x, z) {
  const r = Math.hypot(x, z),
    s = shoreZ(x) - z;
  let h =
    (fbm2(x * 0.055 + 5, z * 0.055 + 9, 4) - 0.5) * 2.1 * smooth(8, 28, r) +
    (fbm2(x * 0.33 + 40, z * 0.33 + 12, 3) - 0.5) * 0.2 * smooth(1.6, 8, r);
  h += smooth(16, 85, r) * 11 * smooth(-6, -36, s);
  h += -0.07 * smooth(0.75, 0.2, r); // fire pit hollow
  const pd = Math.abs(x - pathX(z));
  if (z > 4) h = lerp(h, h - 0.1, smooth(1.4, 0.3, pd) * smooth(4, 8, z));
  const t = smooth(-12, 0.6, s);
  h = lerp(h, WL + 0.02, t);
  if (s > 0) h -= Math.min(4, s * 0.16 + s * s * 0.012);
  return h;
}
/** surface you actually stand on (dock included) */
export function floorAt(x, z) {
  return onDock(x, z) ? DOCK.y : ground(x, z);
}
export const onDock = (x, z, m = 0) => Math.abs(x - DOCK.x) < DOCK.w / 2 + m && z < DOCK.z0 + 0.1 && z > DOCK.z1 - m;
export const inLake = (x, z) => shoreZ(x) - z;

const face = (x, z, tx = 0, tz = 0) => Math.atan2(tx - x, tz - z);
const P = (n, x, z, yaw = 0, o = {}) => ({ n, x, z, yaw, y: o.y ?? ground(x, z), s: o.s ?? 1, ...o });

// ---- seats around the fire. yaw is the way you face.
export const SEATS = [];
export const PROPS = [];
export const COL = []; // COL: capsules [x0,z0,x1,z1,r]
const cap = (x0, z0, x1, z1, r) => COL.push([x0, z0, x1, z1, r]);
const LOGS = [
  [-57, 0],
  [57, 1],
  [-119, 2],
  [119, 0],
  [180, 1],
];
for (const [deg, v] of LOGS) {
  const a = (deg * Math.PI) / 180,
    R = 2.42,
    x = Math.sin(a) * R,
    z = Math.cos(a) * R,
    f = face(x, z),
    y = ground(x, z);
  PROPS.push(P('log' + v, x, z, f, { y: y + 0.195 }));
  const c = Math.cos(f),
    s = Math.sin(f);
  cap(x - c * 0.9, z + s * 0.9, x + c * 0.9, z - s * 0.9, 0.24);
  for (const o of [-0.46, 0.46])
    SEATS.push({ x: x + c * o + s * 0.03, z: z - s * o + c * 0.03, y: y + 0.385, yaw: f, kind: 'log' });
}
for (const deg of [-19, 19]) {
  const a = (deg * Math.PI) / 180,
    R = 2.85,
    x = Math.sin(a) * R,
    z = Math.cos(a) * R,
    f = face(x, z),
    y = ground(x, z);
  PROPS.push(P('chair', x, z, f, { y }));
  cap(x, z, x, z, 0.32);
  SEATS.push({ x: x + Math.sin(f) * 0.02, z: z + Math.cos(f) * 0.02, y: y + 0.4, yaw: f, kind: 'chair' });
}
for (const o of [-0.36, 0.36])
  SEATS.push({ x: DOCK.x + o, z: DOCK.z1 + 0.06, y: DOCK.y + 0.03, yaw: Math.PI, kind: 'dock' });

// ---- fire ring
{
  const r = rng(6),
    n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + r() * 0.12,
      R = 0.6 + r() * 0.05,
      x = Math.sin(a) * R,
      z = Math.cos(a) * R;
    PROPS.push(P('stone' + (i % 5), x, z, r() * 6.28, { s: 0.125 + r() * 0.045, y: ground(x, z) + 0.045 }));
  }
  cap(0, 0, 0, 0, 0.82);
}

// ---- camp furniture
const A = (n, x, z, yaw, r, o) => {
  const p = P(n, x, z, yaw, o);
  PROPS.push(p);
  if (r) cap(x, z, x, z, r);
  return p;
};
export const TENTS = [
  A('tentA', -6.7, 2.9, face(-6.7, 2.9), 0, { glow: 0.9 }),
  A('dome', 6.4, 4.4, face(6.4, 4.4), 1.35, { glow: 0.35 }),
  A('tentA', -5.9, -5.7, face(-5.9, -5.7) + 0.25, 0, { glow: 0, tint: [0.8, 0.92, 0.78] }),
];
for (const t of TENTS)
  if (t.n === 'tentA') {
    const c = Math.cos(t.yaw),
      s = Math.sin(t.yaw);
    for (const o of [-0.62, 0.62])
      cap(t.x + c * o - s * 1.2, t.z - s * o - c * 1.2, t.x + c * o + s * 1.15, t.z - s * o + c * 1.15, 0.45);
    cap(t.x - c * 0.6 - s * 1.35, t.z + s * 0.6 - c * 1.35, t.x + c * 0.6 - s * 1.35, t.z - s * 0.6 - c * 1.35, 0.22);
  }
export const CRATE = A('crate', 4.15, 2.35, -0.5, 0.42);
export const COOLER = A('cooler', -3.95, 1.05, face(-3.95, 1.05) + 0.2, 0.42);
export const PILE = A('woodpile', 6.9, -2.2, face(6.9, -2.2) + 1.2, 0.55);
export const STUMP = A('stump', 5.6, -4.6, 0.4, 0.42);
{
  const c = Math.cos(PILE.yaw),
    s = Math.sin(PILE.yaw);
  cap(PILE.x - c * 0.55, PILE.z + s * 0.55, PILE.x + c * 0.55, PILE.z - s * 0.55, 0.36);
}
A('pack', -4.75, 2.2, 2.2, 0.26);
A('pack', 5.05, 3.0, -1.2, 0.26, { tint: [0.55, 0.85, 0.95], s: 0.95 });
A('mug', -3.8, 1.12, 0.7, 0, { y: COOLER.y + 0.394 });
A('mug', -4.12, 0.98, 2.7, 0, { y: COOLER.y + 0.394, tint: [1, 0.62, 0.5] });
export const KETTLE = A('kettle', 0.6, 0.52, -0.5, 0, { y: ground(0.6, 0.52) + 0.1, s: 0.95 });
A('drum', 4.55, 1.7, 0.3, 0.2);
A('guitar', 4.02, 2.02, 0, 0, { lean: true });
A('banjo', 4.42, 2.16, 0, 0, { lean: true });
export const LANTERNS = [
  { x: 4.24, z: 2.47, y: CRATE.y + 0.31, i: 0.75 },
  { x: DOCK.x + 0.66, z: DOCK.z1 + 0.2, y: DOCK.y + 0.02, i: 0.9 },
  { x: -4.95, z: 2.55, y: ground(-4.95, 2.55) + 0.01, i: 0.65 },
  { x: 6.62, z: -4.05, y: ground(6.62, -4.05) + 0.01, i: 1.25 },
];
for (const l of LANTERNS) PROPS.push({ n: 'lantern', x: l.x, z: l.z, y: l.y, yaw: l.x, s: 1 });
PROPS.push({ n: 'dock', x: DOCK.x, z: DOCK.z1, y: DOCK.y - 0.018, yaw: 0, s: 1 });
{
  const x = 8.4,
    z = shoreZ(8.4) + 0.9;
  A('canoe', x, z, 0.5, 0, { y: ground(x, z) - 0.02 });
  cap(x - Math.sin(0.5) * 1.7, z - Math.cos(0.5) * 1.7, x + Math.sin(0.5) * 1.7, z + Math.cos(0.5) * 1.7, 0.42);
}
export const SIGN = A('sign', -2.35, 11.6, 0.22, 0);
{
  const c = Math.cos(0.22),
    s = Math.sin(0.22);
  cap(SIGN.x - c * 0.78, SIGN.z + s * 0.78, SIGN.x + c * 0.78, SIGN.z - s * 0.78, 0.12);
}
export const SPAWN = { x: 0.4, z: 9.6, yaw: Math.PI };

// ---- forest
export const TREES = [],
  PLANTS = [],
  ROCKS = [];
const clearing = (x, z) => 9.6 + 2.4 * (noise2(Math.atan2(x, z) * 2.2 + 9, 3.3) - 0.5) * 2;
const pathD = (x, z) => (z > 3 ? Math.abs(x - pathX(z)) : 99);
{
  const r = rng(2024),
    grid = new Map(),
    key = (x, z) => Math.floor(x / 3) + ',' + Math.floor(z / 3);
  const near = (x, z, d) => {
    const cx = Math.floor(x / 3),
      cz = Math.floor(z / 3);
    for (let i = -2; i < 3; i++)
      for (let j = -2; j < 3; j++)
        for (const t of grid.get(cx + i + ',' + (cz + j)) || [])
          if (Math.hypot(t.x - x, t.z - z) < d + t.pad) return true;
    return false;
  };
  const put = (n, x, z, s, pad) => {
    const t = { n, x, z, s, yaw: r() * 6.28, y: ground(x, z) - 0.05, pad };
    TREES.push(t);
    const k = key(x, z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(t);
    if (n !== 'young') COL.push([x, z, x, z, { spruce: 0.3, pine: 0.34, fir: 0.25 }[n] * s + 0.12]);
    else COL.push([x, z, x, z, 0.2]);
  };
  // placed by eye: frames for the lake view and firelit faces of the clearing
  for (const [n, x, z, s, p] of [
    ['spruce', -8.6, -9.6, 1.05, 1],
    ['pine', 10.2, -8.8, 1.1, 1],
    ['pine', -10.6, -1.6, 1, 1],
    ['fir', 10.4, 1.0, 0.95, 1],
    ['spruce', -9.6, 7.6, 1.1, 1],
    ['fir', 9.3, 8.6, 1, 1],
    ['pine', 5.4, 10.8, 1.05, 1],
    ['fir', -5.6, 10.4, 0.9, 1],
    ['young', -8.3, -2.9, 1.0, 0],
    ['young', 8.6, -0.4, 0.85, 0],
    ['young', -8.0, 5.6, 0.8, 0],
    ['young', 7.7, -6.3, 1.15, 0],
    ['young', 3.9, 8.9, 0.9, 0],
    ['young', -11.0, -8.9, 1.2, 0],
    ['young', 11.6, -6.2, 1, 0],
  ])
    put(n, x, z, s, p);
  for (let i = 0; i < 9000 && TREES.length < 460; i++) {
    const R = 10 + Math.sqrt(r()) * 72,
      a = r() * 6.2832,
      x = Math.sin(a) * R,
      z = Math.cos(a) * R;
    if (R < clearing(x, z) + 1.2 || inLake(x, z) > -2.6 || pathD(x, z) < 1.7) continue;
    if (TENTS.some(t => Math.hypot(t.x - x, t.z - z) < 3) || Math.hypot(PILE.x - x, PILE.z - z) < 2) continue;
    const q = noise2(x * 0.06 + 31, z * 0.06 + 7),
      n = r() < 0.16 ? 'young' : q < 0.4 ? 'pine' : q < 0.62 ? 'fir' : 'spruce',
      sp = n === 'young' ? 1.0 : 1.75 + R * 0.012;
    if (near(x, z, sp)) continue;
    put(n, x, z, 0.74 + r() * 0.5, n === 'young' ? 0 : 0.5);
  }
  const lakeOK = (x, z) => inLake(x, z) < -1.2,
    free = (x, z, m) =>
      pathD(x, z) > m &&
      lakeOK(x, z) &&
      !TENTS.some(t => Math.hypot(t.x - x, t.z - z) < 1.75) &&
      Math.hypot(PILE.x - x, PILE.z - z) > 1 &&
      Math.hypot(STUMP.x - x, STUMP.z - z) > 0.8;
  // undergrowth: kind 0 fern, 1 dry fern, 2 green grass, 3 dry grass, 4 short grass, 5 shrub
  for (let i = 0; i < 5200; i++) {
    const R = 5.2 + Math.pow(r(), 0.8) * 38,
      a = r() * 6.2832,
      x = Math.sin(a) * R,
      z = Math.cos(a) * R;
    if (!free(x, z, 0.9 + r() * 0.7)) continue;
    const d = noise2(x * 0.22 + 3, z * 0.22 + 8),
      edge = smooth(5, 9.5, R);
    if (r() > edge * (d * 1.5 - 0.15)) continue;
    const w = noise2(x * 0.12 + 50, z * 0.12 + 60),
      k =
        R < 9.5
          ? r() < 0.62
            ? 4
            : r() < 0.5
              ? 2
              : 3
          : w > 0.52
            ? r() < 0.75
              ? r() < 0.82
                ? 0
                : 1
              : 5
            : r() < 0.5
              ? 2
              : r() < 0.55
                ? 3
                : r() < 0.5
                  ? 4
                  : 5;
    PLANTS.push({
      x,
      z,
      y: ground(x, z) - 0.02,
      k,
      s: (0.75 + r() * 0.6) * [0.62, 0.55, 0.52, 0.55, 0.34, 0.8][k],
      yaw: r() * 6.28,
      r: r(),
      R,
    });
  }
  for (let i = 0; i < 260; i++) {
    const x = -46 + r() * 92,
      z = shoreZ(x) + 0.1 + Math.pow(r(), 2) * 2.2;
    if (Math.abs(x - DOCK.x) < 1.6 || (Math.abs(x) > 40 && r() < 0.4) || Math.abs(x - 8.4) < 1.6) continue;
    if (noise2(x * 0.3 + 70, 4) < 0.46) continue;
    PLANTS.push({
      x,
      z,
      y: ground(x, z) - 0.03,
      k: r() < 0.7 ? 3 : 2,
      s: 0.7 + r() * 0.5,
      yaw: r() * 6.28,
      r: r(),
      R: Math.hypot(x, z),
    });
  }
  for (let i = 0; i < 120 && ROCKS.length < 46; i++) {
    const shore = i % 2,
      R = 11 + r() * 38,
      a = r() * 6.28;
    let x = Math.sin(a) * R,
      z = Math.cos(a) * R;
    if (shore) {
      x = -34 + r() * 68;
      z = shoreZ(x) - 0.5 + r() * 1.8;
      if (Math.abs(x - DOCK.x) < 2.2 || Math.abs(x - 8.4) < 2.3) continue;
    } else if (!free(x, z, 1.8) || near(x, z, 0.6)) continue;
    const s = shore ? 0.16 + Math.pow(r(), 2) * 0.6 : 0.25 + Math.pow(r(), 2) * 0.9;
    ROCKS.push({ n: 'boulder' + (i % 3), x, z, y: ground(x, z) + s * 0.05, yaw: r() * 6.28, s });
    if (s > 0.25) COL.push([x, z, x, z, s * 0.85]);
  }
}
// ---- collision: push a circle out of every capsule it overlaps
const HASH = new Map(),
  CELL = 4;
COL.forEach((c, i) => {
  const x0 = Math.min(c[0], c[2]) - c[4] - 0.5,
    x1 = Math.max(c[0], c[2]) + c[4] + 0.5,
    z0 = Math.min(c[1], c[3]) - c[4] - 0.5,
    z1 = Math.max(c[1], c[3]) + c[4] + 0.5;
  for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++)
    for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) {
      const k = a * 1000 + b;
      if (!HASH.has(k)) HASH.set(k, []);
      HASH.get(k).push(i);
    }
});
export function collide(x, z, rad = 0.28, water = true) {
  for (let it = 0; it < 2; it++)
    for (const i of HASH.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)) || []) {
      const c = COL[i],
        dx = c[2] - c[0],
        dz = c[3] - c[1],
        l = dx * dx + dz * dz,
        t = l ? clamp(((x - c[0]) * dx + (z - c[1]) * dz) / l) : 0,
        px = x - c[0] - dx * t,
        pz = z - c[1] - dz * t,
        d = Math.hypot(px, pz),
        m = c[4] + rad;
      if (d < m) {
        if (d < 1e-4) {
          x += m;
          continue;
        }
        x += (px / d) * (m - d);
        z += (pz / d) * (m - d);
      }
    }
  const R = Math.hypot(x, z);
  if (R > BOUND) {
    x *= BOUND / R;
    z *= BOUND / R;
  }
  if (water && !onDock(x, z, 0.02)) {
    const s = inLake(x, z);
    if (s > 1.9) {
      const inX = Math.abs(x - DOCK.x) < DOCK.w / 2 + 0.5 && z > DOCK.z1 - 0.6;
      if (inX) {
        x = clamp(x, DOCK.x - DOCK.w / 2, DOCK.x + DOCK.w / 2);
        z = Math.max(z, DOCK.z1);
      } else z = shoreZ(x) - 1.9;
    }
  }
  return [x, z];
}
/** 0..1 ground weights at a point: dirt, shore, moss, occlusion */
export function splat(x, z) {
  const r = Math.hypot(x, z),
    n = noise2(x * 0.9 + 5, z * 0.9 + 2) * 0.6 + noise2(x * 2.3, z * 2.3 + 9) * 0.4,
    s = inLake(x, z);
  let d = 0.92 * smooth(3.9, 1.5, r + (n - 0.5) * 2.6);
  d = Math.max(d, smooth(1.35, 0.35, pathD(x, z) + (n - 0.5) * 0.9) * smooth(2, 5, z) * 0.95);
  const toDock = (a, b) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
  };
  d = Math.max(
    d,
    0.85 * smooth(1.0, 0.2, toDock([1, -3], [DOCK.x, DOCK.z0]) + (n - 0.5) * 0.8),
    0.8 * smooth(1.1, 0.2, toDock([3, -1], [PILE.x - 0.6, PILE.z]) + (n - 0.5) * 0.8),
    0.9 * smooth(1.5, 0.5, Math.hypot(x - STUMP.x, z - STUMP.z) + (n - 0.5)),
  );
  for (const t of TENTS)
    d = Math.max(
      d,
      0.75 * smooth(1.6, 0.6, Math.hypot(x - t.x - Math.sin(t.yaw) * 1.6, z - t.z - Math.cos(t.yaw) * 1.6) + (n - 0.5)),
    );
  const sh = smooth(-2.6, -0.5, s + (n - 0.5) * 1.8);
  const moss = smooth(0.42, 0.66, fbm2(x * 0.16 + 20, z * 0.16 + 3, 3)) * smooth(5, 12, r);
  let ao = 1;
  for (const t of TENTS) ao *= 1 - 0.75 * smooth(1.75, 0.9, Math.hypot(x - t.x, z - t.z));
  for (const [deg] of LOGS) {
    const a = (deg * Math.PI) / 180,
      lx = Math.sin(a) * 2.42,
      lz = Math.cos(a) * 2.42,
      c = Math.cos(a),
      q = Math.sin(a),
      u = clamp((x - lx) * c - (z - lz) * q, -0.95, 0.95),
      dd = Math.hypot(x - lx - c * u, z - lz + q * u);
    ao *= 1 - 0.62 * smooth(0.34, 0.1, dd);
  }
  return [d * (1 - sh), sh, moss, ao];
}
