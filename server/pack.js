// npm run build: squeeze everything as small as it goes, once, before the server starts.
import fs from 'node:fs';
import path from 'node:path';
import { files, squeeze, PACK, PACKED } from './files.js';

fs.rmSync(PACKED, { recursive: true, force: true });
fs.mkdirSync(PACKED, { recursive: true });
let from = 0,
  to = 0;
await Promise.all(
  [...files.values()]
    .filter(f => PACK.has(f.ext))
    .map(async f => {
      const b = await squeeze(f.buf, 11);
      fs.writeFileSync(path.join(PACKED, f.id + '.br'), b);
      from += f.buf.length;
      to += b.length;
    }),
);
console.log(`squeezed ${(from / 1e6).toFixed(1)} MB down to ${(to / 1e6).toFixed(1)} MB`);
