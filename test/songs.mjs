// Every bar has to add up, every word needs a note, and the tune has to agree with the chords.
import { SONGS, layout } from '../public/js/songs.js';
const N = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, A: 9, Bb: 10, B: 11 },
  tones = c => {
    const m = c.match(/^([A-G][#b]?)(m?)(7?)$/),
      r = N[m[1]];
    return [r, r + (m[2] ? 3 : 4), r + 7, ...(m[3] ? [r + 10] : [])].map(x => x % 12);
  };
let bad = 0;
for (const s of SONGS) {
  let L;
  try {
    L = layout(s.id);
  } catch (e) {
    console.log('FAIL', e.message);
    bad++;
    continue;
  }
  let on = 0,
    fit = 0;
  const off = [];
  for (const m of L.mel) {
    const pos = ((m.b % L.beats) + L.beats) % L.beats,
      strong = pos < 0.01 || (L.beats === 4 && Math.abs(pos - 2) < 0.01);
    if (strong && m.d >= 0.75) {
      on++;
      if (tones(L.chord(m.b)).includes(m.n % 12)) fit++;
      else off.push(`bar ${Math.floor(m.b / L.beats)} ${L.chord(m.b)}`);
    }
  }
  const last = L.mel[L.mel.length - 1],
    ok = (last.n - L.tonic) % 12 === 0 && fit / on > 0.72;
  if (!ok) bad++;
  console.log(
    ok ? 'ok  ' : 'FAIL',
    s.id.padEnd(11),
    `${(L.len / 1000).toFixed(0)}s`,
    `${L.bars.length} bars`,
    `${L.mel.length} notes`,
    `strong notes in the chord ${fit}/${on}`,
    `range ${Math.min(...L.mel.map(m => m.n))}-${Math.max(...L.mel.map(m => m.n))}`,
    `longest line ${Math.max(...L.lines.map(l => l.w.map(w => w.s + (w.j ? '' : ' ')).join('').length))}`,
    off.length ? 'off: ' + [...new Set(off)].slice(0, 6).join(', ') : '',
  );
}
for (const k of process.argv.slice(2)) {
  const L = layout(k);
  console.log(k + '\n' + L.lines.map(l => `${l.b}: ` + l.w.map(w => w.s + (w.j ? '' : ' ')).join('')).join('\n'));
}
process.exit(bad ? 1 : 0);
