// Choosing a camper: the others are fetched only when somebody reaches for the arrows, and quick presses end on the right one.
export default async X => {
  const ok = (n, v, note = '') => console.log(v ? 'PASS' : 'FAIL', n, note);
  const one = async phone => {
    const p = await X.player('Robin', { w: phone ? 390 : 900, h: phone ? 780 : 560, av: 3, q: 'lo', phone }),
      who = phone ? 'phone' : 'computer',
      got = () =>
        p.evaluate(() => [
          ...new Set(
            performance
              .getEntriesByType('resource')
              .map(e => e.name.match(/people\/([mf]\d\d)/)?.[1])
              .filter(Boolean),
          ),
        ]),
      touch = s => (phone ? p.tap(s) : p.click(s));
    await X.sleep(2500);
    const first = await got();
    ok(`${who}: one camper to begin with`, first.length === 1, first.join(' '));
    if (!phone) {
      await p.hover('#next');
      await X.sleep(1200);
      const two = await got();
      ok(`${who}: reaching for the arrow fetches the next`, two.length === 2, two.join(' '));
    }
    for (let i = 0; i < 4; i++) await touch('#next');
    await X.sleep(3500);
    const now = await p.evaluate(() => localStorage.getItem('camp.av'));
    ok(`${who}: four quick presses are four campers on`, now === '7', now);
    ok(
      `${who}: and the waiting ring has gone`,
      await p.evaluate(() => !document.querySelector('#door').classList.contains('dressing')),
    );
    await X.shot(p, `dress-${who}`);
    await touch('#prev');
    await X.sleep(1500);
    await X.enter(p);
    const av = await p.evaluate(() => G.me.p.b.id);
    ok(`${who}: walks in as the one on the page`, av === 'm12', String(av));
    console.log('errors', JSON.stringify(p.errs.slice(0, 3)));
    await p.context().close();
  };
  await Promise.all([one(false), one(true)]);
};
