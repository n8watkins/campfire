// A phone saving its battery only draws 30 times a second. The picture must stay sharp, and still shrink if it really is slow.
export default async X => {
  const patch = { 'main.js': [['  pace(raw);', '  pace(window.ms ?? raw);']] };
  const p = await X.player('Robin', { w: 320, h: 240, phone: true, av: 0, patch });
  await X.enter(p);
  await X.light(p);
  const run = async (name, ms, frames, want) => {
    const L = await p.evaluate(
      ([ms, n]) =>
        new Promise(done => {
          window.ms = ms;
          const L = [],
            f = () => {
              L.push(+G.E.scale.toFixed(2));
              L.length < n ? requestAnimationFrame(f) : done(L);
            };
          f();
        }),
      [ms, frames],
    );
    const end = L[L.length - 1];
    console.log(want(end) ? 'PASS' : 'FAIL', name, L.filter((v, i) => v !== L[i - 1]).join(' > '));
  };
  await run('30 a second, whatever the size: stays sharp', 1000 / 30, 320, v => v === 1);
  await run('truly slow: gets smaller', 48, 260, v => v <= 0.6);
  await run('the average settles', 17, 110, () => true);
  await p.evaluate(() => (G.E.scale = 0.95));
  await run('fast again: sharp again', 17, 560, v => v === 1);
};
