// Hands: a thumb stick and a look area on phones, keys and mouse on computers.
import { clamp } from './math.js';
export const touch = matchMedia('(pointer: coarse)').matches;
/** holding fn on a Mac turns the arrow keys into these, so the key that comes up isn't the one that went down */
const TWIN = { PageUp: 'ArrowUp', PageDown: 'ArrowDown', Home: 'ArrowLeft', End: 'ArrowRight' };
export class Input {
  constructor(el, stick) {
    this.el = el;
    this.k = new Set();
    this.x = 0;
    this.y = 0;
    this.run = false;
    this.dx = 0;
    this.dy = 0;
    this.zoom = 0;
    this.idle = 0;
    this.on = {};
    this.ptr = new Map();
    this.stick = stick;
    this.knob = stick.firstElementChild;
    this.enabled = false;
    this.rep = { c: '', t: 0, gap: 0 };
    addEventListener('keydown', e => {
      const c = e.code,
        r = this.rep;
      // A Mac never says that you let go of a key while Cmd was down, and then you'd walk for ever. So let go of everything.
      if (e.ctrlKey || e.metaKey || e.altKey) this.drop();
      if (!this.enabled || e.target.closest?.('input,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(Enter|Space)$/.test(c) && e.target.closest?.('button,a')) return; // that presses the button, nothing else
      if (/^(Arrow|Space)/.test(c)) e.preventDefault();
      if (!e.repeat) {
        this.rep = { c: '', t: 0, gap: 0 };
        this.k.add(c);
        this.on.key?.(c, e);
        return;
      }
      // a key that repeats is being held, whatever we thought
      this.k.add(c);
      this.rep = { c, t: e.timeStamp, gap: r.c === c ? Math.max(r.gap, e.timeStamp - r.t) : 0 };
    });
    addEventListener('keyup', e => {
      this.k.delete(e.code);
      this.k.delete(TWIN[e.code]);
      if (/^(Meta|OS)/.test(e.code)) this.drop();
      if (this.rep.c === e.code) this.rep = { c: '', t: 0, gap: 0 };
    });
    addEventListener('blur', () => {
      this.drop();
      this.ptr.clear();
      this.jp = null;
      this.rest();
    });
    el.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      document.activeElement?.blur?.();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* gone already */
      }
      const j =
        e.pointerType !== 'mouse' && this.jp == null && e.clientX < innerWidth * 0.46 && e.clientY > innerHeight * 0.3;
      this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, j, t: e.timeStamp });
      if (j) {
        this.jp = e.pointerId;
        const r = (this.R = stick.offsetWidth / 2);
        this.jx = clamp(e.clientX, r + 6, innerWidth);
        this.jy = clamp(e.clientY, 0, innerHeight - r - 6);
        stick.style.transform = `translate(${this.jx - r}px,${this.jy - r}px)`;
        stick.classList.add('on');
        this.push(e.clientX, e.clientY);
      }
      el.classList.add('grab');
    });
    el.addEventListener('pointermove', e => {
      const p = this.ptr.get(e.pointerId);
      if (!p) return;
      if (e.pointerType === 'mouse' && !e.buttons) {
        up(e); // the button came up somewhere we couldn't see
        return;
      }
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.j) {
        this.push(p.x, p.y);
        return;
      }
      const L = [...this.ptr.values()].filter(q => !q.j);
      if (L.length === 2) {
        const [a, b] = L,
          d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.zoom += (this.pinch - d) * 0.012;
        this.pinch = d;
        return;
      }
      const s = e.pointerType === 'mouse' ? 0.0042 : 0.0062;
      this.dx += dx * s;
      this.dy += dy * s;
      this.idle = 0;
    });
    const up = e => {
      const p = this.ptr.get(e.pointerId);
      if (!p) return;
      this.ptr.delete(e.pointerId);
      this.pinch = 0;
      if (p.j) {
        this.jp = null;
        this.rest();
      }
      if (e.type === 'pointerup' && e.timeStamp - p.t < 260 && Math.hypot(p.x - p.x0, p.y - p.y0) < 9)
        this.on.tap?.(p.x, p.y);
      if (!this.ptr.size) el.classList.remove('grab');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        this.zoom += clamp(e.deltaY, -60, 60) * 0.006;
      },
      { passive: false },
    );
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  drop() {
    this.k.clear();
    this.rep = { c: '', t: 0, gap: 0 };
  }
  rest() {
    this.sx = this.sy = 0;
    this.stick.classList.remove('on');
    this.stick.style.transform = '';
    this.knob.style.transform = '';
  }
  push(x, y) {
    let a = (x - this.jx) / this.R,
      b = (y - this.jy) / this.R;
    const l = Math.hypot(a, b);
    if (l > 1) {
      a /= l;
      b /= l;
      if (l > 1.35) {
        this.jx = x - a * this.R * 1.35;
        this.jy = y - b * this.R * 1.35;
        this.stick.style.transform = `translate(${this.jx - this.R}px,${this.jy - this.R}px)`;
      }
    }
    this.knob.style.transform = `translate(${a * this.R * 0.62}px,${b * this.R * 0.62}px)`;
    this.sx = a;
    this.sy = b;
    this.idle = 0;
  }
  /** walk: x right, y forward, 0..1. look: radians since last asked */
  read(dt) {
    const K = this.k,
      r = this.rep,
      h = (...c) => (c.some(q => K.has(q)) ? 1 : 0);
    // it was repeating and then went quiet without a word: it was let go and nobody told us
    if (r.gap && performance.now() - r.t > Math.max(700, r.gap * 4)) {
      K.delete(r.c);
      this.rep = { c: '', t: 0, gap: 0 };
    }
    let x = h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'),
      y = h('KeyW', 'ArrowUp') - h('KeyS', 'ArrowDown'),
      run = h('ShiftLeft', 'ShiftRight') > 0;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    let m = l ? 1 : 0;
    if (this.jp != null) {
      const r = Math.hypot(this.sx, this.sy);
      if (r > 0.16) {
        m = clamp((r - 0.16) / 0.62);
        x = this.sx / r;
        y = -this.sy / r;
        run = r > 0.93;
      }
    }
    this.x = x;
    this.y = y;
    this.m = m;
    this.run = run;
    const o = { dx: this.dx, dy: this.dy, zoom: this.zoom };
    this.dx = this.dy = this.zoom = 0;
    this.idle = m ? 0 : this.idle + dt;
    return o;
  }
}
