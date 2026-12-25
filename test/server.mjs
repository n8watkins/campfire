// The camp's rules, checked over real connections with no browser. usage: node test/server.mjs
import { performance } from 'node:perf_hooks';
process.env.PORT = String(9900 + (process.pid % 90));
const { server, camps } = await import('../server/index.js'),
  { Ghost } = await import('./ghost.mjs'),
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
for (const g of [...crowd, over, a, c]) g.close();
console.log(bad ? `${bad} failed` : 'all good');
server.close();
process.exit(bad ? 1 : 0);
