// Playing together. Beginners get falling notes where every tap is in key; real musicians turn on the mic.
//
// How it stays together over the internet: everyone's song runs off the server's clock, so the beat is the same everywhere.
// A friend's falling notes are known in advance, so their notes are played right on the beat here and hushed if word comes back that they missed.
// A real musician can't be predicted, only delayed, so the whole song here waits by exactly the time their sound takes to arrive.
import { Band, tones, guitarShape, banjoShape } from './band.js';
import { SONGS, layout } from './songs.js';
import { T } from './wire.js';
import { $, icon, esc } from './ui.js';
import { clamp, damp, smooth } from './math.js';
import { VIS } from './visemes.js';

const KIND = { FREE: 1, HIT: 2, MISS: 3, TAP: 4, STAMP: 5, PART: 6, OFF: 7, LEFT: 8 },
  INST = ['guitar', 'banjo', 'drum', 'harmonica'],
  LANE_KEYS = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3 };
const KEYNAMES = ['D', 'F', 'J', 'K'],
  HUE = ['#ff8a3c', '#ffb648', '#ffd98a', '#ff6a4a'],
  FREE = ['G', 'C', 'D', 'Em'],
  NAME = { guitar: 'guitar', banjo: 'banjo', drum: 'hand drum', harmonica: 'harmonica' };
const store = {
  get: k => {
    try {
      return localStorage.getItem('camp.' + k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem('camp.' + k, v);
    } catch {
      /* private window */
    }
  },
};

/** The notes that come down for an instrument. The same everywhere, so friends can play yours before you do. */
export function chart(L, inst, lvl) {
  const ev = [],
    fast = L.bpm > 140,
    n = L.beats,
    from = L.intro * n,
    add = (b, l, k, d = 0.5) => ev.push({ b, l, k, d });
  if (inst === 'harmonica') {
    const M = L.mel,
      min = ((lvl ? 0.3 : 0.62) * L.bpm) / 60,
      pick = M.map(m => {
        const p = ((m.b % n) + n) % n;
        return (p < 0.01 ? 3 : n === 4 && Math.abs(p - 2) < 0.01 ? 2 : p % 1 < 0.01 ? 1 : 0) + Math.min(1, m.d * 0.4);
      }),
      keep = new Set();
    M.map((_, i) => i)
      .sort((a, b) => pick[b] - pick[a] || a - b)
      .forEach(i => {
        for (const k of keep) if (Math.abs(M[k].b - M[i].b) < min - 0.01) return;
        keep.add(i);
      });
    const K = [...keep].sort((a, b) => a - b),
      all = [...new Set(M.map(m => m.n))].sort((a, b) => a - b);
    if (K[0] !== 0 && M[K[0]].b - M[0].b >= min) K.unshift(0);
    let pl = -1,
      pn = 0;
    K.forEach((i, q) => {
      const m = M[i];
      let l = Math.min(3, Math.floor((all.indexOf(m.n) / all.length) * 4));
      if (pl >= 0) {
        if (m.n === pn) l = pl;
        else if (l === pl) l = clamp(pl + Math.sign(m.n - pn), 0, 3);
      }
      pl = l;
      pn = m.n;
      const seg = M.slice(q ? i : 0, K[q + 1] ?? M.length).filter(x => x.b >= m.b - 0.01),
        e = seg[seg.length - 1];
      ev.push({ b: m.b, l, k: 'blow', d: Math.min(m.d, 3), seg, e: e.b + e.d });
    });
    return ev;
  }
  L.bars.forEach((bar, i) => {
    const b = bar.b,
      end = i >= L.bars.length - 1;
    if (b < from) return;
    if (end) {
      add(b, inst === 'drum' ? 0 : 2, inst === 'guitar' ? 'down' : inst === 'drum' ? 0 : 'end', 2);
      return;
    }
    const odd = i % 2,
      four = i % 4 === 3;
    if (inst === 'guitar') {
      if (n === 3) {
        add(b, odd ? 1 : 0, odd ? 'alt' : 'bass');
        add(b + 1, 2, 'down');
        if (lvl) {
          add(b + 2, 2, 'down');
          if (four) add(b + 2.5, 3, 'up');
        }
      } else if (fast) {
        add(b, odd ? 1 : 0, odd ? 'alt' : 'bass');
        if (lvl) {
          add(b + 1, 2, 'down');
          add(b + 2, odd ? 0 : 1, odd ? 'bass' : 'alt');
          add(b + 3, 2, 'down');
        } else add(b + 2, 2, 'down');
      } else {
        add(b, 0, 'bass');
        add(b + 1, 2, 'down');
        add(b + 2, 1, 'alt');
        if (lvl || four) add(b + 3, 2, 'down');
        if (lvl) {
          add(b + 1.5, 3, 'up');
          if (odd) add(b + 3.5, 3, 'up');
        }
      }
    } else if (inst === 'banjo') {
      const R = [0, 2, 1, 3],
        step = fast ? 2 : 1;
      if (n === 3) {
        add(b, 0, 'roll', 1);
        add(b + 1, odd ? 1 : 2, 'roll', 1);
        if (lvl) {
          add(b + 2, 3, 'roll', 1);
          if (odd) add(b + 2.5, 1, 'roll');
        }
      } else
        for (let q = 0, j = 0; q < n; q += step, j++) {
          add(b + q, R[(j * (fast ? 1 : 1) + (fast ? odd * 2 : 0)) % 4], 'roll', step);
          if (lvl && (j + i) % 2) add(b + q + step / 2, 3, 'roll', step / 2);
        }
    } else {
      if (n === 3) {
        add(b, 0, 0);
        add(b + 1, 1, 1);
        if (lvl) add(b + 2, 1, 1);
        if (four) add(b + (lvl ? 2.5 : 2), 2, 2);
      } else if (fast) {
        add(b, 0, 0);
        add(b + 2, 2, 2);
        if (lvl) {
          add(b + 1, 3, 3);
          add(b + 3, four ? 1 : 3, four ? 1 : 3);
        }
      } else {
        add(b, 0, 0);
        add(b + 1, 2, 2);
        add(b + 2, 0, 0);
        add(b + 3, 2, 2);
        if (lvl) {
          add(b + 1.5, 1, 1);
          if (odd) add(b + 3.5, 1, 1);
        }
      }
    }
  });
  return ev.sort((a, b) => a.b - b.b);
}

export class Jam {
  constructor(G) {
    this.G = G;
    this.busy = false;
    this.mode = '';
    this.S = null;
    this.who = new Map();
    this.lag = 0;
    this.want = 0;
    this.free = 0;
    this.lvl = +(store.get('lvl') || 0);
    this.how = store.get('how') || 'tap';
    this.back = store.get('back') !== '0';
    this.vis = [];
    this.streak = 0;
    this.press = [0, 0, 0, 0];
    this.held = {};
    this.fx = [];
    this.lyr = document.createElement('div');
    this.lyr.id = 'lyric';
    this.lyr.hidden = true;
    $('#hud').append(this.lyr);
    this.stage = $('#stage');
    addEventListener('resize', () => this.size());
    setInterval(() => {
      if (this.S || this.who.size) this.plan();
    }, 60);
  }
  get snd() {
    return this.G.snd;
  }
  now() {
    return this.G.net.now();
  }
  /** milliseconds on the server's clock to the sound card's clock */
  at(ms) {
    const C = this.snd.ctx,
      o = C.currentTime - this.now() / 1000;
    this.off = this.off === undefined || Math.abs(o - this.off) > 0.06 ? o : this.off + (o - this.off) * 0.05;
    return ms / 1000 + this.off;
  }
  get out() {
    const C = this.snd.ctx;
    return C ? Math.min(0.3, C.outputLatency || C.baseLatency || 0.01) * 1000 : 10;
  }
  ms(b) {
    return this.S.t0 + this.lag + (b * 60000) / this.S.L.bpm;
  }
  beat(ms) {
    return ((ms - this.S.t0 - this.lag) * this.S.L.bpm) / 60000;
  }
  async sound() {
    await this.snd.start();
    this.band ??= new Band(this.snd);
    await this.band.load();
    this.mine ??= this.band.channel(null, 0.95);
    this.soft ??= this.band.channel([0, 0.8, 0], 0.5);
  }

  // ------------------------------------------------------------ the song everyone shares
  song(s, who) {
    const G = this.G;
    if (!s) {
      if (this.S) {
        const L = this.S.L;
        this.S = null;
        this.lyr.hidden = true;
        for (const h of this.ring || []) h?.stop(undefined, 0.3);
        for (const q of this.who.values()) q.chart = null;
        if (this.mode === 'tap') this.finish(L);
        else if (this.mode === 'real') this.realLook();
      }
      return;
    }
    const L = layout(s.s);
    if (!L) return;
    if (this.S?.t0 === s.t0) return;
    this.S = { L, t0: s.t0, by: s.by };
    this.bi = this.mi = 0;
    this.ring = [];
    const b = this.beat(this.now());
    while (L.bars[this.bi]?.b < b) this.bi++;
    while (L.mel[this.mi]?.b < b) this.mi++;
    this.words(L);
    for (const [id, q] of this.who) if (q.inst !== undefined && q.how === 'tap') this.part(id, q.inst, q.lvl);
    if (G.ui.kind === 'play') G.ui.close();
    if (who === G.me) {
      if (this.asked === 'tap' && INST.includes(G.me.hold)) this.begin('tap');
      else if (this.mode !== 'real') G.net.send({ t: 'stop' }); // you changed your mind before the camp had answered
      this.asked = '';
    } else if (who) {
      G.ui.say(
        INST.includes(G.me.hold)
          ? `${who.name} started ${L.name}. Join in?`
          : `${who.name} started ${L.name}. Sing along, or grab an instrument from the crate.`,
        6000,
      );
      if (this.mode === 'free') this.begin('tap');
    }
    if (this.snd.ready) this.sound().catch(() => {});
    if (this.mode === 'real') this.realLook();
  }
  words(L) {
    this.lyr.hidden = false;
    this.li = -1;
    this.lyr.innerHTML = '<p class="now"></p><p class="next"></p>';
    this.lyr.firstChild.textContent = L.name;
    this.lyr.lastChild.textContent = this.line(L.lines[0]);
    this.titled = true;
  }
  line(l) {
    return l ? l.w.map(y => y.s + (y.j ? '' : ' ')).join('') : '';
  }
  lyrics(b) {
    const L = this.S.L;
    let i = this.li;
    while (L.lines[i + 1] && b >= L.lines[i + 1].b - 0.6 - (this.titled ? 0 : 0)) i++;
    if (i !== this.li) {
      this.li = i;
      this.titled = false;
      const l = L.lines[i],
        el = this.lyr.firstChild;
      el.innerHTML = l.w.map(y => `<span>${esc(y.s)}${y.j ? '' : ' '}</span>`).join('');
      this.lyr.lastChild.textContent = this.line(L.lines[i + 1]);
    }
    if (i >= 0) {
      const l = L.lines[i],
        el = this.lyr.firstChild;
      l.w.forEach((y, k) => {
        const c = el.children[k],
          on = b >= y.b - 0.04;
        if (c && c.on !== on) {
          c.on = on;
          c.className = on ? 'on' : '';
        }
      });
      if (!L.lines[i + 1] && b > l.e + 2) this.lyr.hidden = true;
    }
  }

  // ------------------------------------------------------------ what you can do
  options() {
    return [];
  }
  offers() {
    const h = this.G.me.hold;
    if (this.S) {
      const b = this.beat(this.now()),
        L = this.S.L;
      if (b < L.end - 4)
        return [{ id: 'join', label: `Join in on the ${NAME[h]}`, icon: h, w: 9, fn: () => this.sheet(true) }];
      if (b < L.end + 3.5) return []; // the camp takes the next song when this one has rung out
    }
    return [{ id: 'play', label: 'Play something', icon: h, w: 9, fn: () => this.sheet() }];
  }
  sheet(join) {
    const G = this.G,
      h = G.me.hold,
      inst = INST.includes(h),
      how = !inst ? 'real' : this.how === 'real' ? 'real' : this.lvl ? 'more' : 'easy',
      T3 = [
        ['easy', 'Easy'],
        ['more', 'More notes'],
        ['real', 'For real'],
      ],
      note = {
        easy: 'Tap as the notes land. Everything you hit is in key.',
        more: 'The same, with more to hit.',
        real:
          inst && h !== 'drum'
            ? `Play your own ${NAME[h]}, or sing. Friends hear it from where you're sitting.`
            : 'Play or sing for real through your mic. Friends hear it from where you are.',
      };
    const list = join
      ? ''
      : `<ul class="rows songs">${[['', 'No song, just play', 'Any note goes with any other.'], ...SONGS.map(s => [s.id, s.name, s.note])].map(([id, n, t]) => `<li><button data-s="${id}"><span><b>${esc(n)}</b><small>${esc(t)}</small></span></button></li>`).join('')}</ul>`;
    const s = G.ui.open(
      'play',
      `<h2>${join ? esc(this.S.L.name) : inst ? `Play the ${NAME[h]}` : 'Sing something'}</h2>${inst ? `<div class="seg" role="radiogroup">${T3.map(([k, t]) => `<button role="radio" data-h="${k}" aria-checked="${k === how}">${t}</button>`).join('')}</div>` : ''}<p id="hownote">${note[how]}</p><label class="voice" id="ears" ${how === 'real' ? '' : 'hidden'}><input type="checkbox" ${store.get('ears') === '1' ? 'checked' : ''}/><span class="sw"></span><span>I'm wearing headphones<br /><small>It sounds best with them. Without, the game has to filter itself out of your mic.</small></span></label>${list}${join ? '<button class="wide" id="joinit">Join in</button>' : ''}`,
    );
    if (!s) return;
    let pick = how;
    for (const b of s.querySelectorAll('[data-h]'))
      b.onclick = () => {
        pick = b.dataset.h;
        for (const q of s.querySelectorAll('[data-h]')) q.setAttribute('aria-checked', q === b);
        s.querySelector('#hownote').textContent = note[pick];
        s.querySelector('#ears').hidden = pick !== 'real';
      };
    s.querySelector('#ears input').onchange = e => store.set('ears', e.target.checked ? '1' : '0');
    const go = id => {
      const real = pick === 'real';
      if (!real) this.lvl = pick === 'more' ? 1 : 0;
      if (inst) {
        this.how = real ? 'real' : 'tap'; // singing once doesn't mean you want to play the guitar for real
        store.set('how', this.how);
        store.set('lvl', this.lvl);
      }
      G.ui.close();
      if (!real && this.mode === 'real') this.leave(true); // your microphone opened while you were choosing again
      const my = (this.turn = (this.turn || 0) + 1);
      this.sound()
        .then(() => {
          if (my !== this.turn) return; // you put it down while it was loading
          this.asked = id && !real ? 'tap' : '';
          if (!id || real) {
            // the microphone first. The song starts for the whole camp, and you may still be reading the browser's question
            const there = this.begin(real ? 'real' : 'tap');
            if (id) there.then(ok => ok && this.ask(id));
          } else this.ask(id);
        })
        .catch(() => G.ui.say("The instruments didn't load. Check your connection and try again."));
    };
    for (const b of s.querySelectorAll('[data-s]')) b.onclick = () => go(b.dataset.s);
    const j = s.querySelector('#joinit');
    if (j) j.onclick = () => go('');
  }
  /** ask the camp for a song. While your connection is away, the question waits */
  ask(id) {
    const my = this.turn;
    if (this.G.net.up) this.G.net.send({ t: 'song', s: id });
    else setTimeout(() => my === this.turn && !this.S && this.ask(id), 400);
  }
  async begin(how) {
    const G = this.G,
      h = G.me.hold,
      i = INST.indexOf(h);
    if (i < 0 && how !== 'real') return;
    if (how !== 'real' && this.mode === 'real') this.leave(true); // nothing else may take the place of an open microphone
    // sounds take a while to load and a microphone takes a while to open. You may have put the thing down by then
    const my = (this.turn = (this.turn || 0) + 1);
    try {
      await this.sound();
    } catch {
      return;
    }
    if (my !== this.turn) return;
    if (how === 'real') {
      if (G.voice.use !== 'music') this.talking = G.voice.use === 'talk';
      G.voice.phones = store.get('ears') === '1';
      if (!G.voice.music || !G.voice.live)
        try {
          if (!(await G.voice.start(true))) return;
          if (my !== this.turn) {
            G.voice.stop();
            if (this.talking) await G.voice.start(false);
            G.micLook();
            return;
          }
          G.micLook();
        } catch (e) {
          G.ui.say(
            e.name === 'NotAllowedError'
              ? "Your microphone is blocked. Allow it in your browser's site settings."
              : 'No microphone found.',
          );
          G.micLook();
          return;
        }
      this.mode = 'real';
      this.busy = true;
      document.body.classList.add('playing');
      G.voice.onframe = () => this.stamp();
      this.say(i & 255, 2);
      this.realLook();
      return true;
    }
    this.mode = this.S ? 'tap' : 'free';
    this.busy = true;
    document.body.classList.add('playing');
    this.inst = i;
    this.ch = this.S && chart(this.S.L, h, this.lvl);
    this.ci = 0;
    this.vi = 0;
    this.streak = 0;
    this.good = 0;
    this.vis = [];
    if (this.ch) {
      const b = this.beat(this.now()) + 0.6;
      while (this.ch[this.ci] && this.ch[this.ci].b < b) this.ci++;
      this.vi = this.first = this.ci;
      for (const e of this.ch) e.st = 0;
    }
    this.say(i, this.S ? this.lvl : 3);
    this.lanes();
  }
  leave(quiet) {
    this.turn = (this.turn || 0) + 1;
    this.asked = '';
    if (!this.mode) return;
    const real = this.mode === 'real',
      was = this.mode;
    this.mode = '';
    this.busy = false;
    document.body.classList.remove('playing');
    this.stage.replaceChildren();
    this.cv = null;
    if (real) {
      const v = this.G.voice,
        back = this.talking && v.live;
      v.onframe = null;
      v.stop();
      this.G.micLook();
      if (back)
        v.start(false)
          .then(() => this.G.micLook())
          .catch(() => {});
    }
    if (this.G.net.up) this.tell(KIND.LEFT, []);
    if (
      !quiet &&
      was !== 'free' &&
      this.S?.by === this.G.me.id &&
      ![...this.who.values()].some(q => q.inst !== undefined)
    )
      this.G.net.send({ t: 'stop' });
  }
  finish(L) {
    const n = this.ch ? this.ch.length - this.first : 0,
      g = this.good;
    this.leave(true);
    if (n > 4)
      this.G.ui.say(
        g / n > 0.92
          ? `${g} of ${n} notes. The whole camp heard that.`
          : g / n > 0.6
            ? `${g} of ${n} notes. Sounded good.`
            : `${g} of ${n} notes. Another one?`,
        5200,
      );
    else this.G.ui.say(`That was ${L.name}.`);
  }
  key(c) {
    if (!this.busy) return false;
    if (c === 'KeyQ' || c === 'Escape') {
      this.leave();
      return true;
    }
    if (this.mode === 'real') return c === 'Space' || c === 'Enter';
    if (c in LANE_KEYS) {
      this.tap(LANE_KEYS[c]);
      setTimeout(() => this.lift(LANE_KEYS[c]), 420);
      return true;
    }
    if (/^Digit[1-4]$/.test(c) && this.mode === 'free') {
      this.chordTo(+c[5] - 1);
      return true;
    }
    return true;
  }

  // ------------------------------------------------------------ your taps
  say(...a) {
    this.mine_ = a;
    this.sayT = 4;
    this.tell(KIND.PART, a);
  }
  tell(k, a) {
    const b = new Uint8Array(2 + a.length);
    b[0] = T.NOTE;
    b[1] = k;
    b.set(a, 2);
    this.G.net.raw(b.buffer);
  }
  tap(l) {
    if (this.mode !== 'tap' && this.mode !== 'free') return;
    const C = this.snd.ctx,
      now = this.now();
    this.press[l] = 1;
    navigator.vibrate?.(8);
    if (this.mode === 'free' || !this.S) {
      const k = FREE[this.free];
      this.sing(this.mine, INST[this.inst], k, l, C.currentTime, 0.85, this.held, l);
      this.tell(KIND.FREE, [this.inst, this.free, l]);
      this.vis.push({ t: 0, l, k: l === 3 ? 'up' : 'down' });
      this.spark(l, 1);
      return;
    }
    // judge against what you hear and see, which runs a hair behind the sound card
    const b = this.beat(now - this.out),
      w = ((this.lvl ? 0.14 : 0.19) * this.S.L.bpm) / 60;
    let best = null,
      bd = 9;
    for (let i = this.ci; i < this.ch.length && this.ch[i].b < b + w; i++) {
      const e = this.ch[i];
      if (e.st || e.l !== l) continue;
      const d = Math.abs(e.b - b);
      if (d < bd && d < w) {
        bd = d;
        best = i;
      }
    }
    if (best === null) {
      const k = this.S.L.chord(b);
      this.sing(this.mine, INST[this.inst], k, l, C.currentTime, 0.4, this.held, l, 0.35);
      this.tell(KIND.TAP, [this.inst, l]);
      this.vis.push({ t: 0, l, k: 'down' });
      return;
    }
    const e = this.ch[best],
      off = (bd * 60) / this.S.L.bpm,
      top = off < 0.065;
    e.st = 1;
    this.good++;
    this.streak++;
    const due = this.ms(e.b),
      when = due - now > 0 && due - now < 75 ? this.at(due) : C.currentTime;
    this.event(this.mine, INST[this.inst], e, when, 0.9);
    this.tell(KIND.HIT, [best & 255, best >> 8]);
    this.vis.push({ t: 0, l, k: e.k });
    this.spark(l, top ? 1.4 : 1);
    if (this.streak % 16 === 0) {
      this.G.E.fx.burst(18 + this.streak / 2, [0, 0.4, 0], 1.7);
      this.pop(`${this.streak} in a row`);
    }
  }
  lift(l) {
    const h = this.held[l];
    if (h && INST[this.inst] === 'harmonica') {
      h.forEach(x => x?.stop(undefined, 0.06));
      this.held[l] = null;
      if (this.mode === 'free') this.tell(KIND.OFF, [l]);
    }
  }
  /** any tap, any time: a note that fits the chord */
  sing(c, inst, k, l, when, vel, held = {}, slot = 0, dur = 2.6) {
    const B = this.band;
    let r;
    if (inst === 'guitar')
      r =
        l === 0
          ? B.bass(c, k, when, vel)
          : l === 1
            ? B.pick(c, k, 1 + ((this.n1 = (this.n1 || 0) + 1) % 3), when, vel)
            : B.strum(c, k, when, vel, l === 3 ? -1 : 1);
    else if (inst === 'banjo') {
      r = [...B.roll(c, k, [0, 1, 2, 4][l], when, vel), ...B.roll(c, k, [2, 3, 3, 1][l], when + 0.12, vel * 0.8)];
    } else if (inst === 'drum') r = B.drum(c, l, when, vel);
    else {
      const set = tones(k),
        N = [];
      for (let m = 60; m < 84; m++) if (set.includes(m % 12)) N.push(m);
      r = B.blow(c, N[Math.min(N.length - 1, l + 1)], when, dur, vel);
    }
    held[slot] = r;
    return r;
  }
  /** one falling note, with the little run that fills the space until the next one */
  event(c, inst, e, when, vel, S = this.S) {
    const B = this.band,
      L = S.L,
      sp = 60 / L.bpm,
      k = L.chord(e.b),
      o = c === this.soft ? { dark: 1900 } : undefined;
    if (inst === 'drum') return B.drum(c, e.k, when, vel);
    if (inst === 'harmonica') {
      const r = [];
      e.seg.forEach((m, i) => r.push(...this.blowOn(c, m, when + (m.b - e.b) * sp, m.d * sp, vel, i)));
      return r;
    }
    if (inst === 'guitar')
      return e.k === 'bass'
        ? B.bass(c, k, when, vel, 0, o)
        : e.k === 'alt'
          ? B.bass(c, k, when, vel, 1, o)
          : B.strum(c, k, when, vel, e.k === 'up' ? -1 : 1, o);
    if (e.k === 'end') return [0, 1, 2, 3, 4].flatMap(i => B.roll(c, k, i, when + i * 0.035, vel));
    const half = L.bpm > 140 ? 1 : 0.5,
      n = Math.max(1, Math.round(e.d / half)),
      R = [
        [0, 2, 1, 4],
        [1, 3, 2, 4],
        [2, 1, 3, 4],
        [3, 2, 4, 1],
      ][e.l],
      r = [];
    for (let i = 0; i < n; i++) r.push(...B.roll(c, k, R[i % 4], when + i * half * sp, vel * (i ? 0.74 : 1)));
    return r;
  }
  blowOn(c, m, when, dur, vel) {
    c.hq ??= [];
    const h = this.band.sample(c, 'harmonica', m.n + (m.n < 64 ? 12 : 0), when, vel * 0.46, {
      dur: Math.max(0.08, dur - 0.02),
      fade: 0.014,
      rel: 0.05,
      dark: c === this.soft ? 2400 : 0,
    });
    return [h];
  }

  // ------------------------------------------------------------ friends
  part(id, inst, lvl) {
    let q = this.who.get(id);
    if (q && q.inst === inst && q.lvl === lvl) {
      q.last = this.now();
      return q;
    }
    if (!q) this.who.set(id, (q = { id, vis: [], sched: new Map(), held: {} }));
    q.inst = inst;
    q.lvl = lvl;
    q.how = lvl === 2 ? 'real' : lvl === 3 ? 'free' : 'tap';
    q.trust = 0.3;
    q.last = this.now();
    q.sched.clear();
    q.chart = null;
    if (this.S && q.how === 'tap' && INST[inst]) {
      q.chart = chart(this.S.L, INST[inst], lvl);
      q.i = 0;
      const b = this.beat(this.now());
      while (q.chart[q.i] && q.chart[q.i].b < b) q.i++;
    }
    return q;
  }
  drop(id) {
    const q = this.who.get(id);
    if (q) {
      this.band?.close(q.c);
      this.who.delete(id);
    }
  }
  chan(q) {
    const P = this.G.R.get(q.id)?.p?.pos || [0, 1, 0];
    q.c ??= this.band.channel([P[0], P[1] + 0.9, P[2]], 1.05);
    this.band.move(q.c, [P[0], P[1] + 0.9, P[2]]);
    return q.c;
  }
  hush(id) {
    return !!this.G.voice?.muted.has(id);
  }
  remote(who, d) {
    if (!who) return;
    const k = d.getUint8(0),
      u = i => (d.byteLength > i ? d.getUint8(i) : 0);
    if (k === KIND.LEFT) {
      this.drop(who.id);
      return;
    }
    if (k === KIND.STAMP) {
      this.G.voice?.stamp(who.id, d.getUint16(1, true), d.getFloat64(3, true));
      return;
    }
    if (k === KIND.PART) {
      this.part(who.id, u(1), u(2));
      return;
    }
    if (this.hush(who.id)) return;
    let q = this.who.get(who.id);
    if (!q) {
      if (k === KIND.HIT || k === KIND.MISS || k === KIND.OFF) return; // these don't say which instrument it is
      q = this.part(who.id, u(1) & 3, k === KIND.FREE ? 3 : 0);
    }
    q.last = this.now();
    if (!this.band?.ready) {
      if (this.snd.ready) this.sound().catch(() => {});
      return;
    }
    const C = this.snd.ctx;
    if (!this.snd.on) return;
    if (k === KIND.FREE) {
      q.inst = u(1) & 3;
      this.sing(this.chan(q), INST[q.inst], FREE[u(2) & 3], u(3) & 3, C.currentTime + 0.01, 0.85, q.held, u(3) & 3);
      q.vis.push({ t: 0, l: u(3) & 3, k: u(3) === 3 ? 'up' : 'down' });
    } else if (k === KIND.OFF) q.held[u(1) & 3]?.forEach(x => x?.stop(undefined, 0.06));
    else if (k === KIND.TAP) {
      if (this.S) {
        this.sing(
          this.chan(q),
          INST[u(1) & 3],
          this.S.L.chord(this.beat(this.now())),
          u(2) & 3,
          C.currentTime + 0.01,
          0.3,
          q.held,
          u(2) & 3,
          0.3,
        );
        q.vis.push({ t: 0, l: u(2) & 3, k: 'down' });
      }
    } else if (q.chart) {
      const i = d.getUint16(1, true),
        e = q.chart[i],
        got = q.sched.get(i);
      if (!e) return;
      if (k === KIND.HIT) {
        q.trust = Math.min(1, q.trust + 0.35);
        if (!got) {
          const late = this.now() - this.ms(e.b);
          if (late < 150) {
            q.sched.set(i, this.event(this.chan(q), INST[q.inst], e, C.currentTime, 0.85));
            q.vis.push({ t: 0, l: e.l, k: e.k });
            q.i = Math.max(q.i, i + 1);
          }
        }
      } else {
        q.trust *= 0.55;
        got?.forEach(x => x?.stop(undefined, 0.03));
      }
      q.sched.delete(i - 12);
    }
  }

  // ------------------------------------------------------------ keeping time
  stamp() {
    const v = this.G.voice,
      C = this.snd.ctx;
    if (v.seq % 25) return;
    const b = new DataView(new ArrayBuffer(12));
    b.setUint8(0, T.NOTE);
    b.setUint8(1, KIND.STAMP);
    b.setUint16(2, v.seq, true);
    const mic = (v.st?.getAudioTracks()[0]?.getSettings?.().latency || 0.012) * 1000;
    // 20: a piece of sound is sent when it's complete, and this is about its first moment
    b.setFloat64(4, this.now() - 20 - this.out - mic - this.lag, true);
    this.G.net.raw(b.buffer);
  }
  /** line the live players up: each one's sound says which moment of the song it belongs to */
  follow(dt) {
    const v = this.G.voice,
      now = performance.now(),
      me = this.G.me.id,
      order = id => (INST[this.who.get(id)?.inst] ? 0 : 1e6) + id,
      mine = this.mode === 'real' ? (INST.includes(this.G.me.hold) ? 0 : 1e6) + me : Infinity,
      L = [];
    for (const s of v?.sp.values() || [])
      if (s.music && !this.hush(s.id) && now - s.last < 1500 && s.lag !== undefined) L.push(s);
    if (!Number.isFinite(this.lag)) this.lag = 0;
    const lead = L.filter(s => order(s.id) < mine);
    this.want = lead.length ? clamp(Math.max(...lead.map(s => s.lag)), 0, 900) : 0;
    const d = this.want - this.lag;
    this.lag += Math.abs(d) > 700 ? d : clamp(d, -dt * 45, dt * 45);
    if (Math.abs(this.want - this.lag) < 1) this.lag = this.want;
    for (const s of v?.sp.values() || []) v.hold(s, lead.includes(s) ? Math.max(0, this.lag - s.lag) : 0);
  }
  plan() {
    if (!this.band?.ready || !this.G.net?.up) return;
    // a phone call stops the sound but not the clock on the wall. Don't pile up notes that would all come out at once
    const c = this.snd.ctx.currentTime;
    if (c === this.ct) return;
    this.ct = c;
    const S = this.S,
      now = this.now(),
      hor = now + 230;
    for (const [id, q] of this.who) {
      if (!this.G.R.has(id)) {
        this.drop(id);
        continue;
      }
      if (q.c) this.chan(q);
      if (!S || !q.chart || this.hush(id)) continue;
      if (now - q.last > 3600) q.trust = 0;
      for (let e; (e = q.chart[q.i]) && this.ms(e.b) < hor; q.i++)
        if (q.trust > 0.4) {
          const t = this.ms(e.b);
          if (t < now - 60) continue;
          q.sched.set(q.i, this.event(this.chan(q), INST[q.inst], e, this.at(t), 0.85));
          q.vis.push({ t: t + this.out, l: e.l, k: e.k });
        }
    }
    if (!S) return;
    const L = S.L,
      P = [...this.who.values()].filter(q => (q.how === 'real' || q.trust > 0.4) && !this.hush(q.id)),
      has = i => P.some(q => q.how === 'tap' && q.inst === i) || (this.mode === 'tap' && this.inst === i),
      live = this.mode === 'real' || P.some(q => q.how === 'real'),
      band = this.back || this.mode !== 'real',
      gv = !band ? 0 : live ? 0.3 : has(0) || has(1) ? 0.32 : 0.85,
      mv = !band ? 0 : has(3) ? 0 : live ? 0.28 : 0.5;
    // the soft guitar and tune underneath, so one person alone still sounds like the song
    for (let b; (b = L.bars[this.bi]) && this.ms(b.b) < hor; this.bi++)
      if (gv) {
        const n = L.beats,
          sp = 60 / L.bpm,
          t = this.at(this.ms(b.b)),
          end = this.bi === L.bars.length - 1,
          step = L.bpm > 140 ? 2 : 1;
        for (let q = 0; q < n; q += n === 3 ? 1 : step) {
          const w = t + q * sp;
          if (w < this.snd.ctx.currentTime - 0.02) continue;
          const k = L.chord(b.b + q),
            first = q === 0 || (n === 4 && q === 2 && step === 1);
          if (end && q) break;
          this.ring.push(
            ...(first && !end
              ? this.band.bass(this.soft, k, w, gv, (this.bi + (q ? 1 : 0)) % 2, { dark: 1700 })
              : this.band.strum(this.soft, k, w, gv * (end ? 0.9 : 0.55), 1, { dark: 1900 })),
          );
          if (b.b < L.intro * L.beats) this.band.drum(this.soft, 3, w, gv * 0.5);
        }
      }
    for (let m; (m = L.mel[this.mi]) && this.ms(m.b) < hor; this.mi++)
      if (mv && this.ms(m.b) > now - 40)
        this.ring.push(...this.blowOn(this.soft, m, this.at(this.ms(m.b)), (m.d * 60) / L.bpm, mv));
    if (this.ring.length > 60) this.ring.splice(0, 30);
    if (this.mode === 'tap') {
      const w = ((this.lvl ? 0.14 : 0.19) * L.bpm) / 60,
        b = this.beat(now - this.out);
      for (let e; (e = this.ch[this.ci]) && e.b < b - w; this.ci++)
        if (!e.st) {
          e.st = 2;
          this.streak = 0;
          this.tell(KIND.MISS, [this.ci & 255, this.ci >> 8]);
        }
    }
  }
  tick(dt) {
    if (this.mode && (this.sayT -= dt) < 0 && this.G.net.up) this.say(...this.mine_); // for anyone who walked in halfway
    this.follow(dt);
    for (let i = 0; i < 4; i++) this.press[i] = Math.max(0, this.press[i] - dt * 6);
    if (this.S) {
      const b = this.beat(this.now() - this.out);
      this.lyrics(b);
      if (b > this.S.L.end + 1.5 && this.mode === 'tap') this.finish(this.S.L);
      if (this.mode === 'real') this.strip(b);
    }
    if (this.cv) this.draw(dt);
    if (this.meter) this.meter.style.setProperty('--m', this.G.voice.level.toFixed(3));
  }

  // ------------------------------------------------------------ hands
  onset(q, m, dt) {
    let f = 0;
    const F = m.f,
      P = (q.pf ??= new Float32Array(F.length).fill(-120)),
      a = Math.round(90 / m.hz),
      b = Math.round(4200 / m.hz);
    let e = -120;
    for (let i = a; i < b; i++) {
      const v = Math.max(-95, F[i]);
      f += Math.max(0, v - P[i]);
      P[i] = v;
      e = Math.max(e, v);
    }
    f /= b - a;
    q.fa = damp(q.fa ?? 2, f, 1.2, 0.016);
    const t = performance.now();
    if (e > -62 && f > 2.2 + q.fa * 1.5 && t - (q.ft || 0) > 95) {
      q.ft = t;
      return true;
    }
    return false;
  }
  strike(p, l, k) {
    const h = p.hold;
    if (h === 'drum') p.hit[l === 0 || l === 2 ? 1 : 0] = 1;
    else if (h === 'harmonica') p.fret = 0.15 + l * 0.22;
    else {
      p.strum = 1;
      p.strumDir = k === 'up' || k === 3 ? -1 : 1;
      p.fret = this.S ? (tones(this.S.L.chord(this.beat(this.now())))[0] * 0.37) % 1 : (this.free * 0.29 + 0.1) % 1;
    }
  }
  moves(p, who) {
    const mine = who === this.G.me,
      v = this.G.voice,
      real = mine ? this.mode === 'real' : who.live;
    if (real) {
      const m = mine ? v?.own : v?.sp.get(who.id)?.m,
        q = mine ? (this.self ??= {}) : who;
      if (m && this.onset(q, m)) {
        q.fl = !q.fl;
        this.strike(p, q.fl ? 0 : 1, q.fl ? 'down' : 'up');
      }
      return;
    }
    const vis = mine ? this.vis : this.who.get(who.id)?.vis;
    if (!vis) return;
    const now = this.now();
    while (vis.length && vis[0].t <= now) {
      const e = vis.shift();
      this.strike(p, e.l, e.k);
    }
  }

  /** a guitar would set the mouth going too, so only open it for a held, sung sound, or in time with the words */
  lips(p, who, m) {
    const q = who === this.G.me ? (this.self ??= {}) : who;
    if (!m || m.talk < 0.02) {
      q.sg = (q.sg || 0) * 0.9;
      p.talk = p.jaw = 0;
      p.vis.fill(0);
      return;
    }
    q.pk = Math.max((q.pk || 0) * 0.993, m.talk);
    q.sg = damp(q.sg || 0, m.talk / (q.pk + 1e-4), 1.6, 0.016);
    let k = smooth(0.7, 0.9, q.sg);
    p.vis.set(m.vis);
    let jaw = m.jaw;
    if (this.S) {
      const b = this.beat(this.now()),
        l = this.S.L.lines[this.li],
        y = l?.w.findLast(w => b >= w.b);
      if (y && b < y.b + y.d * 0.85 && m.talk > 0.12) {
        const o = Math.sin(clamp((b - y.b) / y.d) * Math.PI) ** 0.5;
        if (k < 0.5) {
          p.vis.fill(0);
          const c = (y.s.match(/oo|ou|[aeiouy]/i) || ['a'])[0].toLowerCase(),
            n = { a: 'aa', e: 'E', i: 'I', y: 'I', o: 'O', u: 'U', oo: 'U', ou: 'O' }[c] || 'aa';
          p.vis[VIS.indexOf(n)] = o * 0.8;
          jaw = o * (c === 'a' ? 0.5 : 0.3);
        }
        k = Math.max(k, 0.75 * o);
      }
    }
    for (let i = 0; i < p.vis.length; i++) p.vis[i] *= k;
    p.jaw = jaw * k;
    p.talk = m.talk * k;
  }

  // ------------------------------------------------------------ the strings and falling embers
  bar(extra) {
    const h = document.createElement('div');
    h.className = 'jbar';
    h.innerHTML = `${extra}<button class="wide" data-x>Done</button>`;
    h.querySelector('[data-x]').onclick = () => this.leave();
    return h;
  }
  lanes() {
    const free = this.mode === 'free';
    this.stage.replaceChildren();
    const bar = this.bar(
        free
          ? `<div class="chords">${FREE.map((c, i) => `<button data-c="${i}" aria-pressed="${i === this.free}">${c}</button>`).join('')}</div>`
          : `<button class="wide line" data-l>${this.lvl ? 'Fewer notes' : 'More notes'}</button>`,
      ),
      cv = document.createElement('canvas');
    cv.id = 'jam';
    cv.setAttribute('aria-label', 'Tap the four strings as the notes land');
    this.stage.append(bar, cv);
    this.cv = cv;
    this.g = cv.getContext('2d');
    this.size();
    this.fx = [];
    for (const b of bar.querySelectorAll('[data-c]')) b.onclick = () => this.chordTo(+b.dataset.c);
    const l = bar.querySelector('[data-l]');
    if (l)
      l.onclick = () => {
        this.lvl = this.lvl ? 0 : 1;
        store.set('lvl', this.lvl);
        this.begin('tap');
      };
    const at = e => {
        const r = cv.getBoundingClientRect();
        return clamp(Math.floor(((e.clientX - r.left - this.x0 / this.dp) / (this.w0 / this.dp)) * 4), 0, 3);
      },
      down = new Map();
    cv.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      const l = at(e);
      down.set(e.pointerId, l);
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic */
      }
      this.tap(l);
    });
    const up = e => {
      const l = down.get(e.pointerId);
      if (l !== undefined) {
        down.delete(e.pointerId);
        this.lift(l);
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    const lesson = free ? 'taught.free' : 'taught.tap';
    if (!store.get(lesson)) {
      store.set(lesson, 1);
      this.G.ui.say(
        free ? 'Tap the strings. Change chords along the top.' : 'Tap each string as its ember lands on the ring.',
        6000,
      );
    }
  }
  chordTo(i) {
    this.free = i;
    for (const b of this.stage.querySelectorAll('[data-c]')) b.setAttribute('aria-pressed', +b.dataset.c === i);
  }
  size() {
    const c = this.cv;
    if (!c) return;
    const d = (this.dp = Math.min(2, devicePixelRatio || 1)),
      r = c.getBoundingClientRect();
    c.width = Math.round(r.width * d);
    c.height = Math.round(r.height * d);
    this.w0 = c.width * 0.94;
    this.x0 = (c.width - this.w0) / 2;
    this.glow = HUE.map(h => {
      const s = Math.round(c.width * 0.19),
        k = document.createElement('canvas');
      k.width = k.height = s;
      const g = k.getContext('2d'),
        G = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      G.addColorStop(0, '#fffbe8');
      G.addColorStop(0.2, '#ffe6ad');
      G.addColorStop(0.34, h);
      G.addColorStop(0.46, h + 'cc');
      G.addColorStop(0.52, h + '55');
      G.addColorStop(1, h + '00');
      g.fillStyle = G;
      g.fillRect(0, 0, s, s);
      return k;
    });
  }
  spark(l, k) {
    if (!this.cv) return;
    for (let i = 0; i < 9 * k; i++)
      this.fx.push({
        l,
        x: 0,
        y: 0,
        vx: (Math.random() - 0.5) * 1.1,
        vy: -(0.6 + Math.random() * 1.5) * k,
        t: 0,
        d: 0.35 + Math.random() * 0.4,
      });
    this.fx.push({ l, ring: 1, t: 0, d: 0.32, k });
  }
  pop(t) {
    const p = document.createElement('p');
    p.className = 'pop';
    p.textContent = t;
    this.stage.append(p);
    setTimeout(() => p.remove(), 1400);
  }
  draw(dt) {
    const c = this.cv,
      g = this.g,
      W = c.width,
      H = c.height,
      d = this.dp;
    g.clearRect(0, 0, W, H);
    const hit = H - Math.min(H * 0.2, 74 * d),
      top = 4 * d,
      A = 1.55,
      mid = W / 2,
      narrow = 0.4,
      F = u => (1 - 1 / (1 + A * u)) / (1 - 1 / (1 + A)),
      Y = u => hit - (hit - top) * F(u),
      K = u => 1 - (1 - narrow) * F(u),
      X = (l, u) => mid + ((l - 1.5) / 4) * this.w0 * K(u),
      free = this.mode === 'free';
    const G = g.createLinearGradient(0, top, 0, H);
    G.addColorStop(0, 'rgba(8,12,20,0)');
    G.addColorStop(0.28, 'rgba(8,12,20,.42)');
    G.addColorStop(1, 'rgba(8,11,18,.74)');
    g.fillStyle = G;
    g.beginPath();
    g.moveTo(mid - (this.w0 / 2) * narrow, top);
    g.lineTo(mid + (this.w0 / 2) * narrow, top);
    g.lineTo(mid + (this.w0 / 2) * K(-0.14), H);
    g.lineTo(mid - (this.w0 / 2) * K(-0.14), H);
    g.fill();
    const S = this.S,
      L = S?.L,
      b = S ? this.beat(this.now() - this.out) : 0,
      span = S ? (2.3 * L.bpm) / 60 : 4;
    if (S && !free) {
      g.strokeStyle = 'rgba(214,190,150,.26)';
      for (let q = Math.ceil(b / L.beats) * L.beats; q < b + span; q += L.beats) {
        const u = (q - b) / span;
        g.lineWidth = 2.6 * d * K(u);
        g.beginPath();
        g.moveTo(mid - (this.w0 / 2) * K(u), Y(u));
        g.lineTo(mid + (this.w0 / 2) * K(u), Y(u));
        g.stroke();
      }
    }
    for (let l = 0; l < 4; l++) {
      const p = this.press[l];
      g.strokeStyle = p
        ? `rgba(255,${(200 + 40 * p) | 0},${(150 + 60 * p) | 0},${0.5 + 0.5 * p})`
        : 'rgba(230,214,186,.42)';
      g.lineWidth = (3.4 - l * 0.62) * d;
      g.beginPath();
      g.moveTo(X(l, 1), top);
      const w = p * 5 * d * Math.sin(performance.now() * 0.09);
      g.quadraticCurveTo((X(l, 1) + X(l, -0.12)) / 2 + w, (top + H) / 2, X(l, -0.12), H);
      g.stroke();
    }
    const R = this.w0 * 0.092;
    for (let l = 0; l < 4; l++) {
      const p = this.press[l],
        x = X(l, 0),
        r = R * (1 - 0.08 * p);
      g.fillStyle = p ? `rgba(255,170,80,${0.25 + 0.5 * p})` : 'rgba(24,44,72,.62)';
      g.strokeStyle = '#f1eee4';
      g.lineWidth = 3 * d;
      g.beginPath();
      g.ellipse(x, hit, r, r * 0.72, 0, 0, 7);
      g.fill();
      g.stroke();
      if (!this.G.phone) {
        g.fillStyle = 'rgba(241,238,228,.92)';
        g.font = `650 ${15 * d}px 'National Park', sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(KEYNAMES[l], x, H - 20 * d);
      }
    }
    if (S && this.ch && !free)
      for (let i = this.ch.length - 1; i >= 0; i--) {
        const e = this.ch[i];
        if (e.b > b + span || e.b < b - 1.2 || e.st === 1 || i < this.first) continue;
        const u = (e.b - b) / span;
        if (u < -0.16) continue;
        const x = X(e.l, u),
          y = Y(u),
          s = R * 2.55 * K(u),
          a = e.st === 2 ? 0.25 : clamp((1 - u) * 5);
        g.globalAlpha = a;
        if (e.k === 'blow' && e.d > 1.2) {
          const u2 = Math.min(1, (e.b + e.d - 0.3 - b) / span),
            x2 = X(e.l, u2),
            y2 = Y(u2);
          g.strokeStyle = HUE[e.l] + '99';
          g.lineWidth = R * 0.5 * K(u);
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x2, y2);
          g.stroke();
        }
        g.drawImage(this.glow[e.l], x - s / 2, y - s * 0.38, s, s * 0.76);
        g.globalAlpha = 1;
      }
    g.globalCompositeOperation = 'lighter';
    for (const f of this.fx) {
      f.t += dt;
      const k = 1 - f.t / f.d;
      if (k <= 0) continue;
      const x = X(f.l, 0);
      if (f.ring) {
        g.strokeStyle = `rgba(255,${(190 + 50 * (f.k - 1)) | 0},110,${k})`;
        g.lineWidth = 5 * d * k;
        g.beginPath();
        const r = R * (1 + (1 - k) * 0.9);
        g.ellipse(x, hit, r, r * 0.72, 0, 0, 7);
        g.stroke();
      } else {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += dt * 1.2;
        g.fillStyle = `rgba(255,${(150 + 90 * k) | 0},${(60 + 80 * k) | 0},${k})`;
        const q = (1 + 2.2 * k) * d;
        g.fillRect(x + f.x * R * 3, hit + f.y * R * 3, q, q);
      }
    }
    this.fx = this.fx.filter(f => f.t < f.d);
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ for real players: chords coming up, and how loud you are
  realLook() {
    const S = this.S;
    this.stage.replaceChildren();
    this.cv = null;
    if (this.mode !== 'real') return;
    const bar = this.bar(
        S ? `<button class="wide line" data-b>${this.back ? 'Backing off' : 'Backing on'}</button>` : '',
      ),
      p = document.createElement('div');
    p.className = 'real';
    p.innerHTML = `${S ? '<div class="strip"></div>' : "<p>You're live. Play, sing, whatever you like. Everyone hears it from where you are.</p>"}<div class="level"><i></i></div>`;
    this.stage.append(bar, p);
    this.meter = p.querySelector('.level');
    this.sbar = -1;
    const b = bar.querySelector('[data-b]');
    if (b)
      b.onclick = () => {
        this.back = !this.back;
        store.set('back', this.back ? 1 : 0);
        b.textContent = this.back ? 'Backing off' : 'Backing on';
        if (!this.back) for (const h of this.ring) h?.stop(undefined, 0.1);
      };
  }
  strip(b) {
    const L = this.S.L,
      el = this.stage.querySelector('.strip');
    if (!el) return;
    const i = Math.max(0, Math.floor(b / L.beats));
    if (i !== this.sbar) {
      this.sbar = i;
      el.innerHTML = L.bars
        .slice(i, i + 4)
        .map((x, k) => `<span class="${k ? '' : 'on'}">${x.ch.map(c => `<b>${c}</b>`).join('')}</span>`)
        .join('');
    }
    el.style.setProperty('--b', clamp((b / L.beats) % 1).toFixed(3));
  }
}
