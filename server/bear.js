// The bear. It comes when the fire dies or the fun does. Fire, noise, music and a light in its eyes send it away.
import { BEAR as S, fireRing } from '../public/js/rules.js';
import { collide, inLake, onDock, COOLER, DOCK } from '../public/js/world.js';
import { wrapPi, clamp } from '../public/js/math.js';

const rnd = (a, b) => a + Math.random() * (b - a),
  // seconds until it first turns up, when everyone is having fun. With no fun and no fire they pass three times as fast
  FIRST = () => rnd(330, 500);

// A map of where a bear fits, half a metre to a square, so it can walk round logs, tents and trees.
const CELL = 0.5,
  N = 180,
  HALF = (N * CELL) / 2,
  mid = i => (i + 0.5) * CELL - HALF,
  cell = (x, z) => {
    const i = Math.floor((x + HALF) / CELL),
      j = Math.floor((z + HALF) / CELL);
    return i < 1 || j < 1 || i > N - 2 || j > N - 2 ? -1 : j * N + i;
  },
  FITS = new Uint8Array(N * N),
  from = new Int32Array(N * N),
  line = new Int32Array(N * N),
  STEPS = [1, -1, N, -N, N + 1, N - 1, 1 - N, -N - 1];
for (let j = 1; j < N - 1; j++)
  for (let i = 1; i < N - 1; i++) {
    const x = mid(i),
      z = mid(j),
      [a, b] = collide(x, z, 0.5);
    FITS[j * N + i] = Math.hypot(a - x, b - z) < 0.05 && inLake(x, z) < -0.5 ? 1 : 0;
  }
/** can it walk straight there? The last step doesn't count, because people sit on things */
const clear = (x0, z0, x1, z1, ring, last = 1.3) => {
  const d = Math.hypot(x1 - x0, z1 - z0);
  for (let s = 0.4; s < d - last; s += 0.35) {
    const x = x0 + ((x1 - x0) * s) / d,
      z = z0 + ((z1 - z0) * s) / d;
    if (!FITS[cell(x, z)] || Math.hypot(x, z) < ring) return false;
  }
  return true;
};
/** where to head first on the way from one place to another, or null if there is no way */
export function way(x0, z0, x1, z1, ring = 0) {
  if (clear(x0, z0, x1, z1, ring)) return [x1, z1];
  const end = cell(x1, z1),
    a = cell(x0, z0);
  if (end < 0 || a < 0) return [x1, z1];
  from.fill(-1);
  let n = 0;
  from[end] = end;
  line[n++] = end;
  for (let q = 0; q < n && from[a] < 0; q++) {
    const c = line[q];
    for (const s of STEPS) {
      const e = c + s;
      if (from[e] >= 0) continue;
      const i = e % N,
        j = (e / N) | 0;
      if (i < 1 || j < 1 || i > N - 2 || j > N - 2) continue;
      const x = mid(i),
        z = mid(j);
      if (e !== a && !FITS[e] && Math.hypot(x - x1, z - z1) > 1.3 && Math.hypot(x - x0, z - z0) > 0.8) continue;
      if (Math.hypot(x, z) < ring && e !== a) continue;
      from[e] = c;
      line[n++] = e;
    }
  }
  if (from[a] < 0) return null;
  // the furthest point along the way that it can walk straight to
  let c = a,
    best = null;
  for (let k = 0; k < 24 && c !== end; k++) {
    c = from[c];
    const x = mid(c % N),
      z = mid((c / N) | 0);
    if (k < 2 || clear(x0, z0, x, z, ring, 0)) best = [x, z];
    else break;
  }
  return best || [x1, z1];
}

export class Bear {
  constructor(camp) {
    this.c = camp;
    this.st = S.gone;
    this.x = 0;
    this.z = 40;
    this.yaw = Math.PI;
    this.sp = 0;
    this.t = 0;
    this.next = FIRST();
    this.fear = 0;
    this.victim = 0;
    this.stay = 0;
    this.wayT = 0;
  }
  get here() {
    return this.st !== S.gone;
  }
  set(st) {
    this.st = st;
    this.t = 0;
    this.via = null;
    this.c.cast({ t: 'bear', st, v: this.victim });
  }
  /** noise and light push it away. d: distance to whoever made it */
  spook(amount, x, z) {
    if (!this.here || this.st === S.flee) return;
    const d = Math.hypot(this.x - x, this.z - z);
    this.fear += amount * clamp(1.5 - d / 22, 0.15, 1);
  }
  come() {
    // from the woods, on the side with the fewest people looking
    const a = rnd(-1.9, 1.9),
      r = 40;
    this.x = Math.sin(a) * r;
    this.z = Math.cos(a) * r;
    [this.x, this.z] = collide(this.x, this.z, 0.6);
    this.yaw = Math.atan2(-this.x, -this.z);
    this.fear = 0;
    this.victim = 0;
    this.stay = rnd(80, 130); // seconds before it gets bored
    this.spot = [Math.sin(a + rnd(-0.4, 0.4)) * rnd(13, 17), Math.cos(a + rnd(-0.4, 0.4)) * rnd(13, 17)];
    this.set(S.prowl);
  }
  go(tx, tz, v, dt, ring) {
    const d = Math.hypot(tx - this.x, tz - this.z);
    if (onDock(tx, tz, 0.4)) [tx, tz] = [DOCK.x, DOCK.z0 + 1.4]; // it won't walk on planks, so it waits where they start
    if ((this.wayT -= dt) < 0 || !this.via) {
      this.wayT = 0.4;
      this.via = way(this.x, this.z, tx, tz, ring > 0 ? ring + 0.3 : 0) || [this.x, this.z];
    }
    let dx = this.via[0] - this.x,
      dz = this.via[1] - this.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.35) this.wayT = 0; // there already, so look for the next stretch
    if (l < 0.05) {
      this.sp *= 0.9;
      return d;
    }
    dx /= l;
    dz /= l;
    const r = Math.hypot(this.x, this.z) || 1,
      ux = this.x / r,
      uz = this.z / r;
    if (ring > 0) {
      const lim = ring + 0.5;
      if (r < lim + 2.5) {
        const inw = -(dx * ux + dz * uz);
        if (inw > 0) {
          const k = clamp((lim + 2.5 - r) / 2.5),
            s = dx * uz - dz * ux >= 0 ? 1 : -1;
          dx += ux * inw * k + uz * s * k * 0.9;
          dz += uz * inw * k - ux * s * k * 0.9;
        }
        if (r < lim) {
          dx += ux * 1.2;
          dz += uz * 1.2;
        }
      }
    }
    if (inLake(this.x, this.z) > -0.6) dz += 1.5;
    const want = Math.atan2(dx, dz),
      turn = v > 3 ? 4.2 : 2.4;
    this.yaw = wrapPi(this.yaw + clamp(wrapPi(want - this.yaw), -turn * dt, turn * dt));
    const al = clamp(Math.cos(wrapPi(want - this.yaw)), 0.15, 1);
    this.sp += (v * al - this.sp) * Math.min(1, dt * 3);
    let nx = this.x + Math.sin(this.yaw) * this.sp * dt,
      nz = this.z + Math.cos(this.yaw) * this.sp * dt;
    if (Math.hypot(nx, nz) < 52) [nx, nz] = collide(nx, nz, 0.55);
    this.x = nx;
    this.z = nz;
    return d;
  }
  pick(max) {
    // whoever strayed furthest from the fire
    let b = null,
      s = -1;
    for (const p of this.c.P.values()) {
      if (p.out || p.mode === 3) continue;
      const r = Math.hypot(p.x, p.z),
        d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d > max) continue;
      const k = r * 1.4 - d * 0.6 + (p.quiet > 25 ? 5 : 0) + 20;
      if (k > s) {
        s = k;
        b = p;
      }
    }
    return b;
  }
  tick(dt) {
    const C = this.c,
      lvl = C.level,
      ring = fireRing(lvl),
      n = C.P.size;
    this.t += dt;
    this.stay -= dt;
    this.fear = Math.max(0, this.fear - dt * 0.12);
    if (this.st !== S.gone && this.st !== S.flee && this.fear > 1) {
      this.victim = 0;
      this.set(S.flee);
      C.cast({ t: 'say', k: 'scared' });
      C.fun(0.15);
    }
    if (!n) {
      if (this.here) {
        this.st = S.gone;
        this.next = FIRST();
      }
      return;
    }
    switch (this.st) {
      case S.gone: {
        this.sp = 0;
        const dull = clamp(1 - C.mood) * 0.9 + clamp(0.6 - lvl, 0, 0.6) * 2.2;
        this.next -= dt * (1 + Math.min(1, dull) * 2.4);
        if (this.next < 0) {
          this.come();
          C.cast({ t: 'say', k: lvl < 0.42 ? 'dark' : C.mood < 0.4 ? 'quiet' : 'rustle' });
        }
        break;
      }
      case S.prowl:
        if (this.go(...this.spot, 1.05, dt, ring) < 1.2 || this.t > 45) this.set(S.watch);
        break;
      case S.watch: {
        this.sp *= 0.9;
        const v = this.pick(60);
        if (v)
          this.yaw = wrapPi(
            this.yaw + clamp(wrapPi(Math.atan2(v.x - this.x, v.z - this.z) - this.yaw), -1.2 * dt, 1.2 * dt),
          );
        if (this.t > 7 && this.stay < 0) {
          this.victim = 0;
          this.set(S.flee);
        } else if (this.t > 11) {
          const bold = clamp(1 - C.mood) + clamp(0.7 - lvl, 0, 0.7) * 1.6;
          // sitting at the fire is safe for as long as there is a fire
          const lone = v && Math.hypot(v.x, v.z) > ring + (lvl > 0.3 || C.mood > 0.3 ? 2.5 : 0.7);
          if (bold > 0.75 && lone) {
            this.victim = v.id;
            this.set(S.stalk);
          } else if (bold > 0.35 && C.treats && Math.random() < 0.8) this.set(S.raid);
          else if (lone && Math.random() < 0.35) {
            this.victim = v.id;
            this.set(S.stalk);
          } else if (Math.random() < 0.5) {
            this.victim = 0;
            this.set(S.flee);
          } else {
            const a = Math.atan2(this.x, this.z) + rnd(-0.8, 0.8);
            this.spot = [Math.sin(a) * 14, Math.cos(a) * 14];
            this.set(S.prowl);
          }
        }
        break;
      }
      case S.stalk: {
        const v = C.P.get(this.victim);
        if (!v || v.out) {
          this.set(S.watch);
          break;
        }
        const d = this.go(v.x, v.z, 1.5, dt, ring),
          safe = Math.hypot(v.x, v.z) < ring;
        if (safe) this.set(this.t > 4 ? S.watch : S.sniff);
        else if (d < 8.5 || this.t > 22) this.set(S.charge);
        break;
      }
      case S.sniff:
        this.sp *= 0.9;
        if (this.t > 5) this.set(S.watch);
        break;
      case S.charge: {
        const v = C.P.get(this.victim);
        if (!v || v.out) {
          this.set(S.watch);
          break;
        }
        const d = this.go(v.x, v.z, 5.1, dt, ring),
          safe = Math.hypot(v.x, v.z) < ring + 0.1;
        if (d < 1.45 && !safe) {
          C.caught(v);
          this.victim = 0;
          this.set(S.eat);
        } else if (safe || this.t > 11) {
          this.victim = 0;
          this.set(S.sniff);
        }
        break;
      }
      case S.raid:
        if (this.go(COOLER.x, COOLER.z, 1.5, dt, Math.min(ring, 3.3)) < 1.25) {
          this.set(S.eat);
          C.raid();
        } else if (this.t > 40) this.set(S.watch);
        break;
      case S.eat:
        this.sp *= 0.85;
        if (this.t > 9) this.set(S.flee);
        break;
      case S.flee: {
        const r = Math.hypot(this.x, this.z) || 1;
        const calm = this.fear < 0.4;
        // into the trees, and round the lake if it stands in the way
        const far = r < 30 ? 38 : 60;
        let tx = (this.x / r) * far,
          tz = (this.z / r) * far;
        if (tz < far * 0.1) {
          tz = far * 0.5;
          tx = Math.sign(tx || 1) * far * 0.85;
        }
        this.go(tx, tz, calm ? 1.6 : 5.6, dt, ring);
        if (r > 42 || this.t > 40) {
          this.st = S.gone;
          this.next = rnd(420, 640);
          C.cast({ t: 'bear', st: S.gone, v: 0 });
        }
        break;
      }
    }
  }
}
