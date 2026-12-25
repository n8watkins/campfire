import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../public'),
  T = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.bin': 'application/octet-stream',
  };
export const serve = port =>
  new Promise(r => {
    const s = http
      .createServer((q, a) => {
        const u = decodeURIComponent(q.url.split('?')[0]),
          f =
            u === '/dev.html'
              ? path.join(import.meta.dirname, 'dev.html')
              : path.join(root, u === '/' ? 'index.html' : u);
        fs.readFile(f, (e, d) => {
          a.writeHead(e ? 404 : 200, {
            'content-type': T[path.extname(f)] || 'text/plain',
            'cache-control': 'no-store',
          });
          a.end(e ? 'no' : d);
        });
      })
      .listen(port, () => r(s));
  });
