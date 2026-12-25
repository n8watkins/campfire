// Hours of camp in a couple of seconds: how long the fire lasts, and when the bear comes by itself. usage: node test/nights.mjs
let T = 1e6;
performance.now = () => T;
const later = [];
globalThis.setTimeout = (f, ms = 0) => later.push([T + ms, f]);
const { Camp } = await import('../server/camp.js'),
  wire = await import('../public/js/wire.js'),
  { BEAR, fireRing } = await import('../public/js/rules.js'),
  { SEATS, PILE, STUMP, DOCK, collide, inLake, onDock } = await import('../public/js/world.js');
let bad = 0;
const ok = (n, v, note = '') => {
    if (!v) bad++;
    console.log(v ? 'ok  ' : 'BAD ', n, note);
  },
  sock = hear => ({ readyState: 1, bufferedAmount: 0, terminate() {}, close() {}, send: hear || (() => {}) }),
  at = (c, p, x, z, hold = 0) => {
    const b = Buffer.alloc(1 + wire.SLEN);
    b[0] = wire.T.STATE;
    wire.putState(new DataView(b.buffer, b.byteOffset, b.length), 1, {
      t: T,
      x,
      z,
      yaw: 0,
      sp: 0,
      mode: 0,
      seat: -1,
      hold,
    });
    c.binary(p, b);
  };
/** a camp of n people who do this much for some hours */
function night({ n = 1, hours = 3, talk = 0, music = 0, feed = 0, away = 0 }) {
  T += 1e7;
  later.length = 0;
  const c = new Camp('x'),
    P = [],
    r = { visits: [], stays: [], caught: 0, raids: 0, low: 9 },
    t0 = T,
    spot = i => (i < away ? [20.5, 21] : [SEATS[i].x, SEATS[i].z]),
    voice = Buffer.alloc(90),
    note = Buffer.from([wire.T.NOTE, 1, 0, 0, 1]);
  voice[0] = wire.T.AUDIO;
  voice[4] = 95;
  for (let i = 0; i < n; i++)
    P.push(
      c.join(
        sock(m => {
          if (i || typeof m !== 'string') return;
          const j = JSON.parse(m);
          if (j.t === 'caught') r.caught++;
          if (j.k === 'raid') r.raids++;
        }),
        { n: 'P' + i, a: i, opus: true },
      ),
    );
  let was = 0,
    came = 0;
  for (let k = 1; T < t0 + hours * 3.6e6; k++) {
    T += 50;
    for (let i = later.length - 1; i >= 0; i--) if (later[i][0] <= T) later.splice(i, 1)[0][1]();
    if (k % 16 === 0) P.forEach((p, i) => at(c, p, ...spot(i)));
    if ((T % 9000) / 9000 < talk)
      for (let q = 0; q < (k % 2 ? 2 : 3); q++) c.binary(P[Math.floor(T / 9000) % n], voice);
    if (music && k % 10 === 0) c.binary(P[Math.floor(Math.random() * n)], note);
    if (feed && k % (feed * 20) === 0) {
      const p = P[n - 1];
      at(c, p, PILE.x, PILE.z);
      c.event(p, { t: 'take' });
      at(c, p, 0, 2.2, 6);
      c.event(p, { t: 'feed' });
      if (c.pile < 6) {
        at(c, p, STUMP.x + 0.8, STUMP.z, 7);
        for (let q = 0; q < 6; q++) c.event(p, { t: 'chop' });
      }
      at(c, p, ...spot(n - 1));
    }
    c.tick(0.05);
    r.low = Math.min(r.low, c.level);
    const s = c.bear.st;
    if (!was && s) r.visits.push(((came = T) - t0) / 60000);
    if (was && !s) r.stays.push((T - came) / 1000);
    was = s;
  }
  r.gap = (r.visits.at(-1) - r.visits[0]) / (r.visits.length - 1);
  return r;
}
const say = r =>
  `first after ${r.visits[0].toFixed(1)} min, then every ${r.gap.toFixed(1)}, for ${Math.round(Math.max(...r.stays))} s at most, caught ${r.caught}, cooler ${r.raids}`;

{
  const c = new Camp('x'),
    L = [];
  c.join(sock(), { n: 'P', a: 1 });
  for (let m = 0; m <= 12; m++) {
    L.push(c.level);
    for (let i = 0; i < 1200; i++) {
      T += 50;
      c.tick(0.05);
    }
  }
  ok(
    'a fire left alone lasts about ten minutes',
    L[4] > 0.9 && L[8] > 0.4 && L[12] < 0.2,
    L.map(v => v.toFixed(1)).join(' '),
  );
}
const quiet = night({ n: 1 });
ok(
  'nobody having fun: the bear comes, and gets you once the fire is out',
  quiet.visits[0] > 1.5 && quiet.visits[0] < 6 && quiet.gap < 6 && quiet.caught > 5,
  say(quiet),
);
const lively = night({ n: 4, talk: 0.5, feed: 300 });
ok(
  'four people talking round a good fire: rare visits, nobody caught',
  lively.visits[0] > 5 && lively.gap > 5 && !lively.caught && lively.low > 0.4,
  say(lively),
);
const band = night({ n: 4, music: 1, feed: 300 });
ok('the same with music', band.visits[0] > 5 && band.gap > 5 && !band.caught, say(band));
const lone = night({ n: 3, talk: 0.5, feed: 300, away: 1 });
ok('wander off alone and it finds you sooner or later', lone.caught > 2, say(lone));
ok(
  'no visit goes on for ever',
  [quiet, lively, band, lone].every(r => Math.max(...r.stays) < 200),
);

// ---- finding the way
const c = new Camp('x'),
  p = c.join(sock(), { n: 'P', a: 1 }),
  b = c.bear,
  chase = (st, end, max) => {
    let t = 0,
      step = 0;
    b.set(st);
    while (b.st === st && (t += 0.05) < max) {
      T += 50;
      c.mood = b.fear = 0;
      const x = b.x,
        z = b.z;
      b.tick(0.05);
      if (t > 0.3) step = Math.max(step, Math.hypot(b.x - x, b.z - z));
    }
    return [b.st === end, step];
  },
  start = () => {
    b.st = 0;
    b.come();
    [b.x, b.z] = collide(...b.spot, 0.55);
  };
let got = 0,
  jump = 0;
at(c, p, 0, 2.4);
for (let i = 0; i < 100; i++) {
  start();
  c.treats = true;
  const [yes, step] = chase(BEAR.raid, BEAR.eat, 40);
  got += yes;
  jump = Math.max(jump, step);
}
ok('it always gets to the marshmallows', got === 100, `${got} of 100`);
let tried = 0;
got = 0;
while (tried < 150) {
  const [x, z] = collide(Math.random() * 44 - 22, Math.random() * 40 - 12);
  if (inLake(x, z) > -1 || onDock(x, z, 1) || Math.hypot(x, z) < fireRing(c.level) + 2) continue;
  tried++;
  p.out = false;
  at(c, p, x, z);
  start();
  b.victim = p.id;
  const [yes, step] = chase(BEAR.charge, BEAR.eat, 11);
  got += yes;
  jump = Math.max(jump, step);
}
ok('and to somebody who just stands there', got > tried * 0.95, `${got} of ${tried}`);
p.out = false;
at(c, p, DOCK.x, DOCK.z1 + 0.1);
let wet = 0;
for (let i = 0; i < 12; i++) {
  start();
  b.victim = p.id;
  b.set(BEAR.charge);
  for (let t = 0; t < 11 && b.st === BEAR.charge; t += 0.05) {
    T += 50;
    c.mood = b.fear = 0;
    b.tick(0.05);
    wet += b.z < DOCK.z0 - 0.3;
  }
}
ok('it stops where the planks begin, so the end of the dock is safe', !p.out && !wet);
ok('walking, not jumping', jump < 0.35, `${jump.toFixed(2)} m in a twentieth of a second at most`);
console.log(bad ? `${bad} went wrong` : 'all good');
process.exit(bad ? 1 : 0);
