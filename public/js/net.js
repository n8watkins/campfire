// Connection to the camp: clock sync, reconnecting, and sorting what arrives.
import { T, SLEN, putState, getState, BEAR_ID } from './wire.js';
export class Net {
  constructor(hi, on) {
    this.hi = hi;
    this.on = on;
    this.off = 0;
    this.rtt = 80;
    this.samples = [];
    this.up = false;
    this.tries = 0;
    this.miss = 0;
    this.trip = 0;
    this.asked = [];
    this.sb = new DataView(new ArrayBuffer(1 + SLEN));
    this.sb.setUint8(0, T.STATE);
    this.open();
    this.timer = setInterval(() => {
      if (this.up && ++this.miss > 8)
        this.open(); // nine questions and no answer
      else this.ping();
    }, 1000);
    // the camp sent this internet connection home for today, and now there is another one: walk in again
    const go = () => (this.dead ? location.reload() : this.open());
    addEventListener('online', () => {
      if (!this.up || this.dead) go();
    });
    // walking out of the house: the old connection is dead but nobody has said so
    const c = navigator.connection;
    let kind = c?.type;
    c?.addEventListener?.('change', () => {
      if (c.type === kind || c.type === 'none') return;
      kind = c.type;
      go();
    });
    // a phone that was asleep: don't wait to find out that the line went dead meanwhile
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || this.dead) return;
      if (!this.up) return this.open();
      const n = (this.last = performance.now());
      this.ping();
      setTimeout(() => this.up && this.last === n && this.open(), 2500);
    });
  }
  now() {
    return performance.now() + this.off;
  }
  /** cut off. Most of the time the way back takes a moment, so only say so when it doesn't */
  lose() {
    if (!this.up) return;
    this.up = false;
    this.slow = setTimeout(() => {
      this.told = true;
      this.on('lost');
    }, 1300);
  }
  open() {
    clearTimeout(this.again);
    this.lose();
    const old = this.ws,
      ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
    old?.close();
    ws.binaryType = 'arraybuffer';
    // a phone in a lift can hang here for minutes
    setTimeout(() => ws === this.ws && !this.up && ws.close(), 9000);
    ws.onopen = () => {
      this.last = performance.now();
      ws.send(JSON.stringify({ t: 'hi', ...this.hi }));
    };
    ws.onmessage = e => {
      if (ws !== this.ws) return;
      this.last = performance.now();
      this.miss = 0;
      if (typeof e.data === 'string') this.json(JSON.parse(e.data));
      else this.bin(e.data);
    };
    ws.onclose = () => {
      if (ws !== this.ws || this.dead) return;
      this.lose();
      const d = Math.min(8000, 600 * 1.8 ** this.tries++);
      this.again = setTimeout(() => this.open(), d);
    };
  }
  json(m) {
    if (m.t === 'pong') {
      const n = performance.now(),
        rtt = (this.trip = n - m.c);
      this.asked = this.asked.filter(t => t > m.c);
      this.samples.push([rtt, m.s + rtt / 2 - n]);
      if (this.samples.length > 9) this.samples.shift();
      // the device slept and its clock stood still: everything measured before that is wrong now
      if (Math.abs(m.s + rtt / 2 - n - this.off) > rtt / 2 + 1000) this.samples = this.samples.slice(-1);
      const b = this.samples.reduce((a, s) => (s[0] < a[0] ? s : a));
      this.rtt = b[0];
      const d = b[1] - this.off;
      this.off += Math.abs(d) > 60 || this.samples.length < 4 ? d : d * 0.25;
      return;
    }
    if (m.t === 'hello') {
      this.up = true;
      clearTimeout(this.slow);
      this.tries = this.miss = this.trip = 0;
      this.samples = [];
      this.asked = [];
      this.off = m.now - performance.now();
      this.ping();
      setTimeout(() => this.ping(), 250);
      setTimeout(() => this.ping(), 700);
    }
    this.on(m.t, m);
    if (m.t === 'hello') this.told = false;
  }
  bin(ab) {
    const d = new DataView(ab),
      k = d.getUint8(0);
    if (k === T.STATE) {
      const n = d.getUint8(1),
        t = this.now();
      for (let i = 0, o = 2; i < n; i++, o += SLEN + 2) {
        const id = d.getUint16(o, true),
          s = getState(d, o + 2);
        // the time in there runs out of digits every 49 days
        s.t += Math.round((t - s.t) / 2 ** 32) * 2 ** 32;
        this.on(id === BEAR_ID ? 'bearAt' : 'state', id, s, t);
      }
    } else if (k === T.AUDIO)
      this.on('audio', d.getUint16(1, true), d.getUint16(3, true), d.getUint8(5), d.getUint8(6), new Uint8Array(ab, 7));
    else if (k === T.NOTE) this.on('note', d.getUint16(1, true), new DataView(ab, 3));
    else if (k === T.FACE) this.on('face', d.getUint16(1, true), new Uint8Array(ab, 3));
  }
  /** also says how far behind this line runs, so the camp can hold back sound that would only make it later still */
  ping() {
    if (!this.up) return;
    const c = performance.now();
    this.send({ t: 'ping', c, b: Math.round(Math.max(this.trip, c - (this.asked[0] ?? c))) });
    this.asked.push(c);
  }
  send(m) {
    if (this.up && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  raw(b) {
    if (this.up && this.ws.readyState === 1 && this.ws.bufferedAmount < 65536) this.ws.send(b);
  }
  state(s) {
    s.t = Math.max(0, this.now());
    putState(this.sb, 1, s);
    this.raw(this.sb.buffer);
  }
  close() {
    this.dead = true;
    clearInterval(this.timer);
    clearTimeout(this.slow);
    this.ws.close();
  }
}
