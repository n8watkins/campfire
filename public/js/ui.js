// What's on the glass: buttons, name tags, messages and sheets.
import { rng } from './math.js';
const S = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.500 6.500 0 0 0 13 0M12 18v3M8.500 21h7"/>',
  micoff:
    '<path d="M15 9V6a3 3 0 0 0-5.700-1.300M9 9v2a3 3 0 0 0 4.500 2.600M5.500 11.500a6.500 6.500 0 0 0 10.300 5.300M18.500 11.500c0 .9-.2 1.800-.5 2.600M12 18v3M8.500 21h7M4 3.500l16 17"/>',
  cam: '<rect x="3" y="7" width="12.500" height="10.500" rx="2.500"/><path d="M15.500 11l5-3v8.500l-5-3"/>',
  people:
    '<circle cx="9" cy="8" r="3.200"/><path d="M3.200 19.500c.4-3.600 2.700-5.600 5.800-5.600s5.400 2 5.800 5.600M15.200 5.300a3 3 0 0 1 0 5.600M17 14.300c2.200.6 3.500 2.400 3.800 5.200"/>',
  wave: '<path d="M8 12.500V6.200a1.400 1.400 0 0 1 2.800 0V11m0-5.800a1.400 1.400 0 0 1 2.800 0V11m0-4.400a1.400 1.400 0 0 1 2.800 0V13c0 4.500-2.200 7.600-5.600 7.600-2.600 0-4-1.300-5.200-3.700L4 13.700a1.400 1.400 0 0 1 2.400-1.400L8 14"/>',
  torch:
    '<path d="M3.500 9.500h9.500l3.500-2.500v10L13 14.500H3.500zM8 9.500v5M19 8.500l2-1M19.300 12h2.200M19 15.500l2 1"/>',
  guitar:
    '<path d="M14.200 9.800 20 4m-1.700-1.200 3 3M13.800 9c-1.600-1-3.300-.7-4.300.5-.7.9-.7 1.800-1.600 2.300-1 .6-2.300.4-3.400 1.500-1.700 1.700-1.400 4 .2 5.600s3.900 1.900 5.600.2c1.100-1.100.9-2.400 1.500-3.400.5-.9 1.400-.9 2.300-1.600 1.200-1 1.500-2.700.5-4.300"/><circle cx="10" cy="14" r="1.500"/>',
  banjo: '<circle cx="9" cy="15" r="5.700"/><circle cx="9" cy="15" r="3.100"/><path d="M13 11l6.500-6.500M18 3l3 3"/>',
  drum: '<ellipse cx="12" cy="5.500" rx="7" ry="2.500"/><path d="M5 5.500c0 4 3.600 6 4 8.500l-1 6.500h8L15 14c.4-2.500 4-4.500 4-8.500"/>',
  harmonica:
    '<rect x="2.500" y="8" width="19" height="8" rx="2.500"/><path d="M6.500 12h.01M9.250 12h.01M12 12h.01M14.750 12h.01M17.500 12h.01"/>',
  mallow:
    '<path d="M3 21l9.300-9.300"/><rect x="11.300" y="3.800" width="8.800" height="9" rx="3" transform="rotate(45 15.700 8.300)"/>',
  fire: '<path d="M12 3c.5 3.500 5.500 5.500 5.500 11a5.500 5.500 0 0 1-11 0c0-2.200 1-3.600 2-4.700.3 1.400.9 2.200 1.800 2.500C9.800 8.500 10.500 5.500 12 3z"/>',
  log: '<ellipse cx="18" cy="12" rx="2.800" ry="4.500"/><path d="M18 7.500H6c-1.500 0-2.800 2-2.800 4.500s1.300 4.500 2.800 4.500h12M7 10.500h5M9 13.500h4"/>',
  axe: '<path d="M5 21 15.500 7.500M12.500 5.500c2-2.300 4.500-3 7-2.500-.3 3-1.300 5.800-3.500 7.800z"/>',
  mug: '<path d="M5 7.500h11v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM16 10h2a2.700 2.700 0 0 1 0 5.500h-2M8.500 4.500c-.8-1 .8-1.600 0-2.600M12.500 4.500c-.8-1 .8-1.600 0-2.600"/>',
  stone:
    '<path d="M3 17.500c2-1.500 3.500-1.500 5.500 0s3.500 1.500 5.500 0 3.500-1.500 6.500 0"/><ellipse cx="16" cy="8" rx="4" ry="2.200"/><path d="M4 12.500C5.500 9.500 7.500 8 10 7.800"/>',
  sit: '<circle cx="9.500" cy="4.800" r="2.200"/><path d="M9.500 9v5.500h6l1.500 5M6.500 11.500v6.500h6"/>',
  stand:
    '<circle cx="12" cy="4.500" r="2.200"/><path d="M12 8.500v6M8.300 11h7.400M12 14.500 9.500 21M12 14.500l2.500 6.500"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
  left: '<path d="M14.500 5 8 12l6.500 7"/>',
  right: '<path d="M9.500 5l6.500 7-6.500 7"/>',
  down: '<path d="M12 4v10M7.500 10l4.500 4.500 4.500-4.500M5 19.500h14"/>',
  eat: '<path d="M19.300 9.800a7.700 7.700 0 1 1-6.700-6.100 2.700 2.700 0 0 0 2.700 3.100 2.700 2.700 0 0 0 4 3z"/>',
  song: '<path d="M9 18V5.500l10-2V16"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
  blow: '<path d="M3 9h10a2.500 2.500 0 1 0-2.500-2.500M3 13h15a2.500 2.500 0 1 1-2.500 2.500M3 17h7"/>',
  tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  dance:
    '<circle cx="13" cy="4.300" r="2.100"/><path d="M12.500 8.300 11 14l3.500 2.500L13 21M11 14l-3 2.500L5.500 15M12.500 8.300 8 7l-2.500 3M12.500 8.300l4.500 2.200 2.500-3"/>',
  laugh:
    '<circle cx="12" cy="12" r="8.800"/><path d="M7.500 13.500c.6 2.600 2.300 4 4.500 4s3.900-1.400 4.500-4zM7.500 9.800c.5-.8 1.700-.8 2.200 0M14.300 9.800c.5-.8 1.700-.8 2.200 0"/>',
  clap: '<path d="M7 13 4.800 10.800M9 10.500 6 7.500M11.300 9 8 5.700M7 13l5 5c2 2 5 2.400 7 .4s2-4.400.7-6.900L17.500 7.400a1.300 1.300 0 0 0-2.300 1.200l.8 1.700-3-3M14.500 2.800l.3 1.900M18.500 2.500l-.8 1.700"/>',
  yawn: '<path d="M5 19c3 2 11 2 14 0M4 5l3 2M20 5l-3 2M12 4v3"/><circle cx="12" cy="13" r="3.500"/>',
};
export const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${S[n] || S.x}</svg>`;
export const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class Ui {
  constructor(keys) {
    this.keys = keys;
    this.sig = '';
    this.tags = new Map();
    this.speckle();
    const fill = (id, n) => {
      const e = $(id);
      if (e) e.innerHTML = icon(n);
    };
    fill('#prev', 'left');
    fill('#next', 'right');
    fill('#b-mic', 'micoff');
    fill('#b-cam', 'cam');
    this.sayEl = $('#say');
    this.do = $('#do');
    this.sheetEl = $('#sheet');
    this.q = [];
    addEventListener('keydown', e => {
      if (e.key === 'Escape') this.close();
    });
  }
  /** white flecks fired into the glaze */
  speckle() {
    const c = document.createElement('canvas'),
      n = 380,
      r = rng(12);
    c.width = c.height = n;
    const g = c.getContext('2d');
    for (let i = 0; i < 430; i++) {
      const s = 0.5 + r() ** 5 * 3.1,
        x = r() * n,
        y = r() * n;
      g.fillStyle = `rgba(236,240,244,${(0.22 + r() * 0.5).toFixed(2)})`;
      for (const [a, b] of [
        [0, 0],
        [n, 0],
        [-n, 0],
        [0, n],
        [0, -n],
      ]) {
        g.beginPath();
        g.ellipse(x + a, y + b, s, s * (0.6 + r() * 0.5), r() * 3, 0, 7);
        g.fill();
      }
    }
    document.documentElement.style.setProperty('--speck', `url(${c.toDataURL()})`);
  }
  progress(p) {
    const m = $('#match');
    m.style.setProperty('--p', p.toFixed(3));
    m.setAttribute('aria-valuenow', Math.round(p * 100));
  }
  /** a line of text for a moment. One that lasts for ever comes back after whatever else is said, until stay is emptied */
  say(t, ms = 3800) {
    clearTimeout(this.st);
    this.sayEl.textContent = t;
    this.sayEl.classList.add('on');
    if (ms === Infinity) this.stay = t;
    else
      this.st = setTimeout(() => (this.stay ? this.say(this.stay, Infinity) : this.sayEl.classList.remove('on')), ms);
  }
  /** list: [{id,label,icon,fn,off,m,key}] first is the big one */
  actions(list) {
    const sig = list.map(a => a.id + a.label + (a.off ? 1 : 0)).join('|');
    this.acts = list;
    if (sig !== this.sig) {
      this.sig = sig;
      this.do.replaceChildren(
        ...list.map((a, i) => {
          const b = document.createElement('button');
          b.className = (i === list.length - 1 ? 'main' : '') + (a.off ? ' off' : '');
          b.innerHTML = `<span>${esc(a.label)}${this.keys && a.key ? `<kbd>${a.key}</kbd>` : ''}</span><span class="pan">${icon(a.icon)}${a.m !== undefined ? '<i class="meter"></i>' : ''}</span>`;
          b.setAttribute('aria-label', a.label);
          const id = a.id;
          b.addEventListener('click', () => this.acts.find(q => q.id === id)?.fn());
          return b;
        }),
      );
    }
    list.forEach((a, i) => {
      if (a.m !== undefined) {
        const e = this.do.children[i]?.querySelector('.meter');
        if (e) {
          e.style.setProperty('--m', a.m.toFixed(3));
          e.style.setProperty('--mc', a.mc || 'var(--ember)');
        }
      }
    });
  }
  tag(id, name, x, y, k, talk, mute) {
    let e = this.tags.get(id);
    if (!e) {
      e = document.createElement('span');
      $('#tags').append(e);
      this.tags.set(id, e);
    }
    if (e.n !== name) e.textContent = e.n = name;
    if (k <= 0) {
      if (!e.hid) {
        e.hid = true;
        e.style.visibility = 'hidden';
      }
      return;
    }
    if (e.hid) {
      e.hid = false;
      e.style.visibility = '';
    }
    e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%) scale(${(0.7 + 0.3 * k).toFixed(3)})`;
    e.style.opacity = Math.min(1, k * 1.6).toFixed(2);
    e.style.setProperty('--v', talk > 0.04 ? Math.min(1.3, 0.7 + talk).toFixed(2) : 0);
    e.classList.toggle('on', talk > 0.04);
    e.classList.toggle('mute', !!mute);
  }
  untag(id) {
    this.tags.get(id)?.remove();
    this.tags.delete(id);
  }
  open(kind, html, left) {
    if (this.kind === kind) {
      this.close();
      return null;
    }
    const s = this.sheetEl;
    this.kind = kind;
    s.className = left ? 'left' : '';
    s.innerHTML = `<button class="x" aria-label="Close">${icon('x')}</button>${html}`;
    s.hidden = false;
    s.scrollTop = 0;
    s.querySelector('.x').onclick = () => this.close();
    s.querySelector('h2') && s.setAttribute('aria-label', s.querySelector('h2').textContent);
    return s;
  }
  close() {
    if (!this.kind) return;
    this.kind = null;
    this.sheetEl.hidden = true;
    this.onclose?.();
  }
  rows(items) {
    return `<ul class="rows">${items.map((r, i) => `<li style="padding:0"><button data-i="${i}" style="width:100%;margin:0;border:0;min-height:54px;padding:7px 10px;font-size:inherit;font-weight:inherit">${icon(r.icon)}<span><b>${esc(r.label)}</b>${r.note ? `<small>${esc(r.note)}</small>` : ''}</span></button></li>`).join('')}</ul>`;
  }
  pick(kind, title, note, items, left) {
    const s = this.open(kind, `<h2>${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}${this.rows(items)}`, left);
    if (s)
      for (const b of s.querySelectorAll('[data-i]'))
        b.onclick = () => {
          this.close();
          items[+b.dataset.i].fn();
        };
    return s;
  }
  black(on, text = '') {
    const b = $('#black');
    if (text || on) b.firstElementChild.textContent = text;
    b.classList.toggle('on', on);
  }
}
export { esc };
