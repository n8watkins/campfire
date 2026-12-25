// Downloads that don't give up the first time a phone loses its signal for a moment.
let moved = 0;
/** a file, as a Blob */
export async function get(url, tries = 4) {
  for (let i = 1; ; i++)
    try {
      return await once(url, 20000 * i); // some filters hand over nothing until they have it all, so wait longer each time
    } catch (e) {
      if (e.final || i >= tries) throw e;
      await new Promise(r => setTimeout(r, 400 * 2.5 ** i));
    }
}
async function once(url, wait) {
  const c = new AbortController();
  moved = performance.now();
  // A phone that changed networks would wait for ever on the old one. When nothing at all has come in for a while, ask again.
  const t = setInterval(() => performance.now() - moved > wait && c.abort(), 4000);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw Object.assign(new Error(`${url} ${r.status}`), { final: r.status < 500 && r.status !== 429 });
    const parts = [],
      body = r.body.getReader();
    for (;;) {
      const { done, value } = await body.read();
      if (done) break;
      moved = performance.now();
      parts.push(value);
    }
    return new Blob(parts, { type: r.headers.get('content-type') || '' });
  } finally {
    clearInterval(t);
  }
}
