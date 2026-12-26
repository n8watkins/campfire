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
assert(holes.s.tgt <= 21600, 'and never waits longer than half a second');

// a voice at 140 Hz, with everything a throat adds
const voice = n => {
    const x = new Float32Array(960);
    for (let i = 0; i < 960; i++)
      for (let h = 1, p = ((n * 960 + i) * 2 * Math.PI * 140) / 48000; h < 16; h++)
        x[i] += (0.22 / h) * Math.sin(p * h + h * h);
    return x;
  },
  rms = x => Math.sqrt(x.reduce((m, v) => m + v * v, 0) / x.length);
/** the sound stops coming for a while, and then all of it comes at once, as it does when a phone loses a packet */
const late = (gap, sound) => {
  const s = new made.speaker(),
    out = [],
    from = 1 + Math.random() * 0.02;
  let n = 0,
    hole = 0,
    last = 0;
  globalThis.currentTime = 0;
  while (currentTime < 3) {
    if (currentTime < from || currentTime > from + 0.06 + gap)
      for (; n * 0.02 <= currentTime; n++) s.port.onmessage({ data: { pcm: sound(n), end: false, music: false } });
    const o = new Float32Array(128);
    s.process([], [[o]]);
    if (s.hole >= 0) {
      hole = Math.max(hole, s.hole);
      last = out.length + 128;
    }
    out.push(...o);
    globalThis.currentTime += 128 / sampleRate;
  }
  return { s, out, hole: hole / 48, last };
};
for (const [name, sound] of [
  ['a hum', tone],
  ['a voice', voice],
]) {
  const step = jump(play(2, sound).out) * 1.25;
  for (const gap of [0.01, 0.03, 0.05, 0.07, 0.12, 0.3, 0.9])
    for (let k = 0; k < 6; k++) {
      const { s, out, hole, last } = late(gap, sound);
      assert(s.miss > 0 && s.hole < 0, `${name}: ${gap * 1000} ms late is a gap, and it ends`);
      assert(
        jump(out) < step,
        `${name}: no click around ${gap * 1000} ms (${jump(out).toFixed(3)} of ${step.toFixed(3)})`,
      );
      if (hole > 45) continue;
      if (sound === tone) {
        // the speed is a little under or over one when there is too little or too much in hand
        const off = Array.from({ length: 25 }, (_, k) => {
          let m = 0;
          for (let i = last - 480; i < last; i++) m = Math.max(m, Math.abs(out[i] - out[i - 150 - k]));
          return m;
        });
        assert(Math.min(...off) < 0.05, `${name}: it goes on as the same note (${Math.min(...off).toFixed(3)})`);
      }
      let least = 1;
      for (let i = 48000; i < out.length - 960; i += 240) least = Math.min(least, rms(out.slice(i, i + 960)));
      assert(least > rms(sound(9)) * 0.6, `${name}: ${hole | 0} ms can't be heard missing`);
    }
}

// Bluetooth earphones make some phones run at a lower rate and take bigger steps. Gaps in a quiet voice mustn't let through
// what was in the same place before: here that is as loud as it gets
for (const rate of [8000, 16000, 24000, 44100, 48000]) {
  globalThis.sampleRate = rate;
  for (let k = 0; k < 12; k++) {
    const s = new made.speaker(),
      at = Math.random() * 0.3,
      quiet = [];
    let n = 0;
    globalThis.currentTime = 0;
    while (currentTime < 5.6) {
      const t = currentTime - 3.4 - at;
      if (t < 0 || t % 0.5 > 0.1 + 0.07 * Math.floor(t / 0.5))
        for (; n * 0.02 <= currentTime; n++)
          s.port.onmessage({ data: { pcm: tone(n * 1.013, n < 140 ? 0.9 : 0.05), end: false, music: false } });
      const o = new Float32Array(128);
      s.process([], [[o]]);
      if (currentTime > 3.3) quiet.push(...o);
      globalThis.currentTime += 128 / rate;
    }
    assert(s.miss > 1, 'these were gaps');
    assert(loud(quiet) < 0.06, `at ${rate} a gap only holds what was just heard (${loud(quiet).toFixed(3)})`);
  }
}
globalThis.sampleRate = 48000;

const words = play(6, n => (n % 60 < 30 ? tone(n) : n % 60 === 30 ? { end: 1 } : null));
assert.equal(words.s.miss, 0, 'the end of a sentence is not a gap');
for (let k = 0; k < 30; k++) {
  const cut = play(2, n => (n < 40 ? tone(n + k / 30) : n === 40 ? { end: 1 } : null));
  assert(jump(cut.out) < 0.022, 'and stopping in the middle of a note makes no click');
}

const rush = play(4, tone);
for (let i = 0; i < 70; i++) rush.s.port.onmessage({ data: { pcm: tone(300.4 + i), end: false, music: false } });
const o = new Float32Array(1280);
for (let i = 0; i < 1280; i += 128) rush.s.process([], [[o.subarray(i, i + 128)]]);
assert(rush.s.w - rush.s.r < 43200, 'nobody is ever heard more than a second late');
assert(jump([...rush.out.slice(-1), ...o]) < 0.05, 'without a click');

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
