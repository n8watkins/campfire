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
    this.sb = new DataView(new ArrayBuffer(1 + SLEN));
    this.sb.setUint8(0, T.STATE);
    this.open();
    this.timer = setInterval(() => this.ping(), 2500);
    addEventListener('online', () => {
      if (!this.up) this.open();
    });
    // walking out of the house: the old connection is dead but nobody has said so
    const c = navigator.connection;
    let kind = c?.type;
    c?.addEventListener?.('change', () => {
      if (c.type === kind || c.type === 'none') return;
      kind = c.type;
      this.open();
    });
  }
  now() {
    return performance.now() + this.off;
  }
  open() {
    clearTimeout(this.again);
    this.ws?.close();
    const ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      this.last = performance.now();
      ws.send(JSON.stringify({ t: 'hi', ...this.hi }));
    };
    ws.onmessage = e => {
      if (ws !== this.ws) return;
      this.last = performance.now();
      if (typeof e.data === 'string') this.json(JSON.parse(e.data));
      else this.bin(e.data);
    };
    ws.onclose = () => {
      if (ws !== this.ws || this.dead) return;
      if (this.up) this.on('lost');
      this.up = false;
      const d = Math.min(8000, 600 * 1.8 ** this.tries++);
      this.again = setTimeout(() => this.open(), d);
    };
  }
  json(m) {
    if (m.t === 'pong') {
      const n = performance.now(),
        rtt = n - m.c;
      this.samples.push([rtt, m.s + rtt / 2 - n]);
      if (this.samples.length > 9) this.samples.shift();
      const b = this.samples.reduce((a, s) => (s[0] < a[0] ? s : a));
      this.rtt = b[0];
      const d = b[1] - this.off;
      this.off += Math.abs(d) > 60 || this.samples.length < 4 ? d : d * 0.25;
      return;
    }
    if (m.t === 'hello') {
      this.up = true;
      this.tries = 0;
      this.samples = [];
      this.off = m.now - performance.now();
      this.ping();
      setTimeout(() => this.ping(), 250);
      setTimeout(() => this.ping(), 700);
    }
    this.on(m.t, m);
  }
  bin(ab) {
    const d = new DataView(ab),
      k = d.getUint8(0);
    if (k === T.STATE) {
      const n = d.getUint8(1),
        t = this.now();
      for (let i = 0, o = 2; i < n; i++, o += SLEN + 2) {
        const id = d.getUint16(o, true);
        this.on(id === BEAR_ID ? 'bearAt' : 'state', id, getState(d, o + 2), t);
      }
    } else if (k === T.AUDIO)
      this.on('audio', d.getUint16(1, true), d.getUint16(3, true), d.getUint8(5), d.getUint8(6), new Uint8Array(ab, 7));
    else if (k === T.NOTE) this.on('note', d.getUint16(1, true), new DataView(ab, 3));
    else if (k === T.FACE) this.on('face', d.getUint16(1, true), new Uint8Array(ab, 3));
  }
  ping() {
    if (this.up && this.ws.readyState === 1) {
      if (performance.now() - this.last > 9000) {
        this.ws.close();
        this.open();
        return;
      }
      this.ws.send(JSON.stringify({ t: 'ping', c: performance.now() }));
    }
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
    this.ws.close();
  }
}
