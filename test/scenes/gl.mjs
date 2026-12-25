// Finds which draw call upsets the graphics driver.
import { Ghost } from '../ghost.mjs';
import { seat, robot } from './jam.mjs';
export default async X => {
  const p = await X.player('Sam', { w: 390, h: 700, phone: true, av: 5, q: 'lo' });
  const seen = new Set();
  p.on('console', m => {
    const t = m.text();
    if (/GL|WebGL/.test(t) && !seen.has(t.slice(0, 160))) {
      seen.add(t.slice(0, 160));
      console.log('console:', t.slice(0, 260));
    }
  });
  await X.enter(p);
  const g = await new Ghost(`http://localhost:${X.port}`, 'Robin', { seat: 0, hold: 'guitar' }).ready;
  await seat(p, 3);
  await p.evaluate(() => {
    G.hold('harmonica');
    return G.jam.sound();
  });
  g.send({ t: 'song', s: 'clementine', len: 60000 });
  await X.sleep(900);
  await p.evaluate(() => G.jam.begin('tap'));
  await robot(p, 10);
  await X.sleep(9000);
  console.log(
    await p.evaluate(
      () =>
        new Promise(done => {
          const E = G.E,
            gl = document.querySelector('#view').getContext('webgl2'),
            out = [];
          const wrap = (o, n) => {
            const f = o[n];
            if (!f) return;
            o[n] = function (...a) {
              while (gl.getError());
              const r = f.apply(this, a);
              const e = gl.getError();
              if (e && out.length < 8)
                out.push([
                  n,
                  e,
                  a
                    .slice(0, 5)
                    .map(x => (typeof x === 'object' ? x?.constructor?.name : x))
                    .join(','),
                  new Error().stack
                    .split('\n')
                    .slice(2, 5)
                    .map(s => s.trim().replace(/http:\/\/[^/]+\//, ''))
                    .join(' < '),
                ]);
              return r;
            };
          };
          for (const n of [
            'drawElements',
            'drawArrays',
            'drawElementsInstanced',
            'drawArraysInstanced',
            'uniform4fv',
            'uniform1i',
            'uniform1f',
            'uniformMatrix4fv',
            'uniform4f',
            'bindTexture',
            'texSubImage2D',
            'texImage2D',
            'texStorage2D',
            'bufferSubData',
            'bufferData',
            'blitFramebuffer',
            'bindFramebuffer',
            'vertexAttribPointer',
            'clear',
            'invalidateFramebuffer',
            'framebufferTexture2D',
            'framebufferTextureLayer',
            'readPixels',
            'generateMipmap',
          ])
            wrap(gl, n);
          setTimeout(() => done([out, G.jam.streak, G.jam.good]), 9000);
        }),
    ),
  );
};
