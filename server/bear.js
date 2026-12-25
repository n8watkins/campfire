// The bear. It comes when the fire dies or the fun does. Fire, noise, music and a light in its eyes send it away.
import { BEAR as S, fireRing } from '../public/js/rules.js';
import { collide, inLake, COOLER } from '../public/js/world.js';
import { wrapPi, clamp } from '../public/js/math.js';

const rnd = (a, b) => a + Math.random() * (b - a);
export class Bear {
  constructor(camp) {
    this.c = camp;
    this.st = S.gone;
    this.x = 0;
    this.z = 40;
    this.yaw = Math.PI;
    this.sp = 0;
    this.t = 0;
    this.next = rnd(150, 240);
    this.fear = 0;
    this.victim = 0;
    this.cold = 0;
  }
  get here() {
    return this.st !== S.gone;
  }
  set(st) {
    this.st = st;
    this.t = 0;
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
    this.spot = [Math.sin(a + rnd(-0.4, 0.4)) * rnd(13, 17), Math.cos(a + rnd(-0.4, 0.4)) * rnd(13, 17)];
    this.set(S.prowl);
  }
  go(tx, tz, v, dt, ring) {
    let dx = tx - this.x,
      dz = tz - this.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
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
        this.next = rnd(150, 240);
      }
      return;
    }
    switch (this.st) {
      case S.gone: {
        this.sp = 0;
        const dull = clamp(1 - C.mood) * 0.9 + clamp(0.6 - lvl, 0, 0.6) * 2.2;
        this.next -= dt * (1 + dull * 3.2);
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
        if (this.t > 11) {
          const bold = clamp(1 - C.mood) + clamp(0.7 - lvl, 0, 0.7) * 1.6;
          const lone = v && Math.hypot(v.x, v.z) > ring + 2.5;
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
        if (this.go(COOLER.x - 0.9, COOLER.z + 0.5, 1.5, dt, Math.min(ring, 3.3)) < 0.75) {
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
        let tx = (this.x / r) * 60,
          tz = (this.z / r) * 60;
        if (tz < 6) {
          tz = 30;
          tx = Math.sign(tx || 1) * 55;
        }
        this.go(tx, tz, calm ? 1.6 : 5.6, dt, ring);
        if (r > 42 || this.t > 40) {
          this.st = S.gone;
          this.next = rnd(300, 520);
          C.cast({ t: 'bear', st: S.gone, v: 0 });
        }
        break;
      }
    }
  }
}
