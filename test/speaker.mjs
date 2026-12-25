// The part that plays a friend's sound, without a browser: packets go in on a clock, and we look at what comes out.
import assert from 'node:assert';
globalThis.sampleRate = 48000;
globalThis.currentTime = 0;
const made = {};
globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.port = { postMessage: () => {} };
  }
};
globalThis.registerProcessor = (n, c) => (made[n] = c);
await import('../public/js/worklets.js');

/** plays `secs` seconds. pack(n) gives the n-th 20 ms: 960 numbers, null for one that never comes, or { end } to stop talking */
function play(secs, pack) {
  const s = new made.speaker(),
    out = [];
  let n = 0;
  globalThis.currentTime = 0;
  while (currentTime < secs) {
    for (; n * 0.02 <= currentTime; n++) {
      const p = pack(n);
      if (p) s.port.onmessage({ data: { pcm: p.end ? undefined : p, end: !!p.end, music: false } });
    }
    const o = new Float32Array(128);
    assert(s.process([], [[o]]), 'never gives up');
    out.push(...o);
    globalThis.currentTime += 128 / sampleRate;
  }
  return { s, out };
}
const tone = (n, a = 0.5) =>
    Float32Array.from({ length: 960 }, (_, i) => a * Math.sin(((n * 960 + i) * 2 * Math.PI) / 160)),
  loud = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
  jump = x => x.reduce((m, v, i) => Math.max(m, i ? Math.abs(v - x[i - 1]) : 0), 0);

const even = play(6, tone);
assert.equal(even.s.miss, 0, 'steady sound has no gaps');
assert(Math.abs(loud(even.out.slice(48000)) - 0.5) < 0.01, 'and is as loud as it was');
assert(jump(even.out) < 0.022, 'with no clicks');

const holes = play(12, n => (n > 50 && n % 100 < 12 ? null : tone(n)));
assert(holes.s.on && loud(holes.out.slice(-48000)) > 0.45, 'after holes the sound comes back');
assert(holes.s.tgt <= 16800, 'and never waits longer than a third of a second');

const words = play(6, n => (n % 60 < 30 ? tone(n) : n % 60 === 30 ? { end: 1 } : null));
assert.equal(words.s.miss, 0, 'the end of a sentence is not a gap');
for (let k = 0; k < 30; k++) {
  const cut = play(2, n => (n < 40 ? tone(n + k / 30) : n === 40 ? { end: 1 } : null));
  assert(jump(cut.out) < 0.022, 'and stopping in the middle of a note makes no click');
}

const junk = play(4, n => (n < 100 ? new Float32Array(960).fill(n % 3 ? (n % 3 < 2 ? 82 : NaN) : -Infinity) : tone(n)));
assert(junk.out.every(Number.isFinite) && loud(junk.out) <= 1.3, 'rubbish is never louder than loud');
assert(Math.abs(loud(junk.out.slice(-24000)) - 0.5) < 0.01, 'and what comes after it is heard');

// the fire shares one loudness limit with every voice, so no crack may come near it
const fire = new made.fire(),
  peaks = [];
for (let i = 0, top = 0; i < 60 * 375; i++) {
  const o = new Float32Array(128);
  fire.process([], [[o]], { level: [1.08] });
  top = Math.max(top, loud(o));
  if (i % 37 === 36) {
    peaks.push(top);
    top = 0;
  }
}
peaks.sort((a, b) => a - b);
assert(peaks.at(-1) < 0.601, 'a crack in the fire is never louder than a voice');
assert(peaks[peaks.length >> 1] > 0.03, 'and it still crackles');
console.log('speaker: all good');
