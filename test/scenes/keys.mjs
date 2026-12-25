// Keys and buttons that never say they were let go must not keep you walking or turning.
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  const p = await X.player('Robin', { w: 480, h: 300, av: 0 });
  await X.enter(p);
  await X.light(p);
  const ev = (type, code, o = {}) =>
      p.evaluate(
        ([type, code, o]) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...o })),
        [type, code, o],
      ),
    walking = () => p.evaluate(() => G.input.m > 0),
    wait = ms => X.sleep(ms),
    /** hold a key the way a keyboard does, saying it again and again */
    held = (code, ms, o = {}) =>
      p.evaluate(
        ([code, ms, o]) =>
          new Promise(done => {
            const t = setInterval(
              () => dispatchEvent(new KeyboardEvent('keydown', { code, repeat: true, bubbles: true, ...o })),
              33,
            );
            setTimeout(() => (clearInterval(t), done()), ms);
          }),
        [code, ms, o],
      ),
    clear = async () => {
      await p.evaluate(() => dispatchEvent(new Event('blur')));
      await wait(120);
    };
  await X.put(p, 0, 9, 0);

  await ev('keydown', 'KeyW');
  await wait(3000);
  ok('holding W walks, on keyboards that never repeat too', await walking());
  await ev('keyup', 'KeyW');
  await wait(200);
  ok('letting go stops', !(await walking()));

  await ev('keydown', 'KeyW');
  await wait(200);
  await ev('keydown', 'MetaLeft', { metaKey: true });
  await wait(200); // and here a Mac keeps quiet about W coming up
  await ev('keyup', 'MetaLeft');
  await wait(200);
  ok('W let go while Cmd was down', !(await walking()));
  await clear();

  await ev('keydown', 'ArrowUp');
  await wait(200);
  const was = await walking();
  await ev('keyup', 'PageUp');
  await wait(200);
  ok('arrow key let go while fn was down', was && !(await walking()));
  await clear();

  await ev('keydown', 'KeyW');
  await held('KeyW', 700);
  const on = await walking();
  await wait(1300);
  ok('W went quiet without a word', on && !(await walking()));
  await held('KeyW', 200);
  await wait(60);
  ok('and walks again if it was held after all', await walking());
  await clear();

  await ev('keydown', 'KeyW');
  await held('KeyW', 400);
  await ev('keydown', 'KeyD');
  await held('KeyD', 400);
  await ev('keyup', 'KeyD');
  await wait(2000);
  ok('W still counts after tapping D', await walking());
  await ev('keydown', 'ShiftLeft', { shiftKey: true });
  await wait(1200);
  ok('and Shift runs', await p.evaluate(() => G.input.m > 0 && G.input.run));
  await clear();
  ok('leaving the window stops', !(await walking()));

  // the right mouse button opens a menu and is never heard of again
  const yaw = () => p.evaluate(() => G.cam.yaw),
    ptr = (type, x, buttons) =>
      p.evaluate(
        ([type, x, buttons]) =>
          document
            .querySelector('#view')
            .dispatchEvent(
              new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 100, buttons }),
            ),
        [type, x, buttons],
      );
  const y0 = await yaw();
  await ptr('pointerdown', 200, 1);
  await ptr('pointermove', 260, 1);
  await wait(200);
  const y1 = await yaw();
  await ptr('pointermove', 300, 0);
  await ptr('pointermove', 400, 0);
  await wait(200);
  ok(
    'dragging looks around, and stops with the button',
    Math.abs(y1 - y0) > 0.1 && Math.abs((await yaw()) - y1) < 0.001,
  );
  console.log('errors', JSON.stringify(p.errs.slice(0, 4)));
};
