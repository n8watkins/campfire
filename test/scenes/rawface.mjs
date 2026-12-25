// What the tracker itself says about chosen film frames. FROM/TO pick them, SHOW picks the shapes.
import fs from 'node:fs';
export default async X => {
  const p = await X.player('Raw', { w: 200, h: 200 }),
    dir = process.env.DIR,
    L = [];
  for (let i = +process.env.FROM; i <= +process.env.TO; i++)
    L.push(fs.readFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`).toString('base64'));
  const show = (process.env.SHOW || 'EyeBlinkLeft,EyeBlinkRight,EyeSquintLeft,EyeLookDownLeft,JawOpen').split(','),
    R = await p.evaluate(
      async ([L, show]) => {
        G.E.render = () => {};
        const { SHAPES } = await import('/js/face.js'),
          w = new Worker('/js/facework.js', { type: 'module' }),
          ask = (m, t) =>
            new Promise(ok => {
              w.onmessage = e => ok(e.data);
              w.postMessage(m, t || []);
            });
        const r0 = await ask({ shapes: SHAPES }),
          out = [r0.t];
        const open = async b =>
          createImageBitmap(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
        for (let i = 0; i < 4; i++) {
          const b = await open(L[0]);
          await ask({ img: b }, [b]);
        }
        for (const f of L) {
          const b = await open(f),
            r = await ask({ img: b }, [b]);
          out.push(r.s ? show.map(n => r.s[SHAPES.indexOf(n)].toFixed(2)).join(' ') : r.t + ' ' + (r.why || ''));
        }
        return out;
      },
      [L, show],
    );
  console.log(show.join(' '));
  R.forEach((r, i) => console.log(i ? i - 1 + +process.env.FROM : '', r));
  console.log('errors', p.errs.slice(0, 3));
};
