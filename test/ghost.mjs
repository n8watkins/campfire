// A camper without a screen: joins over a real socket, sits, holds things, plays notes. For crowds and network tests.
import { WebSocket } from 'ws';
import { putState, getState, SLEN, T, BEAR_ID } from '../public/js/wire.js';
import { HOLD } from '../public/js/rules.js';
import { SEATS } from '../public/js/world.js';
export class Ghost {
  constructor(url, name, o = {}) {
    this.o = { x: 0, z: 5, yaw: 0, sp: 0, hold: '', seat: -1, a: 3, camp: 'main', ...o };
    this.off = 0;
    this.got = { state: 0, audio: 0, note: 0, json: [] };
    this.people = new Map();
    // everyone comes from an address of their own, as they would in real life
    const ip = this.o.ip || [10, 0, 0, 0].map(n => n || 1 + Math.floor(Math.random() * 250)).join('.'),
      ws = (this.ws = new WebSocket(url.replace('http', 'ws') + '/ws', {
        headers: { origin: url, 'x-forwarded-for': ip },
      }));
    ws.binaryType = 'arraybuffer';
    ws.on('error', e => {
      this.err = e.message;
    });
    this.ready = new Promise((ok, no) => {
      ws.on('close', no);
      ws.on('open', () =>
        ws.send(
          JSON.stringify({ t: 'hi', n: name, a: this.o.a, camp: this.o.camp, opus: this.o.opus ?? true, k: this.o.k }),
        ),
      );
      ws.on('message', (d, bin) => {
        if (bin) {
          const v = new DataView(d instanceof ArrayBuffer ? d : d.buffer),
            k = v.getUint8(0);
          if (k === T.STATE) {
            this.got.state++;
            for (let i = 0, q = 2; i < v.getUint8(1); i++, q += SLEN + 2)
              this.people.set(v.getUint16(q, true), { at: this.now(), ...getState(v, q + 2) });
          } else if (k === T.AUDIO) {
            this.got.audio++;
            this.onaudio?.(v);
          } else if (k === T.NOTE) {
            this.got.note++;
            this.onnote?.(v);
          }
          return;
        }
        const m = JSON.parse(d);
        this.got.json.push(m.t);
        if (m.t === 'hello') {
          this.id = m.id;
          this.off = m.now - performance.now();
          this.hello = m;
          if (this.o.seat >= 0) this.sit(this.o.seat);
          this.timer = setInterval(() => this.state(), 66);
          ok(this);
        }
        if (m.t === 'pong') {
          const r = performance.now() - m.c;
          this.rtt = Math.min(this.rtt ?? 1e9, r);
          this.off = m.s + r / 2 - performance.now();
        }
        this.on?.(m);
      });
    });
  }
  now() {
    return performance.now() + this.off;
  }
  send(m) {
    if (this.ws.readyState === 1)
      this.ws.send(typeof m === 'string' || m instanceof Uint8Array ? m : JSON.stringify(m));
  }
  sit(i) {
    const s = SEATS[i];
    Object.assign(this.o, { seat: i, x: s.x, z: s.z, yaw: s.yaw });
    this.send({ t: 'sit', i });
  }
  state() {
    const b = new DataView(new ArrayBuffer(1 + SLEN)),
      o = this.o;
    b.setUint8(0, T.STATE);
    putState(b, 1, {
      t: Math.max(0, this.now()),
      x: o.x,
      z: o.z,
      yaw: o.yaw,
      sp: o.sp,
      mode: o.seat >= 0 ? 1 : 0,
      roast: o.roast,
      mallow: o.mallow,
      live: o.live,
      cam: false,
      seat: o.seat,
      hold: HOLD.indexOf(o.hold),
      pitch: 0,
      look: 0,
      toast: o.toast || 0,
    });
    this.send(new Uint8Array(b.buffer));
  }
  bytes(...a) {
    this.send(Uint8Array.from(a.flat()));
  }
  close() {
    clearInterval(this.timer);
    this.ws.removeAllListeners('close');
    this.ws.close();
  }
}
