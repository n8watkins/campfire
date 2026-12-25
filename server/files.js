// The game's files, held in memory. `npm run build` squeezes them ahead of time, so a small server never has to do it
// while somebody is waiting to get in.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const ROOT = path.resolve(import.meta.dirname, '../public');
export const PACKED = path.resolve(import.meta.dirname, '../packed');
export const TYPE = {
  '': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
/** what gets smaller when squeezed. Pictures, sound and fonts already are. */
export const PACK = new Set([
  '',
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.bin',
  '.wasm',
  '.txt',
  '.webmanifest',
]);

export const file = (buf, ext) => ({ buf, ext, id: crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20) });
export const files = new Map();
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else files.set('/' + path.relative(ROOT, f).split(path.sep).join('/'), file(fs.readFileSync(f), path.extname(f)));
  }
})(ROOT);

/** changes whenever the game itself does, so people who are already in camp can be told */
export const BUILD = file([...files].flatMap(([u, f]) => (/^\/(js|css)\//.test(u) ? f.id : [])).join(), '').id.slice(
  0,
  8,
);

const br = promisify(zlib.brotliCompress);
export const squeeze = (buf, quality) =>
  br(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
  });
/** the small copy of a file: the one the build made, or else made here, once */
export const pack = f =>
  (f.job ??= fs.promises
    .readFile(path.join(PACKED, f.id + '.br'))
    .catch(() => squeeze(f.buf, f.buf.length > 4e5 ? 7 : 9))
    .then(b => (b.length < f.buf.length * 0.95 ? b : f.buf)));
