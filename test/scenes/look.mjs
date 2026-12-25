// Pictures of the darker corners of camp: the woodpile, the path, the dock, looking back at the fire.
export default async X => {
  const p = await X.player('Robin', { w: 800, h: 500, av: 0 });
  await X.enter(p);
  await X.light(p);
  for (const [n, x, z, yaw, cy, cp, w] of [
    ['pile', 5.4, -2.6, 2.2, 2.0, -0.16, 2.8],
    ['path', 1, 9, 0, 0, -0.05, 2.8],
    ['back', 1.5, 11, Math.PI, Math.PI, -0.08, 2.8],
    ['dock', -5.2, -14.5, Math.PI, Math.PI - 0.2, -0.1, 2.8],
  ]) {
    await X.put(p, x, z, yaw, cy, cp, w);
    await X.game(p, 2.2);
    await X.shot(p, 'look-' + n);
  }
  console.log('errors', p.errs.slice(0, 3));
};
