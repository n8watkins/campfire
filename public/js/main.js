// Camp Nightlong. Ties the world, the people, the sound and the network together.
import { Engine } from './engine.js';
import { gl } from './gl.js';
import { Body, Person, CAST, B } from './people.js';
import { v3, m4, clamp, lerp, damp, dampAngle, wrapPi, smooth, TAU } from './math.js';
import {
  SEATS,
  SPAWN,
  CRATE,
  COOLER,
  KETTLE,
  PILE,
  STUMP,
  DOCK,
  LANTERNS,
  TENTS,
  TREES,
  collide,
  floorAt,
  ground,
  onDock,
  inLake,
  shoreZ,
} from './world.js';
import { HOLD, INSTRUMENTS, BEAR, burnt, fireLevel, fireRing, toastWord, cleanCamp } from './rules.js';
import { Net } from './net.js';
import { Input, touch } from './input.js';
import { Ui, $, icon, esc } from './ui.js';
import { Sound } from './sound.js';
import { Voice, opusOk } from './voice.js';
import { Beast } from './beast.js';
import { Jam } from './jam.js';
import { Face } from './face.js';

const Q = new URLSearchParams(location.search),
  store = {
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
const phone = touch && Math.min(screen.width, screen.height) < 820,
  camp = cleanCamp(Q.get('camp'));
export const G = {
  phase: 'load',
  R: new Map(),
  logs: [],
  pile: 0,
  treats: true,
  song: null,
  level: 1,
  t: 0,
  bear: null,
  flights: [],
  phone,
  chips: [],
  hushed: new Set(), // by name, because the numbers change when somebody comes back
};
window.G = G;
try {
  sessionStorage.removeItem('camp.boot'); // see boot.js
} catch {
  /* private window */
}
const ui = (G.ui = new Ui(!touch)),
  snd = (G.snd = new Sound(phone)),
  input = (G.input = new Input($('#view'), $('#stick')));
const cam = (G.cam = {
  yaw: 0,
  pitch: -0.12,
  dist: 3,
  want: 2.9,
  eye: [0, 1.3, 3],
  at: [0, 1, 0],
  f: [0, 0, -1],
  fov: (58 * Math.PI) / 180,
  shake: 0,
});

// ================================================================= loading
function fail(e) {
  console.error(e);
  const m = String(e?.message || e);
  document.body.classList.remove('loading');
  $('#match').hidden = true;
  trouble(
    m === 'nogl' || m === 'nohdr'
      ? "This browser can't draw the campsite. Try the latest Chrome, Safari, Edge or Firefox with graphics acceleration turned on."
      : "The campsite didn't finish loading. Check your connection and reload.",
  );
}
/** what went wrong, under the title, where a phone held sideways otherwise leaves the line out */
function trouble(t) {
  $('#lead').textContent = t;
  document.body.classList.add('trouble');
}
function pickTier() {
  const f = Q.get('q') || store.get('look');
  if (f === 'lo' || (f === 'hi' && (!phone || Q.get('q')))) return f;
  if (touch) return 'lo'; // a tablet has the people list to ask for more, and may not have the memory for it
  const c = document.createElement('canvas').getContext('webgl2'),
    x = c?.getExtension('WEBGL_debug_renderer_info'),
    n = x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : '';
  c?.getExtension('WEBGL_lose_context')?.loseContext();
  return /swiftshader|llvmpipe|basic render|mali|adreno|powervr|hd graphics [2-5]\d{2,3}\b/i.test(n) ? 'lo' : 'hi';
}
let av = clamp(+(store.get('av') ?? Math.random() * 12) | 0, 0, 11),
  worn = 0,
  doll = null,
  E = null;
async function load() {
  const tier = (G.tier = pickTier());
  let a = 0,
    b = 0;
  const show = () => ui.progress(clamp(a * 0.72 + b * 0.28));
  const body = Body.load(CAST[av], tier).then(x => {
    b = 1;
    show();
    return x;
  });
  E = G.E = await Engine.create($('#view'), tier, p => {
    a = p;
    show();
  });
  wear(await body);
  G.beast = new Beast(E);
  G.beast.onstep = (p, v) =>
    snd.play(onDock(p[0], p[2]) ? snd.b.dock : snd.b.dirt, p[0], p[1], p[2], {
      v: 0.5 + v * 0.16,
      r: 0.58 + Math.random() * 0.1,
      ref: 3,
      wet: 0.1,
    });
  G.opus = await opusOk();
  ui.progress(1);
  G.phase = 'door';
  document.body.classList.remove('loading');
  $('#go').disabled = false;
  last = performance.now();
  requestAnimationFrame(frame);
  who();
}
function wear(b, hello) {
  doll?.free();
  doll = new Person(b);
  worn = CAST.indexOf(b.id);
  Object.assign(doll, { pos: [1.02, 0, -0.62], yaw: -0.12, smile: 0.55 });
  doll.pos[1] = floorAt(...[doll.pos[0], doll.pos[2]]);
  if (hello) doll.gesture('wave');
}
let turn = 0;
/** a camper is a megabyte or more, so the next one is fetched when somebody reaches for the arrows and not before */
const reach = d => G.phase === 'door' && Body.load(CAST[(av + d + 12) % 12], G.tier).catch(() => {});
async function cycle(d) {
  av = (av + d + 12) % 12;
  store.set('av', av);
  const n = ++turn;
  snd.tap?.();
  $('#door').classList.add('dressing');
  const b = await Body.load(CAST[av], G.tier).catch(() => null);
  if (n !== turn) return;
  $('#door').classList.remove('dressing');
  if (!b || G.phase !== 'door') return;
  wear(b, true);
  reach(d);
}
async function who() {
  if (G.phase !== 'door') return;
  try {
    const { n } = await (await fetch('/who?camp=' + camp)).json();
    $('#who').textContent =
      n > 1
        ? `${n} people are at the fire.`
        : n === 1
          ? 'One person is at the fire.'
          : camp === 'main'
            ? "Nobody's here yet. The fire's already going."
            : `You're first to ${camp}. The fire's already going.`;
  } catch {
    /* offline */
  }
  setTimeout(who, 7000);
}

// ================================================================= people
class Camper {
  constructor(id, name, a) {
    this.id = id;
    this.name = name;
    this.av = a;
    this.buf = [];
    this.late = 60;
    this.mode = 0;
    this.dress(0);
  }
  /** fetch their body, and keep trying: a friend you can hear but not see is no good to anyone */
  dress(n) {
    if (this.gone) return;
    Body.load(CAST[this.av % 12], G.tier).then(
      b => {
        if (this.gone) return;
        this.p = new Person(b);
        this.p.onstep = (p, sp) => {
          const d = onDock(p.vp[0], p.vp[2]);
          snd.step(p.vp[0], p.vp[1], p.vp[2], d, sp, false);
        };
      },
      () => setTimeout(() => this.dress(n + 1), Math.min(15000, 2000 * 1.6 ** n)),
    );
  }
  push(s, t) {
    const l = t - s.t;
    this.late = l > this.late ? Math.min(420, l) : this.late + (l - this.late) * 0.01;
    const b = this.buf;
    if (b.length && s.t < b[b.length - 1].t - 5000) b.length = 0; // the camp's clock started over
    if (b.length && s.t <= b[b.length - 1].t) return;
    b.push(s);
    if (b.length > 40) b.shift();
    this.seat = s.seat;
    this.cam = s.cam;
    this.live = s.live;
  }
  update(dt, now) {
    const p = this.p,
      b = this.buf;
    if (!p || !b.length) return;
    const rt = now - Math.max(95, this.late + 75);
    while (b.length > 2 && b[1].t <= rt) b.shift();
    const s0 = b[0],
      s1 = b[1] || s0;
    let k = s1 === s0 ? 0 : clamp((rt - s0.t) / Math.max(1, s1.t - s0.t));
    const L = f => lerp(s0[f], s1[f], k),
      s = k > 0.5 ? s1 : s0;
    let x = L('x'),
      z = L('z');
    const yaw = s0.yaw + wrapPi(s1.yaw - s0.yaw) * k,
      over = clamp((rt - s1.t) / 1000, 0, 0.25);
    let sp = L('sp');
    if (over > 0 && s1.sp > 0.1) {
      x += Math.sin(s1.yaw) * s1.sp * over;
      z += Math.cos(s1.yaw) * s1.sp * over;
      if (rt - s1.t > 400) sp = 0;
    }
    if (this.out) {
      this.outT += dt;
      p.hidden = this.outT > 1.4;
    } else p.hidden = false;
    if (s.seat >= 0 && p.seat !== s.seat) {
      p.pos = [x, floorAt(x, z), z];
      p.sit(s.seat);
    } else if (s.seat < 0 && p.mode === 'sit') p.stand();
    if (p.mode !== 'sit') {
      if (Math.hypot(p.pos[0] - x, p.pos[2] - z) > 4) p.first = true;
      if (!(p.base === 'standup' && sp < 0.1)) p.pos = [x, floorAt(x, z), z];
      p.yaw = yaw;
      p.mode = s.mode === 2 ? 'crouch' : 'stand';
      p.speed = sp;
    }
    const h = HOLD[s.hold];
    if (p.hold !== h) p.hold = h || null;
    p.mallow = s.mallow;
    p.roast = s.roast;
    p.toast = L('toast');
    p.pitch = L('pitch');
    const la = yaw + L('look'),
      pe = p.pitch,
      e = p.eye;
    p.lookAt = [
      e[0] + Math.sin(la) * Math.cos(pe) * 6,
      e[1] + Math.sin(pe) * 6,
      e[2] + Math.cos(la) * Math.cos(pe) * 6,
    ];
    this.x = x;
    this.z = z;
    const m = G.voice?.sp.get(this.id)?.m;
    if (this.live && INSTRUMENTS.includes(p.hold) && !p.face) G.jam.lips(p, this, m);
    else lips(p, m, this.live);
    p.update(dt, Math.hypot(p.vp[0] - cam.eye[0], p.vp[2] - cam.eye[2]) < 22);
    if (p.hold && INSTRUMENTS.includes(p.hold)) G.jam.moves(p, this);
    G.voice?.at(this.id, p.mouth);
  }
}
function lips(p, m, playing) {
  if (p.face) {
    const k = playing ? 0 : 0.4;
    p.talk = playing ? 0 : m?.talk || 0;
    p.jaw = 0;
    for (let i = 0; i < 14; i++) p.vis[i] = m && m.talk > 0.02 ? m.vis[i] * k : 0;
    return;
  }
  if (m && m.talk > 0.02) {
    p.talk = m.talk;
    p.jaw = m.jaw;
    p.vis.set(m.vis);
  } else {
    p.talk = p.jaw = 0;
    p.vis.fill(0);
  }
}
const me = (G.me = {
  id: 0,
  name: '',
  p: null,
  x: 0,
  z: 0,
  yaw: Math.PI,
  sp: 0,
  seat: -1,
  hold: '',
  toast: 0,
  mallow: false,
  roast: false,
  sent: 0,
  chopT: -1,
  out: false,
});
const all = () => {
  const a = [];
  if (me.p) a.push(me.p);
  for (const r of G.R.values()) if (r.p) a.push(r.p);
  return a;
};

// ================================================================= joining
for (const [id, d] of [
  ['#prev', -1],
  ['#next', 1],
]) {
  $(id).onclick = () => cycle(d);
  for (const e of ['pointerenter', 'pointerdown', 'focus']) $(id).addEventListener(e, () => reach(d));
}
addEventListener('keydown', e => {
  if (G.phase === 'door' && e.target.id !== 'name') {
    if (e.key === 'ArrowLeft') cycle(-1);
    if (e.key === 'ArrowRight') cycle(1);
  }
});
/** a phone locks itself after half a minute of just sitting and talking, which is most of camping */
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
const NOSOUND = "The sound didn't load. It tries again whenever you tap.";
$('#name').value = store.get('name') || '';
$('#voice').checked = store.get('voice') !== '0';
$('#enter').addEventListener('submit', async e => {
  e.preventDefault();
  if (G.phase !== 'door') return;
  const name = $('#name').value.trim(),
    wantMic = $('#voice').checked;
  if (!name) {
    $('#name').focus();
    $('#who').textContent = 'Put your name in first, so your friends know who you are.';
    return;
  }
  G.phase = 'joining';
  awake();
  store.set('name', name);
  store.set('voice', wantMic ? '1' : '0');
  $('#name').blur();
  $('#go').disabled = true;
  $('#go').textContent = 'Walking in…';
  // Sound and microphone get ready on the way. Nobody stands at the gate because a question went unanswered.
  const sound = snd.start().catch(x => console.warn('sound', x));
  G.voice = new Voice(snd, { now: () => G.net.now(), raw: b => G.net?.raw(b) }, k => {
    if (k !== 'ended') return;
    if (G.jam.mode === 'real') {
      G.jam.talking = false;
      G.jam.leave();
    }
    micLook();
    ui.say('Your microphone was disconnected.');
  });
  G.voice.opus = G.opus;
  me.name = name;
  me.p = doll;
  doll = null;
  me.p.onstep = (p, sp) => snd.step(p.vp[0], p.vp[1], p.vp[2], onDock(p.vp[0], p.vp[2]), sp, true);
  G.jam ??= new Jam(G);
  // the key is how the camp knows it's still you when your phone swaps Wi-Fi for cellular
  G.net = new Net({ n: name, a: worn, camp, opus: G.opus, k: crypto.randomUUID?.() || String(Math.random()) }, onNet);
  micLook();
  joinTimer = setTimeout(() => {
    if (G.phase === 'joining') $('#who').textContent = 'Still trying to reach the camp. Check your connection.';
  }, 6000);
  await sound;
  if (!snd.ready) G.micErr = NOSOUND;
  else {
    if (G.jam.S) G.jam.sound().catch(() => {});
    if (wantMic)
      try {
        await G.voice.start(false);
      } catch (x) {
        G.micErr =
          x.name === 'NotAllowedError'
            ? "Your microphone is blocked, so friends can't hear you. You can allow it in your browser's settings."
            : 'No microphone found. You can still hear everyone.';
      }
  }
  micLook();
  if (G.micErr && G.phase === 'camp') ui.say(G.micErr, 6500);
});
let joinTimer = 0;
function begin(m) {
  clearTimeout(joinTimer);
  const fresh = G.phase !== 'camp',
    was = me.out,
    moved = !fresh && m.camp !== G.camp;
  if (me.id !== m.id) me.cuts = 0;
  me.id = m.id;
  me.out = !!m.out;
  G.net.hi.camp = m.camp;
  for (const r of [...G.R.values()]) forget(r.id);
  G.voice?.muted.clear(); // the ones you muted are remembered by name
  for (const c of m.people) meet(c);
  G.logs = m.logs.map(g => ({ ...g }));
  G.pile = m.pile;
  G.treats = m.treats;
  G.song = m.song;
  G.camp = m.camp;
  if (G.voice) G.voice.room = m.opus;
  G.jam.song(m.song);
  G.bear = m.bear ? { st: m.bear, buf: [] } : null;
  crowd();
  if (fresh) {
    [me.x, me.z, me.yaw] = m.at;
    const p = me.p;
    p.pos = [me.x, floorAt(me.x, me.z), me.z];
    p.yaw = me.yaw;
    p.first = true;
    p.gest = null;
    p.smile = 0.2;
    ui.black(true);
    $('#door').classList.add('away');
    setTimeout(() => {
      G.phase = 'camp';
      guard();
      cam.yaw = Math.PI;
      cam.pitch = -0.1;
      cam.dist = 3.4;
      cam.want = phone && innerHeight > innerWidth ? 3.3 : 2.9;
      cam.snap = true;
      $('#door').hidden = true;
      $('#hud').hidden = false;
      input.enabled = true;
      ui.black(false);
      setTimeout(
        () =>
          ui.say(
            (m.camp !== camp && "That camp is full, so you're at a second fire.") ||
              G.micErr ||
              (touch
                ? 'Left thumb walks. Right thumb looks around.'
                : 'W A S D to walk, drag to look, E to do things.'),
            6500,
          ),
        1500,
      );
    }, 620);
  } else {
    if (was && !me.out) wake(m.at); // the bear left while you were away
    if (!was && me.out) lights('The bear got you while your connection was gone.');
    if (me.hold === 'log' && !m.log) hold('');
    G.net.send(me.seat >= 0 ? { t: 'sit', i: me.seat } : { t: 'up' }); // you may have got up without them hearing
    me.key = ''; // say where you are now, even if you haven't moved and nobody is looking at this page
    send(1);
    ui.stay = '';
    if (moved) later("Your camp filled up while you were away, so you're at a second fire.");
    else if (G.net.told) ui.say("You're back in camp.");
    // once everybody else has finished walking back in, or their names cover it
    if (m.v !== G.v) setTimeout(() => later('The camp just got an update. Reload the page when it suits you.'), 5000);
  }
  G.v ??= m.v;
}
/** something you should read, even if you're in another tab right now */
function later(t) {
  if (!document.hidden) return ui.say(t, 9000);
  document.addEventListener('visibilitychange', () => later(t), { once: true });
}
/** the bear has you */
function lights(why) {
  hold('');
  me.seat = -1;
  ui.black(true, why);
}
/** on your feet again by your tent */
function wake(at) {
  me.out = false;
  [me.x, me.z, me.yaw] = at;
  const p = me.p;
  p.pos = [me.x, floorAt(me.x, me.z), me.z];
  p.yaw = me.yaw;
  p.first = true;
  p.mode = 'stand';
  p.start('idle', 0.01);
  cam.yaw = me.yaw;
  cam.pitch = -0.08;
  cam.snap = true;
  ui.black(false);
}
function meet(c) {
  forget(c.id);
  const r = new Camper(c.id, c.n, c.a);
  if (c.s) r.buf.push({ sp: 0, pitch: 0, look: 0, toast: 0, ...c.s, t: 0 });
  r.seat = c.s?.seat ?? -1;
  r.out = !!c.out;
  r.outT = 9;
  G.R.set(c.id, r);
  if (G.hushed.has(c.n)) G.voice?.mute(c.id, true);
  return r;
}
function forget(id) {
  const r = G.R.get(id);
  if (!r) return;
  r.gone = true;
  r.p?.free();
  ui.untag(id);
  G.voice?.drop(id);
  G.R.delete(id);
}
function crowd() {
  const n = G.R.size + 1;
  $('#b-people').innerHTML = `${icon('people')}<span>${n}</span>`;
  $('#b-people').setAttribute('aria-label', `${n} ${n === 1 ? 'person' : 'people'} in camp`);
  if (ui.kind === 'people') {
    ui.close();
    people();
  }
}

// ================================================================= news from the camp
const BEAR_SAY = {
  rustle: 'Something rustled out past the trees.',
  dark: "The fire's nearly out, and something noticed.",
  quiet: "It's gone quiet. Something's moving in the trees.",
  scared: "That did it. The bear's running.",
  raid: "The bear's in the marshmallows.",
};
function onNet(k, a, b, c, d, e) {
  const r = typeof a === 'object' && a?.id !== undefined ? G.R.get(a.id) : null;
  switch (k) {
    case 'hello':
      begin(a);
      break;
    case 'lost':
      ui.say('Lost the camp. Finding the way back…', Infinity);
      break;
    case 'state':
      if (a !== me.id) G.R.get(a)?.push(b, c);
      break;
    case 'bearAt':
      if (!G.bear) G.bear = { st: b.hold, buf: [] };
      G.bear.st = b.hold;
      G.bear.buf.push(b);
      if (G.bear.buf.length > 30) G.bear.buf.shift();
      break;
    case 'audio':
      G.voice?.feed(a, b, c, d, e);
      break;
    case 'note':
      G.jam.remote(G.R.get(a), b);
      break;
    case 'face':
      G.R.get(a)?.p && G.face.in(G.R.get(a).p, b);
      break;
    case 'in':
      meet(a.p);
      G.jam.sayT = 0; // if you're playing, tell them what
      crowd();
      ui.say(`${a.p.n} walked into camp.`);
      break;
    case 'out': {
      const q = G.R.get(a.id);
      if (q) ui.say(`${q.name} left.`);
      forget(a.id);
      crowd();
      break;
    }
    case 'fire': {
      const old = new Set(G.logs.map(g => g.s + ':' + g.t));
      for (const g of a.logs)
        if (!old.has(g.s + ':' + g.t) && G.logs.length) {
          g.drop = 0.55;
          g.vy = 0;
        }
      for (const g of a.logs) {
        const o = G.logs.find(q => q.s === g.s && q.t === g.t);
        if (o?.drop) {
          g.drop = o.drop;
          g.vy = o.vy;
        }
      }
      G.logs = a.logs;
      G.pile = a.pile;
      break;
    }
    case 'nosit':
      if (me.seat === a.i) {
        standUp();
        ui.say('Someone beat you to that seat.');
      }
      break;
    case 'nolog':
      if (me.hold === 'log') {
        hold('');
        ui.say("The woodpile's empty. Someone needs to chop.");
      }
      break;
    case 'em':
      r?.p?.gesture(a.g);
      break;
    case 'swing':
      if (r?.p) r.chopT = 0;
      break;
    case 'eat':
      if (r) {
        r.p?.gesture('drink');
        r.p && snd.play(snd.b.crunch, ...r.p.mouth, { v: 0.5 });
      }
      break;
    case 'skip':
      toss(a);
      break;
    case 'codec':
      if (G.voice) G.voice.room = a.opus;
      break;
    case 'song':
      G.song = a.song;
      G.jam.song(a.song, a.by === me.id ? me : G.R.get(a.by));
      break;
    case 'tired':
      if (a.end) {
        const t =
          "Your internet connection has used up its share of the camp for today. A phone's own internet still works.";
        G.net.close();
        if (G.phase === 'camp') ui.say(t, Infinity);
        else trouble(t);
        break;
      }
      ui.say(
        "Your internet connection has used up today's share of sound, so friends can't hear you until tomorrow. Everything else still works.",
        12000,
      );
      break;
    case 'nosong':
      G.jam.asked = '';
      ui.say('Let this song finish first.');
      break;
    case 'treats':
      G.treats = a.on;
      if (a.on) ui.say('Somebody found another bag of marshmallows.');
      break;
    case 'say':
      ui.say(BEAR_SAY[a.k] || '', 5200);
      if (a.k === 'rustle' || a.k === 'quiet' || a.k === 'dark')
        setTimeout(
          () => G.bear && G.beast.at && snd.play(snd.b.sniff, ...G.beast.at, { v: 1, ref: 7, wet: 0.3 }),
          2500,
        );
      break;
    case 'bear': {
      if (a.st === BEAR.gone) {
        G.bear = null;
        break;
      }
      if (!G.bear) G.bear = { st: a.st, buf: [] };
      G.bear.st = a.st;
      const P = G.beast.at || [0, 1, 40];
      if (a.st === BEAR.stalk) {
        snd.play(snd.b.growl, ...P, { v: 1.3, ref: 6, wet: 0.4 });
        if (a.v === me.id) ui.say('The bear is looking right at you. Get to the fire, or get loud.', 5500);
      }
      if (a.st === BEAR.charge) {
        snd.play(snd.b.roar, ...P, { v: 1.6, ref: 8, wet: 0.5 });
        if (a.v === me.id) ui.say('Run!', 3000);
      }
      if (a.st === BEAR.flee) snd.play(snd.b.growl, ...P, { v: 0.8, ref: 5, r: 1.25 });
      break;
    }
    case 'caught': {
      snd.play(snd.b.roar, ...(a.id === me.id ? me.p.eye : r?.p?.eye || [0, 1, 0]), { v: 1.5, ref: 5, wet: 0.4 });
      if (a.id === me.id) {
        me.out = true;
        cam.shake = 1;
        setTimeout(() => {
          if (!me.out) return;
          ui.black(
            true,
            a.had === 'stick'
              ? 'The bear got you. It sat on you for a while and ate your marshmallow.'
              : a.had && INSTRUMENTS.includes(a.had)
                ? `The bear got you. It did not care for the ${a.had}.`
                : 'The bear got you. It sat on you for a while, sniffed your hair, and wandered off.',
          );
        }, 520);
        hold('');
        me.seat = -1;
      } else if (r) {
        r.out = true;
        r.outT = 0;
        ui.say(`The bear got ${r.name}!`, 4500);
      }
      break;
    }
    case 'wake':
      if (a.id === me.id) {
        wake(a.at);
        setTimeout(() => {
          me.p.gesture('stretch');
          ui.say('You wake up outside your tent. The night goes on.', 5000);
        }, 500);
      } else if (r) {
        r.out = false;
        r.buf = [
          {
            t: 0,
            x: a.at[0],
            z: a.at[1],
            yaw: a.at[2],
            sp: 0,
            mode: 0,
            seat: -1,
            hold: 0,
            pitch: 0,
            look: 0,
            toast: 0,
          },
        ];
        if (r.p) r.p.first = true;
      }
      break;
  }
}

// ================================================================= your character
const near = (o, r) => Math.hypot(o.x - me.x, o.z - me.z) < r;
function hold(h) {
  const was = me.hold;
  me.hold = h;
  if (h !== 'stick') {
    me.mallow = me.roast = false;
    me.toast = 0;
  }
  if (h !== 'axe') me.chopT = -1;
  if (me.p) {
    me.p.hold = h || null;
    me.p.sd = null;
  }
  // a singer with empty hands may still switch on a torch
  if (!INSTRUMENTS.includes(h) && (INSTRUMENTS.includes(was) || me.out)) G.jam?.leave();
}
function putAway() {
  if (me.hold === 'log') G.net.send({ t: 'back' });
  if (INSTRUMENTS.includes(me.hold) || me.hold === 'mug') snd.tap();
  hold('');
}
function take(h) {
  if (me.hold === 'log') G.net.send({ t: 'back' });
  hold(h);
  snd.tap();
}
function sitOn(i) {
  if (me.seat >= 0) return;
  me.seat = i;
  me.p.sit(i);
  me.sp = 0;
  G.net.send({ t: 'sit', i });
  const s = SEATS[i];
  cam.goal = s.yaw;
  cam.gp = s.kind === 'dock' ? -0.04 : -0.16;
  if (me.hold === 'log' || me.hold === 'axe') putAway();
  if (me.hold === 'stick' && s.kind !== 'dock') me.roast = true;
}
function standUp() {
  if (me.seat < 0) return;
  me.seat = -1;
  me.p.stand();
  [me.x, , me.z] = me.p.pos;
  me.yaw = me.p.yaw;
  me.roast = false;
  G.net.send({ t: 'up' });
}
const facing = o => {
  const a = Math.atan2(o.x - me.x, o.z - me.z);
  me.yaw = a;
  me.p.yaw = me.p.yaw + wrapPi(a - me.p.yaw) * 0.9;
};
function feed() {
  facing({ x: 0, z: 0 });
  hold('');
  me.p.gesture('clap');
  me.p.gw = 0;
  me.p.gest = null;
  G.net.send({ t: 'feed' });
}
function swing() {
  if (me.chopT >= 0) return;
  facing(STUMP);
  me.chopT = 0;
  G.net.send({ t: 'swing' });
}
function eat() {
  const w = toastWord(me.toast);
  snd.play(snd.b.crunch, ...me.p.mouth, { v: 0.55 });
  me.p.gesture('drink');
  G.net.send({ t: 'eat', q: me.toast });
  ui.say(
    {
      burnt: 'Pure charcoal. You ate it anyway.',
      dark: 'A bit dark, and somehow better for it.',
      golden: 'Golden outside, molten inside. Perfect.',
      warm: 'Warm and squishy. It could go longer.',
      cold: 'Straight from the bag. No shame in that.',
    }[w],
  );
  me.mallow = false;
  me.roast = false;
  me.toast = 0;
}
function toss(m) {
  const d = [Math.sin(m.a), Math.cos(m.a)],
    hops = [];
  let x = m.x,
    z = m.z,
    t = 0.16,
    L = 5 + m.p * 7,
    h = 0.5;
  const n = Math.round(1 + m.p * 7),
    y0 = ground(m.x, m.z) + 1.0;
  for (let i = 0; i <= n; i++) {
    hops.push({ x0: x, z0: z, x1: x + d[0] * L, z1: z + d[1] * L, t0: t, dur: L / (11 - i * 0.6), h: i ? h : 0.15 });
    x += d[0] * L;
    z += d[1] * L;
    t += L / (11 - i * 0.6);
    L *= 0.66;
    h *= 0.68;
  }
  G.flights.push({ hops, y0, t: 0, i: 0 });
}
function skipStone() {
  const a =
    inLake(me.x, me.z) > -3 || onDock(me.x, me.z, 0.3) ? (Math.cos(cam.yaw) < -0.2 ? cam.yaw : Math.PI) : Math.PI;
  facing({ x: me.x + Math.sin(a), z: me.z + Math.cos(a) });
  me.p.gesture('shrug');
  const m = {
    x: me.x + Math.sin(a) * 0.5,
    z: me.z + Math.cos(a) * 0.5,
    a: a + (Math.random() - 0.5) * 0.08,
    p: 0.25 + 0.75 * Math.random(),
  };
  setTimeout(() => {
    snd.play(snd.b.whoosh, ...me.p.eye, { v: 0.5, r: 1.3 });
    toss(m);
    G.net.send({ t: 'skip', ...m });
  }, 260);
}
const EMO = [
  ['wave', 'Wave', 'wave'],
  ['cheer', 'Cheer', 'stand'],
  ['clap', 'Clap', 'clap'],
  ['laugh', 'Laugh', 'laugh'],
  ['dance1', 'Dance', 'dance'],
  ['dance3', 'Groove', 'dance'],
  ['shrug', 'Shrug', 'people'],
  ['stretch', 'Stretch', 'yawn'],
];
function emote(g) {
  if (me.out) return;
  me.p.gesture(g);
  G.net.send({ t: 'em', g });
}
function torch() {
  if (me.hold === 'torch') putAway();
  else if (!me.hold || me.hold === 'mug') take('torch');
}
function emotes() {
  const L = EMO.filter(e => me.seat < 0 || !/^dance/.test(e[0])).map(([g, n, ic]) => [n, ic, () => emote(g)]);
  if (!me.hold || me.hold === 'mug' || me.hold === 'torch')
    L.push([me.hold === 'torch' ? 'Torch off' : 'Torch', 'torch', torch]);
  const s = ui.open(
    'emotes',
    `<h2>Do something</h2><div class="grid">${L.map((e, i) => `<button data-i="${i}">${icon(e[1])}${e[0]}</button>`).join('')}</div>`,
  );
  if (s)
    for (const b of s.querySelectorAll('[data-i]'))
      b.onclick = () => {
        ui.close();
        L[b.dataset.i][2]();
      };
}
function people() {
  const L = [...G.R.values()],
    url = location.origin + location.pathname + (G.camp && G.camp !== 'main' ? '?camp=' + G.camp : '');
  const s = ui.open(
    'people',
    `<h2>${L.length ? 'Around the fire' : "You're the only one here"}</h2>${L.length ? `<ul class="rows"><li><span><b>${esc(me.name)}</b><small>That's you</small></span></li>${L.map(r => `<li><span><b>${esc(r.name)}</b></span><button data-m="${r.id}">${G.voice?.muted.has(r.id) ? 'Unmute' : 'Mute'}</button></li>`).join('')}</ul>` : '<p>Send the link to a friend and they walk straight in, from a phone or a computer.</p>'}<button class="wide" id="copy">Copy the link to this camp</button>${G.camp === 'main' ? '<button class="wide line" id="own">Start a private camp</button>' : ''}${phone ? '' : `<button class="wide line" id="look">${G.tier === 'hi' ? 'Use lighter graphics' : 'Use richer graphics'}</button>`}`,
    true,
  );
  if (!s) return;
  for (const b of s.querySelectorAll('[data-m]'))
    b.onclick = () => {
      const id = +b.dataset.m,
        n = G.R.get(id)?.name,
        on = !G.voice?.muted.has(id);
      G.voice?.mute(id, on);
      if (n) on ? G.hushed.add(n) : G.hushed.delete(n);
      if (on) G.jam.drop(id); // and whatever they had planned to play
      b.textContent = on ? 'Unmute' : 'Mute';
    };
  s.querySelector('#copy').onclick = async e => {
    try {
      if (touch && navigator.share) await navigator.share({ title: 'Camp Nightlong', url });
      else {
        await navigator.clipboard.writeText(url);
        e.target.textContent = 'Link copied';
      }
    } catch (x) {
      if (x.name !== 'AbortError') e.target.textContent = url;
    }
  };
  const o = s.querySelector('#own');
  if (o)
    o.onclick = () => {
      const w = [
          'pine',
          'ember',
          'otter',
          'moss',
          'heron',
          'cedar',
          'loon',
          'birch',
          'marten',
          'lantern',
          'kettle',
          'granite',
        ],
        r = crypto.getRandomValues(new Uint32Array(3)),
        a = r[0] % w.length,
        b = (a + 1 + (r[1] % (w.length - 1))) % w.length;
      // long enough that nobody finds it by guessing
      location.search = `?camp=${w[a]}-${w[b]}-${r[2].toString(36).padStart(7, '0')}`;
    };
  const l = s.querySelector('#look');
  if (l)
    l.onclick = () => {
      store.set('look', G.tier === 'hi' ? 'lo' : 'hi');
      location.reload();
    };
}
function instruments() {
  ui.pick(
    'inst',
    'Pick something to play',
    '',
    [
      ['guitar', 'Guitar', 'Strum the chords'],
      ['banjo', 'Banjo', 'Quick and bright'],
      ['drum', 'Hand drum', 'Keep the beat'],
      ['harmonica', 'Harmonica', 'Carry the tune'],
    ]
      .map(([k, label, note]) => ({
        icon: k,
        label,
        note,
        fn: () => {
          take(k);
          ui.say('Sit down with it, or play standing.');
        },
      }))
      .concat({
        icon: 'mic',
        label: 'Just your voice',
        note: 'Sing along through your microphone',
        fn: () => {
          if (me.hold) putAway();
          G.jam.sheet(!!G.jam.S && G.jam.beat(G.jam.now()) < G.jam.S.L.end - 4);
        },
      }),
  );
}
function micLook() {
  const v = G.voice,
    b = $('#b-mic');
  b.innerHTML = icon(v?.live ? 'mic' : 'micoff');
  b.setAttribute('aria-pressed', !!v?.live);
  b.setAttribute('aria-label', v?.live ? 'Turn your microphone off' : 'Turn your microphone on');
}
async function toggleMic() {
  const v = G.voice;
  if (v.live) {
    if (G.jam.mode === 'real') {
      G.jam.talking = false;
      G.jam.leave();
    } else v.stop();
    store.set('voice', '0');
    micLook();
    ui.say("Your mic's off.");
    return;
  }
  try {
    await snd.start();
    if ((await v.start(false)) === false) return;
    store.set('voice', '1');
    ui.say("Your mic's on. Your character talks when you do.");
  } catch (e) {
    ui.say(
      !snd.ready
        ? NOSOUND
        : e.name === 'NotAllowedError'
          ? "Your microphone is blocked. Allow it in your browser's site settings."
          : 'No microphone found.',
    );
  }
  micLook();
}
G.micLook = micLook;
G.seats = SEATS;
G.sitOn = sitOn;
G.standUp = standUp;
G.hold = hold;
G.putAway = putAway;
G.emote = emote;
// A phone only turns a touch into a click when no other finger is down, and walking keeps a thumb down.
// So here a tap on a button counts by itself.
for (const box of ['#hud', '#sheet'])
  $(box).addEventListener(
    'touchstart',
    e => {
      const el = e.target,
        b = el.closest('button'),
        t = e.changedTouches[0],
        s = $('#sheet').scrollTop;
      if (!b) return;
      const end = x => {
        const u = [...x.changedTouches].find(q => q.identifier === t.identifier);
        if (!u) return;
        el.removeEventListener('touchend', end);
        el.removeEventListener('touchcancel', end);
        const moved = Math.hypot(u.clientX - t.clientX, u.clientY - t.clientY) > 16 || $('#sheet').scrollTop !== s;
        if (x.type !== 'touchend' || !x.cancelable || moved) return;
        x.preventDefault(); // or the browser would click it a second time
        b.click();
      };
      // on the very thing touched, so it still arrives if the buttons have changed by the time you let go
      el.addEventListener('touchend', end, { passive: false });
      el.addEventListener('touchcancel', end);
    },
    { passive: true },
  );
input.on.tap = () => ui.close();
$('#b-mic').onclick = toggleMic;
$('#b-people').onclick = people;
G.face = new Face(G);
G.face.show();
$('#b-cam').hidden = !navigator.mediaDevices?.getUserMedia;
$('#b-cam').onclick = () => G.face.toggle();
ui.onclose = () => {};

/** how much you seem to mean this thing: closer and straight ahead count for more */
const mean = o => {
  const x = o.x - me.x,
    z = o.z - me.z;
  return 1.6 * Math.cos(wrapPi(Math.atan2(x, z) - me.yaw)) + 1.2 * (1 - Math.hypot(x, z) / 2);
};
/** what you could do right now, best last (it gets the big button) */
function options() {
  const L = [],
    add = (id, label, ic, fn, w, o) => L.push({ id, label, icon: ic, fn, w, ...o });
  if (me.out || !me.p) return L;
  const h = me.hold,
    seated = me.seat >= 0,
    R = Math.hypot(me.x, me.z);
  if (G.jam.busy) return G.jam.options();
  if (h === 'log') {
    add('drop', 'Put it down', 'down', putAway, 1);
    if (R < 2.9) add('feed', 'Add it to the fire', 'fire', feed, 9);
  } else if (h === 'stick') {
    if (me.mallow) {
      const hot = me.toast > 1.02,
        c = toastWord(me.toast);
      if (R < 3.5) {
        if (hot && me.roast)
          add(
            'blow',
            'Blow it out',
            'blow',
            () => {
              me.toast = 0.99;
              me.roast = false;
              snd.play(snd.b.puff, ...me.p.mouth, { v: 0.6, r: 1.4 });
            },
            9,
          );
        else
          add(
            'roast',
            me.roast ? 'Pull it out' : 'Hold it over the fire',
            me.roast ? 'mallow' : 'fire',
            () => {
              me.roast = !me.roast;
              if (me.roast && me.seat < 0) facing({ x: 0, z: 0 });
            },
            8,
            {
              m: clamp(me.toast),
              mc: c === 'golden' ? '#ffcf6b' : c === 'dark' ? '#b3682f' : c === 'burnt' ? '#ee6a4b' : '#f1eee4',
            },
          );
      }
      if (!me.roast && me.toast > 0.14) add('eat', 'Eat it', 'eat', eat, me.toast > 0.42 ? 10 : 5);
    } else if (near(COOLER, 1.9) && G.treats)
      add(
        'more',
        'Another marshmallow',
        'mallow',
        () => {
          me.mallow = true;
          me.toast = 0;
          snd.tap();
        },
        9,
      );
    add('drop', 'Put the stick down', 'down', putAway, me.mallow ? 1 : 3);
  } else if (h === 'axe') {
    if (near(STUMP, 2.1)) add('chop', 'Chop', 'axe', swing, 9, { off: me.chopT >= 0 });
    add('drop', 'Leave the axe', 'down', putAway, 1);
  } else if (INSTRUMENTS.includes(h)) {
    L.push(...G.jam.offers());
    add('drop', `Put the ${h === 'drum' ? 'drum' : h} down`, 'down', putAway, 1);
  } else {
    if (h) add('drop', h === 'mug' ? 'Set the mug down' : 'Turn it off', 'down', putAway, h === 'torch' ? 2 : 1);
  }
  if (!h || h === 'mug' || h === 'torch') {
    if (near(COOLER, 1.75))
      add(
        'mallow',
        G.treats ? 'Roast a marshmallow' : 'No marshmallows left',
        'mallow',
        () => {
          if (!G.treats) {
            ui.say('The bear ate them all. Someone will find more.');
            return;
          }
          take('stick');
          me.mallow = true;
        },
        6 + mean(COOLER),
        { off: !G.treats },
      );
    if (near(CRATE, 2.0)) add('inst', 'Pick up an instrument', 'guitar', instruments, 6 + mean(CRATE));
    if (near(PILE, 1.9))
      add(
        'log',
        G.pile ? 'Grab a log' : 'The woodpile is empty',
        'log',
        () => {
          if (!G.pile) return;
          take('log');
          me.p.logKind = 'split' + ((Math.random() * 3) | 0);
          G.net.send({ t: 'take' });
        },
        6 + mean(PILE),
        { off: !G.pile },
      );
    if (near(STUMP, 1.9))
      add(
        'axe',
        'Take the axe',
        'axe',
        () => {
          take('axe');
          facing(STUMP);
        },
        6 + mean(STUMP),
      );
    if (h !== 'mug' && near(KETTLE, 1.35) && !seated)
      add(
        'mug',
        'Pour some cocoa',
        'mug',
        () => {
          take('mug');
          snd.play(snd.b.pour, KETTLE.x, 0.4, KETTLE.z, { v: 0.7 });
        },
        5 + mean(KETTLE),
      );
    if ((inLake(me.x, me.z) > -2.6 || onDock(me.x, me.z)) && !seated)
      add('skip', 'Skip a stone', 'stone', skipStone, 5);
  }
  if (!seated && h !== 'log' && h !== 'axe') {
    let b = -1,
      bd = 1.25;
    SEATS.forEach((s, i) => {
      const d = Math.hypot(s.x + Math.sin(s.yaw) * 0.25 - me.x, s.z + Math.cos(s.yaw) * 0.25 - me.z);
      if (d < bd && !taken(i)) {
        bd = d;
        b = i;
      }
    });
    if (b >= 0) add('sit', 'Sit down', 'sit', () => sitOn(b), 6.2 + mean(SEATS[b]));
  }
  if (seated) add('up', 'Get up', 'stand', standUp, 2);
  add('emo', 'Do something', 'wave', emotes, 0);
  return L.sort((a, b) => a.w - b.w).slice(-4);
}
const taken = i => {
  for (const r of G.R.values()) if (r.seat === i) return true;
  return false;
};
input.on.key = c => {
  if (G.phase !== 'camp') return;
  if (G.jam.key(c)) return;
  const a = ui.acts || [];
  if (c === 'KeyE' || c === 'Space' || c === 'Enter') a[a.length - 1]?.fn();
  else if (c === 'KeyR') a[a.length - 2]?.fn();
  else if (c === 'KeyT') a[a.length - 3]?.fn();
  else if (c === 'KeyF') torch();
  else if (c === 'KeyQ') {
    if (me.hold) putAway();
  } else if (c === 'KeyM') toggleMic();
  else if (c === 'KeyG') emotes();
  else if (/^Digit[1-8]$/.test(c)) emote(EMO[+c[5] - 1][0]);
};

function control(dt) {
  const i = input.read(dt),
    p = me.p;
  cam.yaw = wrapPi(cam.yaw - i.dx);
  cam.pitch = clamp(cam.pitch - i.dy, -1.15, 1.25);
  if (i.dx || i.dy) cam.goal = undefined;
  if (cam.goal !== undefined) {
    cam.yaw = dampAngle(cam.yaw, cam.goal, 3, dt);
    cam.pitch = damp(cam.pitch, cam.gp, 3, dt);
    if (Math.abs(wrapPi(cam.goal - cam.yaw)) < 0.01) cam.goal = undefined;
  }
  cam.want = clamp(cam.want + i.zoom * (1 + cam.want * 0.4), 0, 7);
  if (cam.want < 0.55 && i.zoom < 0) cam.want = 0;
  else if (i.zoom > 0 && cam.want < 0.9) cam.want = 0.9;
  if (me.out) {
    me.sp = 0;
    p.speed = 0;
    return;
  }
  let m = input.m;
  if (G.jam.cv) m = 0;
  if (m && me.seat >= 0 && !p.busy) standUp();
  if (p.busy || me.seat >= 0 || me.chopT >= 0) m = 0;
  const max = me.hold === 'log' ? 1.35 : me.hold === 'drum' ? 1.4 : input.run ? 3.15 : 1.5,
    want = m * max;
  me.sp = damp(me.sp, want, want > me.sp ? 7 : 11, dt);
  if (me.sp < 0.03 && !want) me.sp = 0;
  if (m) {
    const dir = cam.yaw + Math.atan2(-input.x, input.y);
    me.yaw = dampAngle(me.yaw, wrapPi(dir), 9, dt);
    if (me.p.gest && me.p.gFull) me.p.gest = null;
    me.roast = false;
  } else if (me.hold === 'torch' && me.seat < 0) me.yaw = dampAngle(me.yaw, cam.yaw, 6, dt);
  else if (me.roast && me.seat < 0) me.yaw = dampAngle(me.yaw, Math.atan2(-me.x, -me.z), 6, dt);
  if (me.sp > 0) {
    const nx = me.x + Math.sin(me.yaw) * me.sp * dt,
      nz = me.z + Math.cos(me.yaw) * me.sp * dt,
      [x, z] = collide(nx, nz, 0.27);
    const went = Math.hypot(x - me.x, z - me.z) / Math.max(dt, 0.001);
    if (went < me.sp * 0.5) me.sp = Math.max(went, me.sp * 0.8);
    me.x = x;
    me.z = z;
  }
  if (me.seat < 0) {
    if (!(p.base === 'standup' && !me.sp)) p.pos = [me.x, floorAt(me.x, me.z), me.z];
    p.yaw = me.yaw;
    p.speed = me.sp;
  } else me.yaw = p.yaw;
  // eyes: where you look, or at whoever is talking when you leave the controls alone
  if (i.dx || i.dy || input.m > 0.1) cam.mirror = 0;
  p.pitch = cam.mw ? 0 : cam.pitch;
  const e = p.eye;
  let at = cam.mw > 0.02 ? [e[0] + Math.sin(p.yaw) * 8, e[1] - 0.1, e[2] + Math.cos(p.yaw) * 8] : v3.mad(e, cam.f, 8);
  if (input.idle > 5 && me.hold !== 'torch' && !(cam.mw > 0.02)) {
    let b = 0.12;
    at = me.seat >= 0 && SEATS[me.seat].kind !== 'dock' ? [0, 0.55, 0] : at;
    for (const r of G.R.values()) {
      const t = r.p?.talk || 0;
      if (t > b && Math.hypot(r.x - me.x, r.z - me.z) < 9) {
        b = t;
        at = r.p.eye;
      }
    }
    if (G.bear && G.beast.at && [BEAR.stalk, BEAR.charge, BEAR.raid].includes(G.bear.st)) at = G.beast.at;
  }
  p.lookAt = at;
  const dx = at[0] - e[0],
    dz = at[2] - e[2];
  me.look = wrapPi(Math.atan2(dx, dz) - p.yaw);
  me.lp = Math.atan2(at[1] - e[1], Math.hypot(dx, dz));
  if (me.hold === 'stick') {
    p.mallow = me.mallow;
    if (me.roast && me.mallow && Math.hypot(me.x, me.z) < 3.6) {
      const o = me.toast;
      me.toast = Math.min(
        1.35,
        me.toast + dt * (0.018 + 0.042 * G.level * (0.7 + 0.5 * E.fire.glow)) * (me.toast > 1 ? 1.6 : 1),
      );
      if (o < 1.02 && me.toast >= 1.02) {
        snd.play(snd.b.puff, ...(p.tip || p.eye), { v: 0.9 });
        ui.say("It's on fire!");
      } else if (o < 0.45 && me.toast >= 0.45) ui.say('Golden brown.', 1800);
    }
    p.toast = me.toast;
  }
  p.roast = me.roast;
  p.mallow = me.mallow;
}
function camera(dt) {
  const p = me.p,
    h = p.bone(B.head),
    F = [h[0], h[1] + 0.06, h[2]];
  if (cam.snap) {
    cam.foc = F;
    cam.snap = false;
  }
  const k = me.seat >= 0 || p.busy ? 6 : 14;
  cam.foc = [damp(cam.foc[0], F[0], k, dt), damp(cam.foc[1], F[1], 7, dt), damp(cam.foc[2], F[2], k, dt)];
  const cp = Math.cos(cam.pitch),
    f = (cam.f = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp]),
    r = [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
  cam.deck = damp(cam.deck || 0, G.jam?.cv ? 1 : 0, 3, dt);
  let want = cam.want + (cam.want < 0.5 ? 0 : cam.deck * 0.7);
  const first = cam.want < 0.5;
  const side = first ? 0 : 0.3 * clamp(want / 2);
  if (!first) {
    for (let d = 0.5; d <= want; d += 0.25) {
      const x = cam.foc[0] - f[0] * d + r[0] * side,
        z = cam.foc[2] - f[2] * d + r[2] * side;
      if (blocked(x, z)) {
        want = Math.max(0.6, d - 0.3);
        break;
      }
    }
  }
  cam.dist = damp(cam.dist, want, want < cam.dist ? 14 : 4, dt);
  const d = first ? cam.dist : Math.max(0.6, cam.dist);
  p.noHead = d < 0.42;
  let eye;
  if (d < 0.42) {
    eye = v3.mad(p.eye, f, 0.02);
    if (!cam.fe) cam.fe = eye;
    cam.fe = v3.lerp(cam.fe, eye, 1 - Math.exp(-dt * 22));
    eye = cam.fe;
  } else {
    cam.fe = null;
    eye = [cam.foc[0] - f[0] * d + r[0] * side, cam.foc[1] - f[1] * d + 0.1, cam.foc[2] - f[2] * d + r[2] * side];
    const g = floorAt(eye[0], eye[2]) + 0.22;
    if (eye[1] < Math.max(g, -0.42)) eye[1] = Math.max(g, -0.42);
  }
  cam.shake = Math.max(0, cam.shake - dt * 0.9);
  if (cam.shake) {
    const s = cam.shake * 0.05;
    eye = [eye[0] + (Math.random() - 0.5) * s, eye[1] + (Math.random() - 0.5) * s, eye[2]];
  }
  const br = Math.sin(G.t * 0.7) * 0.003;
  cam.eye = eye;
  const port = innerHeight > innerWidth,
    dp = cam.deck * (port ? 0.3 : 0.2);
  eye[1] += cam.deck * 0.22 * (first ? 0 : 1);
  const lp = cam.pitch - dp;
  cam.at = [
    eye[0] + Math.sin(cam.yaw) * Math.cos(lp),
    eye[1] + Math.sin(lp) + br,
    eye[2] + Math.cos(cam.yaw) * Math.cos(lp),
  ];
  cam.fov = ((port ? 70 : 56) * Math.PI) / 180;
  mirror(dt, p, d);
}
/** when your camera first finds you, swing round for a few seconds so you can see your own character move */
function mirror(dt, p, d) {
  cam.mirror = Math.max(0, (cam.mirror || 0) - dt);
  cam.mw = damp(cam.mw || 0, cam.mirror > 0 && !me.out ? 1 : 0, 3.4, dt);
  if (cam.mw < 0.004) {
    cam.mw = 0;
    return;
  }
  const u = smooth(0, 1, cam.mw),
    a = cam.yaw + wrapPi(p.yaw + Math.PI - cam.yaw) * u,
    t = lerp(cam.pitch, -0.03, u),
    R = lerp(Math.max(0.7, d), 0.92, u),
    f = [Math.sin(a) * Math.cos(t), Math.sin(t), Math.cos(a) * Math.cos(t)],
    F = v3.add(cam.foc, [0, lerp(0.1, -0.03, u), 0]);
  cam.eye = v3.mad(F, f, -R);
  cam.at = F;
  p.noHead = false;
}
const TG = new Map();
for (const t of TREES) {
  const k = Math.floor(t.x / 4) * 999 + Math.floor(t.z / 4);
  if (!TG.has(k)) TG.set(k, []);
  TG.get(k).push(t);
}
function blocked(x, z) {
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (const t of TG.get((Math.floor(x / 4) + a) * 999 + Math.floor(z / 4) + b) || [])
        if (Math.hypot(t.x - x, t.z - z) < 0.38) return true;
  for (const t of TENTS) if (Math.hypot(t.x - x, t.z - z) < 1.35) return true;
  return false;
}

// ================================================================= every frame
let last = 0,
  slow = 0,
  quick = 0,
  capped = false,
  avg = 16,
  sendT = 0,
  lookT = 0;
const lamp = LANTERNS.map((l, i) => ({ p: [l.x, l.y + 0.15, l.z], c: [1, 0.6, 0.27], i: l.i * 1.5, r: 6.5, k: i * 7 }));
function frame(ts) {
  requestAnimationFrame(frame);
  const raw = ts - last;
  if (raw < 7) return;
  last = ts;
  const dt = Math.min(0.1, raw / 1000);
  if (!E || document.hidden) return;
  G.t += dt;
  pace(raw);
  const now = G.net?.now() ?? performance.now(),
    S = { people: [], items: [], lamps: [], occ: [], logs: undefined, level: 1, fade: 1 };
  G.level = G.net?.up || G.logs.length ? damp(G.level, fireLevel(G.logs, now), 0.9, dt) : 1;
  S.level = G.level;
  E.bed = damp(E.bed ?? 1, clamp(0.42 + G.level * 0.62), 0.3, dt);
  const wind = [0.5 + 0.35 * Math.sin(G.t * 0.13), 0.3 * Math.sin(G.t * 0.09 + 1)];
  S.wind = wind;
  let view;
  if (G.phase === 'door' || G.phase === 'joining') {
    const d = doll || me.p,
      port = innerHeight > innerWidth * 0.95;
    if (d) {
      d.lookAt = port ? [0.75, 1.35, 3] : [0.1, 1.4, 3];
      d.update(dt, true);
      S.people.push(d);
      S.items.push(...d.items);
      d.occ(S.occ);
    }
    const s = Math.sin(G.t * 0.16) * 0.07;
    view = port
      ? { eye: [0.62 + s, 1.22, 3.3], at: [0.78, 0.98, -0.5], fov: 0.92 }
      : { eye: [0.05 + s, 1.22, 2.95], at: [0.1, 1.02, -0.5], fov: 0.7 };
    ears(view.eye, v3.norm(v3.sub(view.at, view.eye)));
  } else {
    control(dt);
    chop(dt);
    const p = me.p;
    if (G.jam.mode === 'real' && INSTRUMENTS.includes(me.hold) && !p.face) G.jam.lips(p, me, G.voice.own);
    else lips(p, G.voice?.live ? G.voice.own : null, G.jam.mode === 'real');
    p.hidden = me.out && me.outT > 0.9;
    me.outT = me.out ? (me.outT || 0) + dt : 0;
    p.update(dt, true);
    if (INSTRUMENTS.includes(me.hold)) G.jam.moves(p, me);
    for (const r of G.R.values()) {
      r.update(dt, now);
      if (r.chopT >= 0 && r.p) {
        r.chopT += dt / 1.05;
        hit(r, r.p);
        if (r.chopT >= 1) r.chopT = -1;
        r.p.chop = r.chopT;
      }
    }
    camera(dt);
    for (const q of all()) {
      S.people.push(q);
      if (!q.hidden) {
        S.items.push(...q.items);
        q.occ(S.occ);
        if (q.hold === 'torch' && q.beam)
          S.lamps.push({ p: q.beam.p, dir: q.beam.d, c: [1, 0.93, 0.8], i: 170, r: 36, cos: Math.cos(0.33) });
      }
    }
    S.occ.sort(
      (a, b) => Math.hypot(a[0] - cam.eye[0], a[2] - cam.eye[2]) - Math.hypot(b[0] - cam.eye[0], b[2] - cam.eye[2]),
    );
    view = cam;
    ears(p.eye, cam.f);
    send(Math.min(0.5, raw / 1000));
  }
  G.voice?.tick(dt);
  for (const g of G.logs)
    if (g.drop > 0) {
      g.vy += 9.8 * dt;
      g.drop -= g.vy * dt;
      if (g.drop <= 0) {
        g.drop = 0;
        E.fx.burst(70, [0, 0.3, 0], 2.4);
        snd.play(snd.b.thud, 0, 0.2, 0, { v: 0.9 });
        G.puff = 1;
      }
    }
  if (G.logs.length || G.net?.up)
    S.logs = G.logs
      .map(g => {
        const b = burnt(g, now);
        return { k: b > 0.86 ? 'char0' : g.k, s: g.s, b, drop: g.drop || 0 };
      })
      .concat({ k: 'char0', s: 0, b: 1 })
      .filter((g, i, a) => a.findIndex(q => q.s === g.s) === i);
  for (const l of lamp)
    S.lamps.push({ ...l, i: l.i * (0.94 + 0.06 * Math.sin(G.t * 9 + l.k) * Math.sin(G.t * 5.3 + l.k)) });
  safe(() => fly(dt, S));
  if (G.bear) {
    prowl(dt);
    G.beast.update(dt, G.bear, now);
    S.people.push(G.beast);
    G.beast.occ(S.occ);
  } else G.beast.at = null;
  const held = new Set(S.people.map(q => q.hold));
  for (const s of E.st) if (s.n === 'guitar' || s.n === 'banjo' || s.n === 'drum') s.hide = held.has(s.n);
  const dg =
    G.bear && G.beast.at ? clamp(1.3 - Math.hypot(G.beast.at[0] - cam.eye[0], G.beast.at[2] - cam.eye[2]) / 40) : 0;
  snd.tick(dt, G.level + (G.puff || 0) * 0.6, wind, dg);
  G.puff = Math.max(0, (G.puff || 0) - dt * 0.8);
  safe(() => G.jam?.tick(dt, now));
  G.face.tick();
  E.render(dt, view, S);
  if (G.phase === 'camp') {
    tags(dt);
    if ((lookT -= dt) < 0) {
      lookT = 0.09;
      ui.actions(
        options().map((a, i, L) => ({
          ...a,
          key: i === L.length - 1 ? 'E' : i === L.length - 2 ? 'R' : i === L.length - 3 ? 'T' : '',
        })),
      );
      $('#b-mic').style.setProperty(
        '--lv',
        G.voice?.live && (G.voice.gate || G.voice.music) ? G.voice.level.toFixed(2) : 0,
      );
      $('#do').hidden = !!ui.kind;
      if (G.level < 0.45 && !G.low && G.net.up) {
        G.low = 1;
        ui.say("The fire's getting low. There's wood by the stump.");
      } else if (G.level > 0.7) G.low = 0;
    }
  }
}
/** one bad number from somebody else's page mustn't stop the picture on yours */
let hurt = 0;
function safe(f) {
  try {
    f();
  } catch (e) {
    if (G.t > hurt) console.error(e);
    hurt = G.t + 5;
  }
}
/** what the bear is staring at, and the noises it makes out there */
let huff = 4;
function prowl(dt) {
  const b = G.beast,
    P = b.at;
  if (!P) return;
  let t = null,
    d = 1e9;
  for (const q of all()) {
    if (q.hidden) continue;
    const e = q.eye,
      r = Math.hypot(e[0] - P[0], e[2] - P[2]);
    if (r < d) {
      d = r;
      t = e;
    }
  }
  b.look = t && d < 26 ? t : null;
  if ((huff -= dt) > 0) return;
  const st = G.bear.st,
    near = d < 12;
  huff = 3.5 + Math.random() * 7;
  if (st === BEAR.eat || st === BEAR.raid) {
    snd.play(Math.random() < 0.6 ? snd.b.crunch : snd.b.sniff, ...P, { v: 0.9, r: 0.7, ref: 3 });
    huff = 0.7 + Math.random();
  } else if (st === BEAR.prowl || st === BEAR.watch || st === BEAR.sniff)
    snd.play(near && Math.random() < 0.3 ? snd.b.growl : snd.b.sniff, ...P, {
      v: 0.8,
      r: 0.85 + Math.random() * 0.2,
      ref: 5,
      wet: 0.3,
    });
  else if (st === BEAR.stalk) snd.play(snd.b.growl, ...P, { v: 0.9, ref: 5, wet: 0.3 });
}
/** keep the picture smooth: drop resolution before dropping frames */
function pace(ms) {
  if (ms > 250) return;
  avg += (ms - avg) * 0.05;
  if (avg > 24) {
    slow += ms;
    quick = 0;
  } else if (avg < 17.6) {
    quick += ms;
    slow = 0;
  } else slow = quick = 0;
  if (slow > 1300 && E.scale > 0.5) {
    // A phone saving its battery draws 30 times a second however small the picture gets.
    // If shrinking it didn't help, that's what this is, so put the picture back.
    if (!capped && E.scale < 0.77 && avg > 31 && avg < 36) {
      E.scale = 1;
      capped = true;
    } else if (!capped || avg > 36) E.scale = Math.max(0.5, E.scale * 0.87);
    slow = 0;
  }
  if (quick > 9000 && E.scale < 1) {
    E.scale = Math.min(1, E.scale * 1.08);
    quick = 0;
  }
  G.avg = avg;
}
function ears(p, f) {
  snd.ears(p, f);
}
function send(dt) {
  if ((sendT += dt) < 0.062 || me.out) return;
  const p = me.p,
    s = {
      x: me.seat >= 0 ? p.pos[0] : me.x,
      z: me.seat >= 0 ? p.pos[2] : me.z,
      yaw: wrapPi(p.yaw),
      sp: me.sp,
      mode: me.seat >= 0 ? 1 : 0,
      roast: me.roast,
      mallow: me.mallow,
      live: G.voice?.music,
      cam: G.face.seen > 0,
      seat: me.seat,
      hold: Math.max(0, HOLD.indexOf(me.hold)),
      pitch: me.lp || 0,
      look: me.look || 0,
      toast: me.toast,
    };
  const k = `${s.x.toFixed(2)},${s.z.toFixed(2)},${s.yaw.toFixed(2)},${s.sp.toFixed(1)},${s.seat},${s.hold},${s.pitch.toFixed(1)},${s.look.toFixed(1)},${s.toast.toFixed(2)},${s.roast},${s.mallow},${s.live}`;
  me.sent += sendT;
  if (k === me.key && me.sent < 0.8) {
    sendT = 0;
    return;
  }
  me.key = k;
  me.sent = 0;
  sendT = 0;
  G.net.state(s);
}
function chop(dt) {
  if (me.chopT < 0) {
    me.p.chop = -1;
    return;
  }
  me.chopT += dt / 1.05;
  hit(me, me.p, true);
  if (me.chopT >= 1) me.chopT = -1;
  me.p.chop = me.chopT;
}
function hit(w, p, mine) {
  if (w.chopT < 0.3) w.did = 0;
  if (w.chopT > 0.36 && w.did === 0) {
    w.did = 1;
    snd.play(snd.b.whoosh, ...p.eye, { v: 0.6 });
  }
  if (w.chopT > 0.595 && w.did === 1) {
    w.did = 2;
    const y = ground(STUMP.x, STUMP.z) + 0.5;
    snd.play(snd.b.chop, STUMP.x, y, STUMP.z, { v: 1, r: 0.92 + Math.random() * 0.16, wet: 0.5 });
    w.cuts = (w.cuts || 0) + 1;
    if (w.cuts % 3 === 0) snd.play(snd.b.split, STUMP.x, y, STUMP.z, { v: 0.9, wet: 0.4 });
    for (let i = 0; i < 9; i++)
      G.chips.push({
        p: [STUMP.x, y + 0.1, STUMP.z],
        v: [(Math.random() - 0.5) * 2.6, 1.2 + Math.random() * 2.2, (Math.random() - 0.5) * 2.6],
        t: 0,
        r: Math.random() * 6,
        s: 0.05 + Math.random() * 0.09,
      });
    if (w.cuts % 3 === 0)
      for (const s of [-1, 1])
        G.chips.push({
          half: true,
          p: [STUMP.x, y + 0.15, STUMP.z],
          v: [s * 1.2 * Math.cos(w.yaw || 0), 1.6, -s * 1.2 * Math.sin(w.yaw || 0)],
          t: 0,
          r: 0,
          s: 0.8,
        });
    if (mine) {
      cam.shake = 0.35;
      G.net.send({ t: 'chop' });
    }
  }
}
function fly(dt, S) {
  const y = ground(STUMP.x, STUMP.z);
  if (all().some(q => q.hold === 'axe') && !G.chips.some(c => c.half))
    S.items.push({
      n: 'round0',
      m: m4.trq([STUMP.x, y + 0.57, STUMP.z], [0, 0, 0.7071, 0.7071], [0.8, 0.8, 0.8]),
      cast: true,
    });
  G.chips = G.chips.filter(c => {
    c.t += dt;
    if (c.t > 1.7) return false;
    c.v[1] -= 9.8 * dt;
    c.p = v3.mad(c.p, c.v, dt);
    const g = ground(c.p[0], c.p[2]) + (c.half ? 0.07 : 0.01);
    if (c.p[1] < g) {
      c.p[1] = g;
      c.v = [c.v[0] * 0.4, 0, c.v[2] * 0.4];
    } else c.r += dt * 9;
    S.items.push({
      n: c.half ? 'split1' : 'split0',
      m: m4.trq(c.p, [Math.sin(c.r / 2), 0, 0, Math.cos(c.r / 2)], [c.s, c.s, c.s]),
      cast: false,
    });
    return true;
  });
  G.flights = G.flights.filter(f => {
    f.t += dt;
    const h = f.hops[f.i];
    if (!h) return false;
    const u = (f.t - h.t0) / h.dur;
    if (u >= 1) {
      f.i++;
      if (inLake(h.x1, h.z1) > 0.1) {
        E.lake.ripple(h.x1, h.z1, f.i === f.hops.length ? 1.1 : 0.75);
        snd.play(f.i === f.hops.length ? snd.b.splash : snd.b.plip, h.x1, -0.6, h.z1, {
          v: f.i === f.hops.length ? 0.5 : 0.8,
          ref: 5,
          r: 0.9 + Math.random() * 0.25,
        });
        return true;
      }
      return false;
    }
    if (u < 0) return true;
    const y0 = f.i ? -0.6 : f.y0,
      yy = lerp(y0, -0.6, u) + 4 * h.h * u * (1 - u);
    S.items.push({
      n: 'stone0',
      m: m4.trq(
        [lerp(h.x0, h.x1, u), yy, lerp(h.z0, h.z1, u)],
        [0, Math.sin(f.t * 9), 0, Math.cos(f.t * 9)],
        [0.05, 0.02, 0.05],
      ),
    });
    return true;
  });
}
/** name tags: nearest first, whoever is talking before that, and never one on top of another */
function tags(dt) {
  const VP = E.VP,
    W = innerWidth,
    H = innerHeight,
    L = [],
    put = [];
  for (const r of G.R.values()) {
    const p = r.p;
    if (!p) continue;
    const h = p.bone(B.head),
      a = m4.proj(VP, [h[0], h[1] + 0.33, h[2]]),
      d = a[2],
      k = p.hidden || r.out || d < 0.3 || Math.abs(a[0]) > 1.15 || Math.abs(a[1]) > 1.2 ? 0 : clamp(1.25 - d / 26);
    L.push({ r, p, d, k, x: (a[0] * 0.5 + 0.5) * W, y: (0.5 - a[1] * 0.5) * H });
  }
  L.sort((a, b) => a.d - (a.p.talk > 0.06 ? 99 : 0) - b.d + (b.p.talk > 0.06 ? 99 : 0));
  for (const t of L) {
    const w = t.r.name.length * 4.3 + 9;
    if (t.k && put.some(o => Math.abs(o.x - t.x) < o.w + w && Math.abs(o.y - t.y) < 19)) t.k = 0;
    else if (t.k) put.push({ x: t.x, y: t.y, w });
    t.r.tk = damp(t.r.tk || 0, t.k, 9, dt);
    ui.tag(t.r.id, t.r.name, t.x, t.y, t.r.tk < 0.02 ? 0 : t.r.tk, t.p.talk, G.voice?.muted.has(t.r.id));
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    last = performance.now();
    snd.ctx?.resume();
    if (G.phase === 'camp') awake();
    setTimeout(wakeMic, 1500);
  }
});
addEventListener('pagehide', () => G.net?.close());
// swiping back brings the old page to life with its connection gone
addEventListener('pageshow', e => {
  if (e.persisted) location.reload();
});
/** some phones give back a silent microphone after a phone call, until somebody asks for it again */
function wakeMic() {
  const v = G.voice,
    n = performance.now();
  if (!v?.live || v.byHand || !v.st?.getAudioTracks()[0]?.muted || n - (G.micT ?? -1e9) < 30000) return;
  G.micT = n;
  v.start(!!v.music)
    .then(micLook)
    .catch(() => {});
}
/** sound may only start from a touch, and which half of the touch counts depends on the browser */
function wakeSound() {
  if (G.phase === 'camp' && !snd.ready)
    snd
      .start()
      .then(() => {
        if (G.micErr === NOSOUND) {
          G.micErr = '';
          if (store.get('voice') === '1' && !G.voice.live) toggleMic(); // it had to wait for the sound
        }
        return G.jam.S && G.jam.sound();
      })
      .catch(() => {});
  if (snd.ctx && snd.ctx.state !== 'running' && snd.ctx.state !== 'closed') snd.ctx.resume();
}
/**
 * After a call, an iPhone can say the sound is running while its clock stands still. Off and on again brings it back.
 * Wireless earphones take a second or more to start, so each try waits twice as long as the one before.
 */
let clock = 0,
  still = 0,
  wait = 3;
setInterval(() => {
  const c = snd.ctx;
  if (document.hidden || c?.state !== 'running') still = 0;
  else if (c.currentTime !== clock) {
    still = 0;
    wait = 3;
  } else if (++still >= wait) {
    still = 0;
    wait *= 2;
    c.suspend()
      .then(() => c.resume())
      .catch(() => {});
  }
  clock = c?.currentTime;
}, 700);
/**
 * Android's Back is a swipe in from either edge, right where the thumbs are. So in camp the first one only shuts what's
 * open, or asks. Browsers skip a step that a page adds before you've touched it, so this is done again after each touch.
 */
function guard() {
  if (touch && !/iPhone|iPad|Mac/.test(navigator.userAgent) && G.phase === 'camp' && history.state !== 'camp')
    history.pushState('camp', '');
}
addEventListener('pointerdown', wakeSound);
addEventListener('pointerup', () => {
  wakeSound();
  wakeMic();
  guard();
});
addEventListener('popstate', () => {
  if (G.phase !== 'camp' || history.state === 'camp') return;
  if (ui.kind) ui.close();
  else ui.say('Go back once more to leave the camp.');
});
// Tap, then hold, is how thumbs walk and play. To an iPhone it means "show me a magnifying glass"
document.addEventListener(
  'touchstart',
  e => {
    if (G.phase === 'camp' && e.target.matches?.('#view, #jam') && e.cancelable) e.preventDefault();
  },
  { passive: false },
);
// a button you clicked with the mouse mustn't take the next press of Enter or Space as well
addEventListener('click', e => e.detail && e.target.closest?.('#hud button')?.blur());
addEventListener('nopicture', () => {
  const t = 'The picture stopped. Close your browser and open the camp again.';
  if (G.phase === 'camp') ui.say(t, Infinity);
  else trouble(t);
});
load().catch(fail);
