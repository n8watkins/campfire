// Campfire server: hands out the game and keeps every camp in step.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { Camp, MAX_PEOPLE } from './camp.js';
import { files, file, pack, PACK, TYPE, BUILD } from './files.js';
import { cleanName, cleanCamp } from '../public/js/rules.js';

const PORT = +process.env.PORT || 8080,
  TICK = 50;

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
const server = http.createServer(async (q, a) => {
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
    'cache-control': u.startsWith('/vendor/')
      ? 'public, max-age=31536000, immutable'
      : u.startsWith('/assets/') || f.ext === '.woff2'
        ? 'public, max-age=86400, stale-while-revalidate=604800'
        : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    'permissions-policy': 'microphone=(self), camera=(self)',
    vary: 'accept-encoding',
  };
  if (q.headers['if-none-match']?.replace(/^W\//, '') === tag) {
    a.writeHead(304, h);
    return a.end();
  }
  let body = f.buf;
  if (PACK.has(f.ext) && /\bbr\b/.test(q.headers['accept-encoding'] || '')) {
    body = await pack(f);
    if (body !== f.buf) h['content-encoding'] = 'br';
  }
  h['content-length'] = body.length;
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
    if (!c) camps.set(k, (c = new Camp(k)));
    if (c.P.size < MAX_PEOPLE) return c;
  }
};
const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 4096 }),
  perIp = new Map();
server.on('upgrade', (q, sock, head) => {
  sock.on('error', () => {});
  const ip = String(q.headers['x-forwarded-for'] || q.socket.remoteAddress)
      .split(',')[0]
      .trim(),
    o = q.headers.origin;
  let ok = q.url.split('?')[0] === '/ws' && (perIp.get(ip) || 0) < 40;
  try {
    if (o && new URL(o).host !== q.headers.host) ok = false;
  } catch {
    ok = false;
  }
  if (!ok) {
    sock.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    return sock.destroy();
  }
  wss.handleUpgrade(q, sock, head, ws => {
    ws.ip = ip;
    wss.emit('connection', ws, q);
  });
});
wss.on('connection', ws => {
  perIp.set(ws.ip, (perIp.get(ws.ip) || 0) + 1);
  ws.alive = true;
  let camp = null,
    me = null;
  const late = setTimeout(() => {
    if (!me) ws.terminate();
  }, 15000);
  ws.on('pong', () => {
    ws.alive = true;
  });
  ws.on('error', () => {});
  ws.on('message', (b, bin) => {
    ws.alive = true;
    try {
      if (me && me.ws !== ws) return;
      if (bin) {
        if (me) camp.binary(me, b);
        return;
      }
      const m = JSON.parse(b);
      if (!m || typeof m !== 'object') return;
      if (me) camp.event(me, m);
      else if (m.t === 'hi') {
        const k = typeof m.k === 'string' && m.k.length > 9 && m.k.length < 65 ? m.k : '';
        camp = room(cleanCamp(m.camp), k);
        me = camp.join(ws, { n: cleanName(m.n), a: Math.abs(m.a | 0) % 12, opus: m.opus, k });
      }
    } catch (e) {
      if (!(e instanceof SyntaxError)) console.error('message', e);
    }
  });
  ws.on('close', () => {
    clearTimeout(late);
    const n = perIp.get(ws.ip) - 1;
    n > 0 ? perIp.set(ws.ip, n) : perIp.delete(ws.ip);
    if (me?.ws === ws) camp.leave(me);
  });
});
let last = performance.now();
setInterval(() => {
  const t = performance.now(),
    dt = Math.min(0.25, (t - last) / 1000);
  last = t;
  for (const c of camps.values())
    try {
      c.tick(dt);
    } catch (e) {
      console.error('tick', e);
    }
}, TICK);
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
export { server, camps };
