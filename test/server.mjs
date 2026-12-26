// The camp's rules, checked over real connections with no browser. usage: node test/server.mjs
import { performance } from 'node:perf_hooks';
process.env.PORT = String(9900 + (process.pid % 90));
const { server, camps, visits, sweep, DAY, END, FILES, PUTS } = await import('../server/index.js'),
  { Camp } = await import('../server/camp.js'),
  { Ghost } = await import('./ghost.mjs'),
  { SLEN } = await import('../public/js/wire.js'),
  { PILE } = await import('../public/js/world.js'),
  { PILE_START } = await import('../public/js/rules.js');
const url = `http://localhost:${process.env.PORT}`,
  sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const ok = (name, v, note = '') => {
  if (!v) bad++;
  console.log(v ? 'ok  ' : 'FAIL', name, note);
};
const camp = () => camps.get('t'),
  come = (n, o) => new Ghost(url, n, { camp: 't', ...o }).ready;

// ---- firewood
const a = await come('Robin', { x: 20, z: 20 }),
  b = await come('Sam', { x: PILE.x + 1, z: PILE.z });
await sleep(150);
a.send({ t: 'take' });
await sleep(60);
ok('no taking logs from across the camp', camp().pile === PILE_START);
for (let i = 0; i < 5; i++) b.send({ t: 'back' });
b.send({ t: 'feed' });
await sleep(60);
ok('no logs out of thin air', camp().pile === PILE_START && camp().logs.length === 3);
b.send({ t: 'take' });
b.send({ t: 'take' });
await sleep(60);
ok('one log at a time', camp().pile === PILE_START - 1);
Object.assign(b.o, { x: 0, z: 2 });
await sleep(150);
b.send({ t: 'feed' });
b.send({ t: 'feed' });
await sleep(60);
ok('one log feeds the fire once', camp().logs.length === 4 && camp().pile === PILE_START - 1);
Object.assign(b.o, { x: PILE.x + 1, z: PILE.z });
await sleep(150);
b.send({ t: 'take' });
await sleep(60);
b.close();
await sleep(120);
ok('leaving puts the log back', camp().pile === PILE_START - 1 && camp().P.size === 1);

// ---- songs
const c = await come('Ash', {});
a.send({ t: 'song', s: 'clementine', len: 60000 });
await sleep(60);
c.send({ t: 'stop' });
c.send({ t: 'song', s: 'saints', len: 60000, force: true });
await sleep(60);
ok('nobody else can stop or replace your song', camp().song?.s === 'clementine');
a.send({ t: 'stop' });
await sleep(60);
ok('but you can', camp().song === null);
const bard = await come('Bard', { camp: 'bards' }),
  bards = camps.get('bards');
bard.send({ t: 'song', s: 'clementine' });
await sleep(60);
const sung = bards.song?.s;
bards.caught(bards.P.get(bard.id));
bard.send({ t: 'stop' });
bard.send({ t: 'song', s: 'saints' });
await sleep(60);
ok('also from under the bear', sung === 'clementine' && bards.song === null);
bard.close();

// ---- the same person on a new connection
const key = 'k'.repeat(36),
  first = await come('Kit', { k: key, camp: 't' });
first.sit(2);
await sleep(120);
let left = 0;
a.on = m => (left += m.t === 'out' || m.t === 'in');
const again = await come('Kit', { k: key, camp: 't' });
await sleep(120);
ok('a new connection takes over the old one', again.id === first.id && camp().seats[2] === first.id && left === 0);
ok('and the old one is closed', first.ws.readyState === 3);
again.close();
await sleep(120);
ok('then leaving really leaves', camp().P.size === 2 && camp().seats[2] === 0);

// ---- strangers with a script
const { WebSocket } = await import('ws'),
  { T } = await import('../public/js/wire.js');
const knock = (first, ip = '9.9.9.1') =>
  new Promise(r => {
    const w = new WebSocket(url.replace('http', 'ws') + '/ws', { headers: { 'x-forwarded-for': ip } });
    w.on('open', () => (first ? w.send(first) : r('in')));
    w.on('message', () => r('in'));
    w.on('close', () => r('shut'));
    w.on('error', () => r('refused'));
    setTimeout(() => r('ignored'), 900);
    setTimeout(() => w.terminate(), 1500);
  });
const n0 = camps.size;
ok(
  'a hello that makes no sense ends the call and leaves nothing behind',
  (
    await Promise.all(['{"t":"hi","camp":"x1","n":{"toString":1}}', 'nonsense', '{"t":"sit","i":1}'].map(s => knock(s)))
  ).every(r => r === 'shut') && camps.size === n0,
);
const nobody = await come('\u3164\u00ad', {});
ok(
  'nobody gets in without a name',
  [...camp().P.values()].some(p => p.id === nobody.id && p.name === 'Camper'),
);
nobody.close();
await sleep(1500); // everybody's allowance fills up again
const heard = (g, t) => g.got.json.filter(k => k === t).length;
let k0 = heard(a, 'nosong');
a.send({ t: 'song', s: 'nosuch', len: 6e5 });
await sleep(60);
ok('a song that does not exist is refused, and you are told', camp().song === null && heard(a, 'nosong') === k0 + 1);
k0 = heard(c, 'skip');
a.send({ t: 'skip', x: 0, z: -1e300, a: 0, p: 1 });
a.send({ t: 'skip', x: 20.4, z: 20, a: 0, p: 1 });
await sleep(60);
ok('stones only fly from where you stand', heard(c, 'skip') === k0 + 1);
const stamp = t => {
  const b = Buffer.alloc(12);
  b[0] = T.NOTE;
  b[1] = 5;
  b.writeDoubleLE(t, 4);
  return b;
};
k0 = c.got.note;
for (const t of [NaN, Infinity, 1234]) a.ws.send(stamp(t));
await sleep(60);
ok('a time that is not a number goes no further', c.got.note === k0 + 1);
k0 = c.got.note;
for (let i = 0; i < 500; i++) a.ws.send(Buffer.from([T.NOTE, 1, 0, 0, 0]));
await sleep(200);
ok('nobody plays five hundred notes at once', c.got.note - k0 < 80, `${c.got.note - k0} got through`);
const talk = Buffer.alloc(90, 1);
talk[0] = T.AUDIO;
for (let i = 0; i < 300; i++) a.ws.send(talk);
a.send({ t: 'sit', i: 4 });
await sleep(150);
ok('sitting down still works behind a burst of voice', camp().seats[4] === a.id);

// ---- somebody whose connection can't keep up
await sleep(2500);
c.send({ t: 'ping', c: 1, b: 3000 });
await sleep(60);
let v0 = c.got.audio;
for (let i = 0; i < 10; i++) a.ws.send(talk);
await sleep(80);
const quiet = c.got.audio - v0;
c.send({ t: 'ping', c: 1, b: 120 });
await sleep(60);
v0 = c.got.audio;
for (let i = 0; i < 10; i++) a.ws.send(talk);
await sleep(80);
ok('voices wait while your phone is far behind', quiet === 0 && c.got.audio - v0 === 10);
const deaf = await come('Deaf', {});
deaf.ws.pause();
for (let i = 0; i < 1200 && camp().P.has(deaf.id); i++) {
  camp().cast({ t: 'x', s: 'y'.repeat(9000) });
  if (i % 50 === 0) await sleep(5);
}
await sleep(80);
ok('somebody who stops listening is let go', !camp().P.has(deaf.id) && camp().P.has(c.id));
deaf.ws.terminate();
// a line that takes everything and passes nothing on. Short messages weigh little and still fill up the memory
const stuck = {
    readyState: 1,
    bufferedAmount: 0,
    n: 0,
    send() {
      this.n++;
    },
    terminate() {
      this.readyState = 3;
    },
  },
  S = camps.get('t').join(stuck, { n: 'Stuck', a: 1, k: '', opus: true });
for (let i = 0; i < 5000; i++) camp().send(S, '{}');
ok(
  'thousands of short messages nobody reads are let go too',
  stuck.readyState === 3 && stuck.n < 1600,
  `${stuck.n} waited`,
);
camp().leave(S);

// ---- one address can't have it all
const asks = await Promise.all(
  Array.from({ length: 420 }, () => fetch(url + '/who?camp=t', { headers: { 'x-forwarded-for': '9.9.9.2' } })),
);
ok(
  'guessing camp names is slow work',
  asks.filter(r => r.status === 429).length === 20 &&
    (await fetch(url + '/who?camp=t', { headers: { 'x-forwarded-for': '9.9.9.3' } })).ok,
);
const doors = [];
for (let i = 0; i < 12; i++)
  doors.push(...(await Promise.all(Array.from({ length: 10 }, () => knock('x', '9.9.9.4')))));
ok('nor can one address keep walking in and out', doors.filter(r => r === 'refused').length === 30);
const loud = await Promise.all(Array.from({ length: 6 }, (_, i) => come('L' + i, { camp: 'loud', ip: '9.9.9.5' }))),
  ear = await come('Ear', { camp: 'loud' }),
  big = Buffer.alloc(2000, 1);
big[0] = T.AUDIO;
let got = 0;
ear.onaudio = v => (got += v.byteLength);
for (let i = 0; i < 40; i++) for (const g of loud) g.ws.send(big);
await sleep(400);
ok('or flood a camp with sound', got > 2e5 && got < 3.7e5, `${got >> 10} of 469 KB got through`);
for (const g of [...loud, ear]) g.close();
// the shortest pieces of sound there are: they weigh nothing, but every one has to be passed on to everybody
const many = await Promise.all(Array.from({ length: 24 }, (_, i) => come('M' + i, { camp: 'many', ip: '9.9.9.8' }))),
  chat = await Promise.all([come('Uma', { camp: 'chat' }), come('Vic', { camp: 'chat' })]),
  tiny = Buffer.alloc(6, 1);
tiny[0] = T.AUDIO;
await sleep(200);
const puts0 = Camp.puts,
  said = chat[1].got.audio,
  t0 = performance.now();
for (let i = 0; i < 40; i++) {
  for (const g of many) for (let k = 0; k < 8; k++) g.ws.send(tiny);
  if (i % 2) chat[0].ws.send(talk);
  await sleep(20);
}
await sleep(100);
const passed = Camp.puts - puts0,
  most = PUTS * (1 + (performance.now() - t0) / 1000) + 5000;
ok(
  'a flood of tiny messages is passed on only so fast, and friends in another camp talk on',
  passed > PUTS / 2 && passed < most && chat[1].got.audio - said === 20,
  `${passed} of ${40 * 8 * 24 * 23}`,
);
for (const g of [...many, ...chat]) g.close();
const pinger = await come('Pinger', { camp: 'pings', ip: '9.9.9.6' });
let pongs = 0;
pinger.ws.on('pong', () => pongs++);
for (let i = 0; i < 4000; i++) pinger.ws.ping(Buffer.alloc(125));
await sleep(300);
ok('a flood of pings gets few answers', pongs > 0 && pongs < 600, `${pongs} of 4000`);
pinger.close();
const spent = await come('Spent', { camp: 'spent', ip: '9.9.9.7', x: 1, z: 5 }),
  friend = await come('Friend', { camp: 'spent' });
visits.get('9.9.9.7').sent = DAY + 1;
await sleep(500);
const f0 = { ...friend.got };
for (let i = 0; i < 20; i++) spent.ws.send(talk);
spent.sit(3);
await sleep(300);
ok(
  "an address that used up its day isn't heard any more, but still walks and sits, and is told why",
  friend.got.audio === f0.audio &&
    friend.got.state > f0.state &&
    camps.get('spent').seats[3] === spent.id &&
    spent.got.json.includes('tired'),
);
const s0 = visits.get('9.9.9.7').sent;
for (let i = 0; i < 40; i++) {
  for (let k = 0; k < 40; k++) spent.ws.send(Buffer.concat([Buffer.from([T.NOTE, 1]), Buffer.alloc(150)]));
  await sleep(25);
}
const more = visits.get('9.9.9.7').sent - s0;
ok('and only a trickle more goes out for it', more < 25000, `${more} bytes in a second`);
const pong0 = heard(spent, 'pong'),
  pile0 = camps.get('spent').pile;
Object.assign(spent.o, { x: PILE.x + 1, z: PILE.z });
spent.stand?.();
await sleep(150);
visits.get('9.9.9.7').left = -1e5;
spent.send({ t: 'ping', c: 1 });
spent.send({ t: 'take' });
await sleep(80);
ok(
  'with nothing left of that either, what you do still counts and your pings are answered',
  heard(spent, 'pong') > pong0 && camps.get('spent').pile === pile0 - 1,
);
visits.get('9.9.9.7').left = 0;
const visitor = (u = '/') => fetch(url + u, { headers: { 'x-forwarded-for': '9.9.9.7' } });
ok('friends on the same Wi-Fi can still come in', (await visitor()).status === 200);
visits.get('9.9.9.7').files = FILES + 1;
const shut = await visitor();
ok('until fifty of them have, and the next one is told why', shut.status === 429 && /tomorrow/.test(await shut.text()));
visits.get('9.9.9.7').sent = END + 1;
spent.ws.send('{"t":"ping","c":1}');
await sleep(80);
const late = new Ghost(url, 'Late', { camp: 'spent', ip: '9.9.9.7' });
late.ready.catch(() => {});
await sleep(200);
ok(
  'there is an end to it, with a word of why',
  spent.ws.readyState > 1 &&
    spent.got.json.filter(t => t === 'tired').length === 2 &&
    late.ws.readyState > 1 &&
    !late.id,
);
const quietOne = new WebSocket(url.replace('http', 'ws') + '/ws', { headers: { 'x-forwarded-for': '9.9.9.7' } });
let ponged = 0;
quietOne.on('pong', () => ponged++);
quietOne.on('error', () => {});
await new Promise(r => quietOne.on('open', r));
quietOne.ping('hello?');
await sleep(150);
ok('also for somebody who only knocks', !ponged && quietOne.readyState > 1);
let answers = 0;
for (let i = 0; i < 260; i++)
  await visitor('/health').then(
    () => answers++,
    () => {},
  );
ok('even small answers run out', answers > 100 && answers < 200, `${answers} of 260`);
await sleep(60);
sweep();
ok('and nobody gets a fresh share by taking it slowly', (await visitor()).status === 429);
ok('but the others carry on', friend.ws.readyState === 1);
friend.close();
const lone = await come('Lone', { camp: 'lone', ip: '9.9.9.10' }),
  steps0 = visits.get('9.9.9.10').sent;
await sleep(1000);
const steps = visits.get('9.9.9.10').sent - steps0;
ok('walking alone counts as well: your own steps come back to you', steps > 12 * SLEN, `${steps} bytes in a second`);
lone.close();

// ---- files
const get = (u, h = {}) => fetch(url + u, { headers: h });
const notice = await get('/vendor/mediapipe-1.5.0/NOTICE');
ok(
  'licences open as text',
  /text\/plain/.test(notice.headers.get('content-type')) && (await notice.text()).length > 1e6,
);
ok(
  'nothing outside the public folder',
  (await get('/../package.json')).status === 404 && (await get('/%2e%2e/server/index.js')).status === 404,
);
ok('privacy and credits page', (await (await get('/about.html')).text()).includes('CC BY 3.0'));

// ---- a full camp of 24 with everyone moving
const crowd = await Promise.all(
  Array.from({ length: 24 }, (_, i) => come('P' + i, { camp: 'big', x: (i % 6) - 3, z: 4 + ((i / 6) | 0) })),
);
const over = await come('Late', { camp: 'big' });
ok('the 25th person gets the camp next door', over.hello.camp === 'big-2');
const t = performance.now(),
  cpu = process.cpuUsage();
await sleep(1500);
const used = process.cpuUsage(cpu);
ok(
  '24 people',
  crowd.every(g => g.people.size >= 23),
  `${(((used.user + used.system) / 1000 / (performance.now() - t)) * 100).toFixed(0)}% of a core, server and players together`,
);
const asleep = camps.get('big').P.get(crowd[7].id);
clearInterval(crowd[7].timer);
await sleep(100);
asleep.seen -= 61 * 60000;
const next = await come('Next', { camp: 'big' });
ok(
  'a full camp gives a place back when somebody has been gone for an hour',
  next.hello.camp === 'big' && !camps.get('big').P.has(asleep.id),
);
next.close();
for (const g of [...crowd, over, a, c]) g.close();
console.log(bad ? `${bad} failed` : 'all good');
server.close();
process.exit(bad ? 1 : 0);
