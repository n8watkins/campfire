export default async X => {
  const [a, b] = await Promise.all([
    X.player('Robin', { w: 1280, h: 720, av: 0, q: 'hi' }),
    X.player('Sam', { w: 390, h: 844, phone: true, av: 5 }),
  ]);
  await X.sleep(3500);
  await Promise.all([X.shot(a, 'door-pc'), X.shot(b, 'door-phone')]);
  console.log(
    'fps pc/phone',
    await a.evaluate(() => (1000 / G.avg).toFixed(1)),
    await b.evaluate(() => (1000 / G.avg).toFixed(1)),
  );
};
