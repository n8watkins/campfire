// Runs before anything else, and only matters when the rest doesn't arrive: one file lost on the way, or two that don't
// match because the camp was being updated, and nothing would be left to say so.
{
  const KEY = 'camp.tries';
  let tries = 2,
    bare = false,
    why = "The campsite didn't finish loading. Check your connection and reload.";
  try {
    const [n, t] = JSON.parse(sessionStorage.getItem(KEY)) || [0, 0];
    tries = Date.now() - t < 120000 ? n : 0;
  } catch {
    /* private window */
  }
  const again = () => {
    if (window.G && (!bare || tries > 1)) return;
    if (tries < 2)
      try {
        sessionStorage.setItem(KEY, JSON.stringify([tries + 1, Date.now()]));
        return location.reload();
      } catch {
        /* nowhere to count, and it might never stop */
      }
    document.querySelector('#lead').textContent = why;
    document.querySelector('#enter').hidden = true; // nobody gets in this way, also when it's the looks that are missing
    document.body.classList.remove('loading');
    document.body.classList.add('trouble');
    stop(); // or the camp could still turn up behind the words
  };
  addEventListener(
    'error',
    e => {
      const what = e.target,
        from = String(what.src || what.href || e.filename || '');
      if (from && !from.startsWith(location.origin)) return; // something your browser added, and none of ours
      if (what.rel === 'stylesheet') bare = true;
      else if (window.G) return;
      else if (e.error instanceof SyntaxError)
        why = "This browser can't draw the campsite. Try the latest Chrome, Safari, Edge or Firefox.";
      else if (what.tagName !== 'SCRIPT') return;
      setTimeout(again, 1500);
    },
    true,
  );
  setTimeout(again, 30000);
}
