// One campsite: who is here, the fire, the woodpile, the song being played, and the bear.
import { SEATS, SPAWN, TENTS, collide, STUMP, PILE } from '../public/js/world.js';
import {
  fireLevel,
  burnt,
  LOG_LIFE,
  LOG_KINDS,
  MAX_LOGS,
  PILE_START,
  PILE_MAX,
  EMOTES,
  HOLD,
  MAX_PEOPLE,
} from '../public/js/rules.js';
import { T, SLEN, BEAR_ID, putState, getState, AUDIO_HEAD } from '../public/js/wire.js';
import { clamp } from '../public/js/math.js';
import { layout } from '../public/js/songs.js';
import { Bear } from './bear.js';

export const now = () => performance.now();
const r3 = x => Math.round(x * 1000) / 1000;
const near = (p, q, r) => Math.hypot(p.x - q.x, p.z - q.z) < r;
/**
 * Everything that goes out goes through here, and what hasn't left yet is counted. A waiting message takes up memory of
 * its own however short it is: ten thousand short ones weigh ten times what they say.
 */
const put = (ws, d) => {
  Camp.puts++;
  ws.due = (ws.due || 0) + 1;
  ws.send(d, (ws.left ??= () => ws.due--));
};
const DUE = 1500; // more than this waiting, and nobody is listening
export class Camp {
  static puts = 0; // messages, ever, of all the camps together
  constructor(name) {
    this.name = name;
    this.P = new Map();
    this.nid = 1 + ((Math.random() * 50000) | 0); // not from 1 again after a restart, or whoever you muted would be somebody else
    this.pile = PILE_START;
    this.treats = true;
    this.treatT = 0;
    this.mood = 0.75;
    this.song = null;
    this.seats = SEATS.map(() => 0);
    this.bear = new Bear(this);
    this.idleSince = now();
    this.sent = 0; // bytes, ever
    this.light(3);
  }
  light(n) {
    const t = now();
    this.logs = [];
    // lit one after another, so they don't all go out at once
    for (let i = 0; i < n; i++)
      this.logs.push({ k: LOG_KINDS[i % 5], s: i, t: t - (60 + i * 120) * 1000, l: LOG_LIFE });
  }
  get level() {
    return fireLevel(this.logs, now());
  }
  fun(x) {
    this.mood = clamp(this.mood + x);
  }
  send(p, m) {
    // somebody who stopped listening. Their page comes back by itself; the pile of unread messages would be the end of us
    if (p.ws.bufferedAmount > 4e5 || p.ws.due > DUE) p.ws.terminate();
    else if (p.ws.readyState === 1) {
      const s = typeof m === 'string' ? m : JSON.stringify(m);
      this.sent += s.length;
      put(p.ws, s);
    }
  }
  cast(m, but) {
    const s = JSON.stringify(m);
    for (const p of this.P.values()) if (p !== but) this.send(p, s);
  }
  raw(b, but, limit = 196608) {
    this.n = (this.n || 0) + 1;
    for (const p of this.P.values())
      if (
        p !== but &&
        p.ws.readyState === 1 &&
        p.ws.bufferedAmount < limit &&
        !(p.ws.due > DUE / 2) &&
        (!p.slow || this.n % 4 === 0)
      ) {
        this.sent += b.length;
        put(p.ws, b);
      }
  }
  card(p) {
    return {
      id: p.id,
      n: p.name,
      a: p.av,
      s: p.last ? { ...p.last } : { x: p.x, z: p.z, yaw: p.yaw, mode: 0, seat: -1, hold: 0 },
      out: p.out ? 1 : 0,
    };
  }
  fire() {
    return { t: 'fire', logs: this.logs, pile: this.pile };
  }
  /** the camp is full: a page left open in the background for an hour gives up its place. Till then it may be listening */
  nap() {
    const p = [...this.P.values()].find(p => now() - p.seen > 3600000);
    if (!p) return false;
    this.leave(p);
    p.ws.terminate();
    return true;
  }
  codec() {
    let opus = true;
    for (const p of this.P.values()) if (!p.opus) opus = false;
    if (opus !== this.opus) {
      this.opus = opus;
      this.cast({ t: 'codec', opus });
    }
  }

  knows(key) {
    return key && [...this.P.values()].find(p => p.key === key);
  }
  hello(p) {
    this.send(p, {
      t: 'hello',
      id: p.id,
      camp: this.name,
      now: now(),
      at: [p.x, p.z, p.yaw],
      people: [...this.P.values()].filter(q => q !== p).map(q => this.card(q)),
      logs: this.logs,
      pile: this.pile,
      song: this.song,
      treats: this.treats,
      opus: this.opus,
      bear: this.bear.st,
      out: p.out ? 1 : 0,
      log: p.log ? 1 : 0,
      v: Camp.build,
    });
  }
  join(ws, hi) {
    const old = this.knows(hi.k);
    if (old) {
      // the same person on a new connection: the old one died without anybody noticing
      const dead = old.ws;
      old.ws = ws;
      dead.terminate();
      this.hello(old);
      return old;
    }
    if (!this.P.size && now() - this.idleSince > 20000) {
      this.light(3);
      this.pile = Math.max(this.pile, PILE_START);
      this.mood = 0.75;
      this.song = null;
      this.bear = new Bear(this);
    }
    let id;
    do {
      id = this.nid++;
      if (this.nid >= 60000) this.nid = 1;
    } while (this.P.has(id));
    const n = this.P.size,
      [x, z] = collide(SPAWN.x + ((n % 5) - 2) * 0.8, SPAWN.z + (n % 3) * 0.7, 0.3);
    const p = {
      id,
      ws,
      key: hi.k,
      name: hi.n,
      av: hi.a,
      opus: !!hi.opus,
      x,
      z,
      yaw: Math.PI,
      mode: 0,
      hold: 0,
      seat: -1,
      quiet: 0,
      last: null,
      dirty: false,
      out: false,
      log: false,
      chops: 0,
      seen: now(),
      slow: false,
      // what they may send: things in all, bytes, actions, notes, faces. All of it fills up again in tick()
      budget: 260,
      bytes: 90000,
      acts: 50,
      notes: 60,
      faces: 40,
    };
    this.P.set(id, p);
    this.opus = this.opus ?? true;
    this.codec();
    this.hello(p);
    this.cast({ t: 'in', p: this.card(p) }, p);
    return p;
  }
  leave(p) {
    if (!this.P.delete(p.id)) return;
    if (p.seat >= 0 && this.seats[p.seat] === p.id) this.seats[p.seat] = 0;
    this.cast({ t: 'out', id: p.id });
    if (p.log) this.putBack(p);
    this.codec();
    if (this.song && !this.P.size) this.song = null;
    if (!this.P.size) this.idleSince = now();
  }
  putBack(p) {
    p.log = false;
    this.pile = Math.min(PILE_MAX, this.pile + 1);
    this.stir = true;
  }
  unseat(p) {
    if (p.seat >= 0 && this.seats[p.seat] === p.id) this.seats[p.seat] = 0;
    p.seat = -1;
  }

  binary(p, b) {
    const k = b[0];
    // what gets refused costs nothing, or a stalled phone would pay for its backlog with the next words you say
    if (p.bytes < b.length || p.budget < 1) return;
    p.bytes -= b.length;
    p.budget--;
    if (k === T.STATE && b.length === 1 + SLEN) {
      p.seen = now();
      if (p.out) return;
      const s = getState(new DataView(b.buffer, b.byteOffset, b.length), 1);
      if (Math.hypot(s.x, s.z) > 62 || s.hold >= HOLD.length) return;
      if (s.seat >= 0 && this.seats[s.seat] !== p.id) s.seat = -1;
      if (Math.hypot(s.x - p.x, s.z - p.z) > 0.02 || s.sp > 0.1) p.quiet = Math.min(p.quiet, 20);
      p.x = s.x;
      p.z = s.z;
      p.yaw = s.yaw;
      p.mode = s.mode;
      p.hold = s.hold;
      p.look = s.yaw + s.look;
      p.pitch = s.pitch;
      p.last = s;
      if (!p.dirty) this.sent += (SLEN + 4) * this.P.size; // goes out with the next tick, to you as well
      p.dirty = true;
    } else if (k === T.AUDIO && b.length > AUDIO_HEAD && b.length < 2200) {
      const lv = b[4] / 255;
      p.seen = now();
      if (lv > 0.12) {
        p.quiet = 0;
        this.fun(lv * 0.0006);
      }
      if (lv > 0.45) this.bear.spook((lv - 0.4) * 0.1, p.x, p.z);
      const o = Buffer.allocUnsafe(b.length + 2);
      o[0] = k;
      o.writeUInt16LE(p.id, 1);
      b.copy(o, 3, 1);
      for (const q of this.P.values())
        if (
          q !== p &&
          !q.slow &&
          q.ws.readyState === 1 &&
          q.ws.bufferedAmount < 40000 &&
          !(q.ws.due > DUE / 2) &&
          Math.hypot(q.x - p.x, q.z - p.z) < 60
        ) {
          this.sent += o.length;
          put(q.ws, o);
        }
    } else if ((k === T.NOTE || k === T.FACE) && b.length < 160) {
      if (k === T.FACE) {
        if (p.faces < 1) return;
        p.faces--;
      } else {
        if (p.notes < 1) return;
        p.notes--;
        // the ones about timing carry a number that every page works with
        if (b[1] === 5 && (b.length !== 12 || !Number.isFinite(b.readDoubleLE(4)))) return;
        p.quiet = 0;
        this.fun(0.0035);
        this.bear.spook(0.12, p.x, p.z);
      }
      const o = Buffer.allocUnsafe(b.length + 2);
      o[0] = k;
      o.writeUInt16LE(p.id, 1);
      b.copy(o, 3, 1);
      this.raw(o, p, 60000);
    }
  }
  event(p, m) {
    // counted apart from sound and movement, so sitting down doesn't get lost behind a burst of voice
    // whoever the bear has does nothing, except that their song may end
    if (p.acts < 1 || (p.out && m.t !== 'ping' && m.t !== 'stop')) return;
    p.acts--;
    const id = p.id;
    switch (m.t) {
      case 'ping':
        // b: how old the latest answer they've had is. A phone that is far behind gets no sound until it has caught up
        p.slow = m.b > 1700;
        this.send(p, { t: 'pong', c: +m.c || 0, s: now() });
        break;
      case 'sit': {
        const i = m.i | 0;
        if (!(i in SEATS)) break;
        if (this.seats[i] && this.seats[i] !== id && this.P.has(this.seats[i])) {
          this.send(p, { t: 'nosit', i });
          break;
        }
        this.unseat(p);
        this.seats[i] = id;
        p.seat = i;
        this.cast({ t: 'sit', id, i }, p);
        break;
      }
      case 'up':
        this.unseat(p);
        this.cast({ t: 'up', id }, p);
        break;
      case 'em':
        if (EMOTES.includes(m.g)) {
          this.fun(0.02);
          p.quiet = 0;
          this.cast({ t: 'em', id, g: m.g }, p);
        }
        break;
      case 'take':
        if (p.log) break;
        if (this.pile > 0 && near(p, PILE, 4.5)) {
          p.log = true;
          this.pile--;
          this.stir = true;
        } else this.send(p, { t: 'nolog' });
        break;
      case 'back':
        if (p.log) this.putBack(p);
        break;
      case 'feed': {
        if (!p.log || !near(p, { x: 0, z: 0 }, 4.5)) break;
        p.log = false;
        const used = new Set(this.logs.map(g => g.s));
        let s = 0;
        while (used.has(s)) s++;
        if (this.logs.length >= MAX_LOGS) {
          this.logs.sort((a, b) => a.t - b.t);
          s = this.logs.shift().s;
        }
        this.logs.push({
          k: LOG_KINDS[(Math.random() * 5) | 0],
          s,
          t: now(),
          l: LOG_LIFE * (0.9 + Math.random() * 0.25),
        });
        this.fun(0.07);
        this.bear.spook(0.3, p.x, p.z);
        this.stir = true;
        break;
      }
      case 'swing':
        this.cast({ t: 'swing', id }, p);
        this.bear.spook(0.05, p.x, p.z);
        break;
      case 'chop':
        if (near(p, STUMP, 3)) {
          if (++p.chops % 3 === 0) {
            this.pile = Math.min(PILE_MAX, this.pile + 2);
            this.stir = true;
            this.fun(0.03);
          }
        }
        break;
      case 'eat':
        this.fun(0.06);
        this.cast({ t: 'eat', id, q: +m.q || 0 }, p);
        break;
      case 'skip':
        if ([m.x, m.z, m.a, m.p].every(Number.isFinite) && near(p, m, 3))
          this.cast({ t: 'skip', id, x: r3(m.x), z: r3(m.z), a: r3(m.a % 7), p: r3(clamp(m.p)) }, p);
        break;
      case 'song':
        if (!layout(m.s) || (this.song && now() < this.song.t0 + this.song.len)) this.send(p, { t: 'nosong' });
        else {
          this.song = { s: m.s, t0: Math.round(now() + 4200), len: layout(m.s).len, by: id };
          this.fun(0.08);
          this.cast({ t: 'song', song: this.song, by: id });
        }
        break;
      case 'stop':
        if (this.song && (this.song.by === id || !this.P.has(this.song.by))) {
          this.song = null;
          this.cast({ t: 'song', song: null, by: id });
        }
        break;
    }
  }
  caught(p) {
    p.out = true;
    this.unseat(p);
    const had = HOLD[p.hold];
    p.hold = 0;
    p.log = false;
    const tent = TENTS[p.id % TENTS.length],
      [x, z] = collide(tent.x + Math.sin(tent.yaw) * 2.6, tent.z + Math.cos(tent.yaw) * 2.6, 0.3);
    this.cast({ t: 'caught', id: p.id, had });
    setTimeout(() => {
      if (!this.P.has(p.id)) return;
      p.out = false;
      p.x = x;
      p.z = z;
      p.last = null;
      p.quiet = 0;
      this.cast({ t: 'wake', id: p.id, at: [x, z, tent.yaw] });
    }, 7000);
  }
  /** a torch held on the bear. It hates that. */
  shine(p, dt) {
    const b = this.bear,
      w = Math.atan2(b.x - p.x, b.z - p.z) - p.look;
    if (Math.cos(w) > 0.95 && near(p, b, 20)) b.spook(0.55 * dt, p.x, p.z);
  }
  raid() {
    this.treats = false;
    this.treatT = 70;
    this.cast({ t: 'treats', on: false });
    this.cast({ t: 'say', k: 'raid' });
  }

  tick(dt) {
    if (!this.P.size) return;
    for (const p of this.P.values()) {
      p.budget = Math.min(260, p.budget + 160 * dt);
      p.bytes = Math.min(90000, p.bytes + 30000 * dt);
      p.acts = Math.min(50, p.acts + 10 * dt);
      p.notes = Math.min(60, p.notes + 40 * dt);
      p.faces = Math.min(40, p.faces + 32 * dt);
      p.quiet += dt;
      if (this.bear.here && HOLD[p.hold] === 'torch' && !p.out) this.shine(p, dt);
    }
    this.mood = clamp(this.mood - dt * 0.0042);
    const t = now(),
      n = this.logs.length;
    this.logs = this.logs.filter(g => burnt(g, t) < 1);
    if (this.logs.length !== n) this.stir = true;
    // news of the fire and the woodpile, at most five times a second
    this.stirT = (this.stirT || 0) - dt;
    if (this.stir && this.stirT <= 0) {
      this.stir = false;
      this.stirT = 0.2;
      this.cast(this.fire());
    }
    if (!this.treats && (this.treatT -= dt) < 0) {
      this.treats = true;
      this.cast({ t: 'treats', on: true });
    }
    if (this.song && t > this.song.t0 + this.song.len + 3000) {
      this.song = null;
      this.cast({ t: 'song', song: null });
    }
    this.bear.tick(dt);
    const L = [];
    for (const p of this.P.values())
      if (p.dirty) {
        L.push(p);
        p.dirty = false;
      }
    const br = this.bear.here;
    if (!L.length && !br) return;
    const b = Buffer.alloc(2 + (L.length + (br ? 1 : 0)) * (SLEN + 2)),
      d = new DataView(b.buffer, b.byteOffset, b.length);
    b[0] = T.STATE;
    b[1] = L.length + (br ? 1 : 0);
    let o = 2;
    for (const p of L) {
      d.setUint16(o, p.id, true);
      putState(d, o + 2, p.last);
      o += SLEN + 2;
    }
    if (br) {
      d.setUint16(o, BEAR_ID, true);
      putState(d, o + 2, {
        t,
        x: this.bear.x,
        z: this.bear.z,
        yaw: this.bear.yaw,
        sp: this.bear.sp,
        mode: 0,
        seat: -1,
        hold: this.bear.st,
      });
    }
    this.raw(b);
  }
}
export { MAX_PEOPLE };
