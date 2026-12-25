// Runs before anything else, and only matters when the rest doesn't arrive: one file of code lost on the way, or two that
// don't match because the camp was being updated, and nothing would be left to say so.
{
  let tries = 2,
    why = "The campsite didn't finish loading. Check your connection and reload.";
  try {
    tries = +sessionStorage.getItem('camp.boot') || 0;
  } catch {
    /* private window */
  }
  const again = () => {
    if (window.G) return;
    if (tries < 2) {
      sessionStorage.setItem('camp.boot', tries + 1);
      return location.reload();
    }
    document.querySelector('#lead').textContent = why;
    document.body.classList.remove('loading');
    document.body.classList.add('trouble');
    stop(); // or the camp could still turn up behind the words
  };
  addEventListener(
    'error',
    e => {
      const lost = e.target.tagName === 'SCRIPT';
      if (window.G || !(lost || e.error instanceof SyntaxError)) return;
      if (!lost) why = "This browser can't draw the campsite. Try the latest Chrome, Safari, Edge or Firefox.";
      setTimeout(again, 1500);
    },
    true,
  );
  setTimeout(again, 30000);
}
