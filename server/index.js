// Campfire server: hands out the game and keeps every camp in step.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { Camp, MAX_PEOPLE } from './camp.js';
import { files, file, pack, PACK, TYPE, BUILD } from './files.js';
import { cleanName, cleanCamp } from '../public/js/rules.js';
import { T } from '../public/js/wire.js';

const PORT = +process.env.PORT || 8080,
  TICK = 50;

/**
 * What each visitor's address has used lately. A stranger with a script gets the same share as a house full of campers.
 * The header that names the visitor depends on the host. Render has Cloudflare in front, and only Cloudflare can write
 * this one; the first entry of x-forwarded-for is whatever the visitor made up. Elsewhere, set IP_HEADER.
 */
const WHO = process.env.IP_HEADER || (process.env.RENDER ? 'cf-connecting-ip' : 'x-forwarded-for'),
  SHARE = 300000,
  // Hosts count every byte that goes out. A day's share of talk and music for one address: twelve hours of chatting for a
  // house of eight, or an hour and a half of live guitar to a full camp. A day's share of files: fifty first visits.
  DAY = 1.5e9,
  FILES = 5e8,
  // After that nobody hears you, but you still walk, sit and play: bytes a second for each camper at that address
  STRAW = 4000,
  // and at this the day is over
  END = DAY * 1.25,
  // Messages a second that go out for one address. Passing one on is work however short it is, and all camps share one
  // processor. Even 24 people in one house, six of them talking and every camera on, need only 13000.
  PUTS = 16000,
  visits = new Map(),
  today = () => Math.floor(Date.now() / 864e5),
  visit = q => {
    const a = String(q.headers[WHO] || q.headers['x-forwarded-for'] || q.socket.remoteAddress)
        .split(',')[0]
        .trim()
        .slice(0, 45),
      // one home has a whole network of the long kind of address
      ip = a.includes(':') && !a.startsWith('::ffff:') ? a.split(':').slice(0, 4).join(':') : a;
    let v = visits.get(ip);
    if (!v)
      visits.set(
        ip,
        (v = {
          open: 0,
          came: 0,
          asked: 0,
          calls: 0,
          bytes: SHARE,
          puts: PUTS,
          sent: 0,
          files: 0,
          left: 0,
          day: today(),
        }),
      );
    return v;
  };

/** link previews need the picture's full address, so the front page is told where it lives */
const fronts = new Map(),
  front = q => {
    const host = q.headers.host || '';
    if (!/^[\w.-]+(:\d+)?$/.test(host)) return files.get('/index.html');
    const at = `${
      String(q.headers['x-forwarded-proto'] || 'http')
        .split(',')[0]
        .trim() === 'https'
        ? 'https'
        : 'http'
    }://${host}`;
    let f = fronts.get(at);
    if (f) return f;
    const buf = Buffer.from(
      String(files.get('/index.html').buf).replace('content="assets/card.jpg"', `content="${at}/assets/card.jpg"`),
    );
    f = file(buf, '.html');
    if (fronts.size > 20) fronts.clear();
    fronts.set(at, f);
    return f;
  };
/** what a page from here may load and talk to: this server and nobody else, whoever wrote the code that asks */
const law = host =>
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'${/^[\w.-]+(:\d+)?$/.test(host || '') ? ` wss://${host} ws://${host}` : ''}; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'`;
const ENOUGH = `<!doctype html>
<html lang="en">
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Camp Nightlong</title>
<style>
  body { margin: 12vh auto; padding: 0 28px; max-width: 32em; background: #0a111d; color: #eceadf; font: 20px/1.45 system-ui, sans-serif }
</style>
<h1>Camp Nightlong</h1>
<p>A lot of people came in over your internet connection today, so the camp can't let anyone else in from there until tomorrow. A phone's own internet still works.</p>
</html>`;
const server = http.createServer(async (q, a) => {
  const v = visit(q);
  // a first visit is about sixty of these. Far more than a house full of campers needs gets no answer at all
  if (++v.calls > (v.files > FILES ? 200 : 3000)) return q.socket.destroy();
  v.files += 700; // even "nothing has changed" has a head and a tail
  let u;
  try {
    u = decodeURIComponent(q.url.split('?')[0]);
  } catch {
    a.writeHead(400);
    return a.end();
  }
  if (u === '/health') {
    a.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return a.end(JSON.stringify({ ok: true, people: [...camps.values()].reduce((n, c) => n + c.P.size, 0) }));
  }
  if (u === '/who') {
    // enough for a party at the front door, not for guessing the names of private camps
    if (++v.asked > 400) {
      a.writeHead(429, { 'retry-after': '60' });
      return a.end();
    }
    const c = camps.get(cleanCamp(new URL(q.url, 'http://x').searchParams.get('camp')));
    a.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return a.end(JSON.stringify({ n: c ? c.P.size : 0 }));
  }
  const f = u === '/' || u === '/index.html' ? front(q) : files.get(u);
  if (!f || (q.method !== 'GET' && q.method !== 'HEAD')) {
    a.writeHead(404, { 'content-type': 'text/plain' });
    return a.end('Nothing here but trees.');
  }
  const tag = `"${f.id}"`;
  const h = {
    'content-type': TYPE[f.ext] || 'application/octet-stream',
    etag: tag,
    'content-security-policy': law(q.headers.host),
    // "no-cache" means ask first: unchanged files cost nothing, and new code never meets an old model
    'cache-control': u.startsWith('/vendor/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    'permissions-policy': 'microphone=(self), camera=(self)',
    vary: 'accept-encoding',
  };
  if (q.headers['if-none-match']?.replace(/^W\//, '') === tag) {
    a.writeHead(304, h);
    return a.end();
  }
  if (v.files > FILES) {
    a.writeHead(429, { 'content-type': 'text/html; charset=utf-8', 'retry-after': '3600' });
    return a.end(ENOUGH);
  }
  let body = f.buf;
  if (PACK.has(f.ext) && /\bbr\b/.test(q.headers['accept-encoding'] || '')) {
    body = await pack(f);
    if (body !== f.buf) h['content-encoding'] = 'br';
  }
  h['content-length'] = body.length;
  if (q.method === 'GET') v.files += body.length;
  a.writeHead(200, h);
  a.end(q.method === 'HEAD' ? undefined : body);
});

// ---- camps
const camps = new Map();
Camp.build = BUILD;
const room = (name, key) => {
  if (camps.get(name)?.knows(key)) return camps.get(name);
  for (let i = 1; ; i++) {
    const k = i > 1 ? `${name}-${i}` : name;
    let c = camps.get(k);
    if (!c) {
      if (camps.size >= 1000)
        for (const [j, e] of camps)
          if (!e.P.size) {
            camps.delete(j);
            break;
          }
      camps.set(k, (c = new Camp(k)));
    }
    if (c.P.size < MAX_PEOPLE || c.nap()) return c;
  }
};
const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 4096, autoPong: false });
let oops = 0;
server.on('upgrade', (q, sock, head) => {
  sock.on('error', () => {});
  const v = visit(q),
    o = q.headers.origin;
  let ok = q.url.split('?')[0] === '/ws' && v.open < 40 && v.came < 90 && wss.clients.size < 300;
  try {
    if (o && new URL(o).host !== q.headers.host) ok = false;
  } catch {
    ok = false;
  }
  if (!ok) {
    sock.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    return sock.destroy();
  }
  v.came++;
  wss.handleUpgrade(q, sock, head, ws => {
    ws.v = v;
    wss.emit('connection', ws, q);
  });
});
wss.on('connection', ws => {
  ws.v.open++;
  ws.alive = true;
  let camp = null,
    me = null;
  const late = setTimeout(() => {
    if (!me) ws.terminate();
  }, 15000);
  ws.on('pong', () => {
    ws.alive = true;
  });
  // browsers don't send these, but something on the way might. An answer to each would be free traffic for a script
  ws.on('ping', d => {
    if (ws.v.sent > END) return ws.terminate();
    if (ws.v.bytes < 600 || ws.bufferedAmount > 1e4) return;
    ws.v.bytes -= 600;
    ws.v.sent += d.length;
    ws.pong(d);
  });
  ws.on('error', () => {});
  ws.on('message', (b, bin) => {
    const v = ws.v;
    ws.alive = true;
    if (v.bytes < b.length) return;
    v.bytes -= b.length;
    try {
      if (me) {
        if (me.ws !== ws) return;
        const tired = v.sent > DAY;
        if (v.sent > END) {
          camp.send(me, { t: 'tired', end: 1 });
          return ws.close(1013, 'tomorrow');
        }
        if (tired) {
          if (!me.tired) camp.send(me, { t: 'tired' });
          me.tired = true;
          // what you do still counts, and pings have to be answered, or your phone thinks it's far behind
          if (bin && (v.left <= 0 || b[0] === T.AUDIO)) return;
        }
        if (bin && v.puts <= 0) return;
        const n = camp.sent,
          k = Camp.puts;
        if (bin) camp.binary(me, b);
        else {
          const m = JSON.parse(b);
          if (m && typeof m === 'object') camp.event(me, m);
        }
        const out = camp.sent - n; // what you say goes out once for everybody who hears it
        v.sent += out;
        v.puts -= Camp.puts - k;
        if (tired) v.left -= out;
        return;
      }
      if (bin) return ws.terminate();
      const m = JSON.parse(b);
      if (m?.t !== 'hi') return ws.terminate();
      if (v.sent > END) {
        ws.send('{"t":"tired","end":1}');
        return ws.close(1013, 'tomorrow');
      }
      const k = typeof m.k === 'string' && m.k.length > 9 && m.k.length < 65 ? m.k : '',
        hi = { n: cleanName(m.n), a: Math.abs(m.a | 0) % 12, opus: !!m.opus, k },
        name = cleanCamp(m.camp); // all of it before a camp is made, or a bad hello leaves one behind each time
      camp = room(name, k);
      const n = camp.sent;
      me = camp.join(ws, hi);
      v.sent += camp.sent - n;
    } catch (e) {
      if (!me) return ws.terminate();
      if (!(e instanceof SyntaxError) && ++oops < 50) console.error('message', e);
    }
  });
  ws.on('close', () => {
    clearTimeout(late);
    ws.v.open--;
    if (me?.ws === ws) camp.leave(me);
  });
});
let last = performance.now();
setInterval(() => {
  const t = performance.now(),
    dt = Math.min(0.25, (t - last) / 1000);
  last = t;
  for (const v of visits.values()) {
    v.bytes = Math.min(SHARE, v.bytes + 90000 * dt);
    v.puts = Math.min(PUTS, v.puts + PUTS * dt);
    const straw = STRAW * Math.max(1, v.open);
    v.left = Math.min(straw * 5, v.left + straw * dt);
  }
  for (const c of camps.values())
    try {
      c.tick(dt);
    } catch (e) {
      if (++oops < 50) console.error('tick', e);
    }
}, TICK);
const sweep = () => {
  oops = 0;
  const d = today();
  for (const [ip, v] of visits) {
    v.came = v.asked = v.calls = 0;
    if (v.day !== d) {
      v.day = d;
      v.sent = v.files = 0;
    }
    // whoever used next to nothing is forgotten. Anybody else keeps their count until tomorrow
    if (!v.open && v.sent + v.files < 1e5) visits.delete(ip);
  }
};
setInterval(sweep, 60000);
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
  const t = performance.now();
  for (const [k, c] of camps) if (!c.P.size && t - c.idleSince > 30 * 60000) camps.delete(k);
}, 20000);
// a host's front door keeps lines open for reuse, and mustn't find one that we just hung up
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;
server.listen(PORT, () => {
  console.log(`campfire is lit on :${PORT}`);
  (async () => {
    for (const f of files.values()) if (PACK.has(f.ext)) await pack(f);
  })().catch(e => console.error('compress', e));
});
for (const s of ['SIGTERM', 'SIGINT'])
  process.on(s, () => {
    for (const w of wss.clients) w.close(1012, 'back in a moment');
    server.close();
    setTimeout(() => process.exit(0), 700).unref();
  });
export { server, camps, visits, sweep, DAY, END, FILES, PUTS };
