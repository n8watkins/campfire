// The bear, start to finish: it stalks someone who strayed, catches them, and they wake by their tent. Then a torch in the eyes sends it off.
import { Ghost } from '../ghost.mjs';
export default async X => {
  const p = await X.player('Robin', { w: 800, h: 500, av: 0 });
  await X.enter(p);
  await X.light(p);
  await X.game(p, 0.8);
  const log = { push: l => console.log(...l.map(x => JSON.stringify(x))) },
    say = [];
  const see = () =>
    p.evaluate(() => [
      G.bear?.st ?? null,
      G.beast.at ? +Math.hypot(G.beast.at[0] - G.me.x, G.beast.at[2] - G.me.z).toFixed(1) : null,
      G.me.out,
      document.querySelector('#say').textContent.slice(0, 70),
    ]);
  const bx = -1.6,
    bz = 25;
  await X.put(p, 1, 12.5, 0, 0, -0.06, 2.6);
  X.srv(`const b = camp.bear; b.come(); b.x = ${bx}; b.z = ${bz}; b.yaw = 3.14; b.set(BEAR.watch); b.t = 7;`);
  await X.game(p, 1.6);
  await X.shot(p, 'bear-1-watch');
  log.push(['watching', await see()]);
  X.srv(`const b = camp.bear; b.victim = [...camp.P.keys()][0]; b.set(BEAR.stalk);`);
  await X.game(p, 1.6);
  await X.shot(p, 'bear-2-stalk');
  log.push(['stalking', await see()]);
  await p.waitForFunction(() => G.bear?.st === 4 || G.me.out, null, { timeout: 25000 });
  await X.game(p, 0.35);
  await X.shot(p, 'bear-3-charge');
  log.push(['charging', await see()]);
  await p.waitForFunction(() => G.me.out, null, { timeout: 20000 });
  await X.sleep(1500);
  await X.shot(p, 'bear-4-got');
  log.push(['caught', await see(), await p.evaluate(() => document.querySelector('#black').innerText)]);
  await p.waitForFunction(() => !G.me.out, null, { timeout: 20000 });
  await X.game(p, 1.6);
  await X.shot(p, 'bear-5-wake');
  log.push(['awake', await see(), await p.evaluate(() => [+G.me.x.toFixed(1), +G.me.z.toFixed(1)])]);
  await X.put(p, 1, 12.5, 0, -0.13, -0.03, 2.2);
  await p.keyboard.press('KeyF');
  X.srv(
    `const b = camp.bear; b.x = -1.2; b.z = 29; b.yaw = 3.14; b.fear = 0; b.victim = [...camp.P.keys()][0]; b.set(BEAR.stalk);`,
  );
  await X.game(p, 0.8);
  await X.shot(p, 'bear-6-torch');
  log.push(['torch on it', await see()]);
  await p.waitForFunction(() => [7, 4].includes(G.bear?.st) || !G.bear, null, { timeout: 15000 });
  log.push(['after', await see()]);
  await X.game(p, 1.2);
  await X.shot(p, 'bear-7-flee');
  log.push(['gone?', await see()]);
  console.log('errors', p.errs.slice(0, 4));
};
