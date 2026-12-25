// The way in at awkward sizes: small phones on their side, a tablet, a squarish window, and a phone with the keyboard up.
export default async X => {
  const S = (process.env.SIZES || '667x375,568x320,844x390').split(',').map(s => s.split('x').map(Number));
  await Promise.all(
    S.map(async ([w, h]) => {
      const p = await X.player('S', { w, h, phone: true, av: 5 });
      await X.sleep(1500);
      await p.evaluate(() => {
        document.querySelector('#who').textContent = "You're first to kettle-loon-1wjlam2. The fire's already going.";
      });
      await X.shot(p, `door-${w}x${h}`);
      const o = await p.evaluate(() => {
        const R = s => {
          const r = document.querySelector(s).getBoundingClientRect();
          return [r.left, r.top, r.right, r.bottom].map(Math.round);
        };
        return {
          form: R('#enter'),
          title: R('#door header'),
          prev: R('#prev'),
          next: R('#next'),
          page: [innerWidth, innerHeight],
        };
      });
      const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      console.log(
        `${w}x${h}`,
        JSON.stringify(o),
        hit(o.form, o.prev) ||
          hit(o.form, o.next) ||
          hit(o.title, o.form) ||
          hit(o.title, o.prev) ||
          o.form[3] > h ||
          o.title[1] < 0
          ? 'OVERLAP'
          : 'ok',
        p.errs.length,
      );
    }),
  );
};
