// How long does each way of scaring the bear take? Runs against the real server with a pretend camper, no drawing.
import { Ghost } from '../ghost.mjs';
import { T } from '../../public/js/wire.js';
export default async X => {
  const u = `http://localhost:${X.port}`;
  const run = async (name, o, act) => {
    const camp = name.replace(/\W/g, '').toLowerCase(),
      g = await new Ghost(u, 'Robin', { camp, x: 1, z: 11, yaw: 0, ...o }).ready;
    g.o.x = 1;
    g.o.z = 11;
    await X.sleep(150);
    X.srv(
      `const c = camps.get('${camp}'), b = c.bear; b.come(); b.x = 1; b.z = 28; b.yaw = 3.14; b.fear = 0; b.victim = ${g.id}; b.set(BEAR.stalk);`,
    );
    const t0 = Date.now();
    let end = null;
    g.on = m => {
      if ((m.t === 'bear' && m.st === 7) || m.t === 'caught')
        end ??= [m.t === 'caught' ? 'CAUGHT' : 'ran off', (Date.now() - t0) / 1000];
    };
    const iv = setInterval(() => act(g), 100);
    while (!end && Date.now() - t0 < 25000) await X.sleep(50);
    clearInterval(iv);
    console.log(name.padEnd(28), end ? `${end[0]} after ${end[1].toFixed(1)} s` : 'nothing happened in 25 s');
    g.close();
    return end;
  };
  await Promise.all([
    run('Standing there', {}, () => {}),
    run('Torch in its eyes', { hold: 'torch' }, () => {}),
    run('Torch pointed away', { hold: 'torch', yaw: 2 }, () => {}),
    run('Shouting', {}, g => {
      for (let i = 0; i < 5; i++) {
        const b = new Uint8Array(60);
        b[0] = T.AUDIO;
        b[4] = 200;
        g.send(b);
      }
    }),
    run('Playing guitar', { hold: 'guitar' }, g => {
      if (Math.random() < 0.35) g.bytes(T.NOTE, 4, 0, 1);
    }),
    run('Talking quietly', {}, g => {
      for (let i = 0; i < 5; i++) {
        const b = new Uint8Array(60);
        b[0] = T.AUDIO;
        b[4] = 90;
        g.send(b);
      }
    }),
  ]);
};
