// The songbook. All old enough to belong to everybody.
// Notes are scale steps of the key: 1 2 3 .. up, -7 -6 -5 .. below the home note, then /beats. "_" in the words holds the last syllable over another note.
// Chords are one per bar; G/D7 splits a bar in half.

export const SONGS = [
  {
    id: 'clementine',
    name: 'Oh My Darling, Clementine',
    note: 'A swaying waltz. Good first song.',
    key: 'G',
    tonic: 67,
    bpm: 124,
    beats: 3,
    pick: 1,
    intro: 2,
    parts: {
      v: {
        ch: 'G G G D7 D7 G D7 G',
        mel: '1/.5 1/.5 | 1/1 -5/1 3/.5 3/.5 | 3/1 1/1 1/.5 3/.5 | 5/1 5/1 4/.5 3/.5 | 2/2 2/.5 3/.5 | 4/1 4/1 3/.5 2/.5 | 3/1 1/1 1/.5 3/.5 | 2/1 -5/1 -7/.5 2/.5 | 1/2',
      },
    },
    sing: [
      [
        'v',
        'In a | cav-ern, in a | can-yon, / ex-ca- | va-ting for a | mine, / dwelt a | mi-ner, for-ty= | nin-er, / and his | daugh-ter, Clem-en- | tine.',
      ],
      [
        'v',
        'Oh my | dar-ling, oh my | dar-ling, / oh my | dar-ling Clem-en- | tine, / you are | lost and gone for- | ev-er, / dread-ful | sor-ry, Clem-en- | tine.',
      ],
      [
        'v',
        'Light she | was and like a | fai-ry, / and her | shoes were num-ber | nine; / her-ring | box-es with-out | top-ses, / san-dals | were for Clem-en- | tine.',
      ],
      [
        'v',
        'Oh my | dar-ling, oh my | dar-ling, / oh my | dar-ling Clem-en- | tine, / you are | lost and gone for- | ev-er, / dread-ful | sor-ry, Clem-en- | tine.',
      ],
    ],
  },
  {
    id: 'michael',
    name: 'Michael, Row the Boat Ashore',
    note: 'Slow and easy, with a Hallelujah everyone knows.',
    key: 'D',
    tonic: 62,
    bpm: 98,
    beats: 4,
    pick: 2,
    intro: 2,
    parts: {
      v: {
        ch: 'D D G D D Em D/A7 D',
        mel: '1/1 3/1 | 5/1.5 3/.5 5/1 6/1 | 5/2 3/1 5/1 | 6/4 | 5/2 3/1 5/1 | 5/1.5 3/.5 4/1 3/1 | 2/2 1/1 2/1 | 3/2 2/2 | 1/2',
      },
    },
    sing: [
      [
        'v',
        'Mi-chael, | row the boat a- | shore, / Hal-le- | lu- | jah. / Mi-chael, | row the boat a- | shore, / Hal-le- | lu-_ | jah.',
      ],
      [
        'v',
        'Sis-ter, | help to trim the | sail, / Hal-le- | lu- | jah. / Sis-ter, | help to trim the | sail, / Hal-le- | lu-_ | jah.',
      ],
      [
        'v',
        'Jor-dan | stream is wide and | deep, / Hal-le- | lu- | jah. / Jor-dan | stream is wide and | deep, / Hal-le- | lu-_ | jah.',
      ],
      [
        'v',
        'Mi-chael, | row the boat a- | shore, / Hal-le- | lu- | jah. / Mi-chael, | row the boat a- | shore, / Hal-le- | lu-_ | jah.',
      ],
    ],
  },
  {
    id: 'mountain',
    name: "She'll Be Coming 'Round the Mountain",
    note: 'Fast and silly. Clap on it.',
    key: 'G',
    tonic: 67,
    bpm: 176,
    beats: 4,
    pick: 1,
    intro: 2,
    parts: {
      v: {
        ch: 'G G G G G G D7 D7 G G7 C C D7 D7 G G',
        mel: '-5/.5 -6/.5 | 1/1 1/1 1/1 1/1 | -6/1 -5/1 -3/1 -5/1 | 1/4 | 0/3 1/.5 2/.5 | 3/1 3/1 3/1 3/1 | 5/1 3/1 2/1 1/1 | 2/4 | 0/3 5/.5 4/.5 | 3/1 3/1 3/1 3/1 | 2/1 1/2 1/.5 1/.5 | -6/1 -6/1 -6/1 -6/1 | 2/1 1/2 -7/.5 -6/.5 | -5/1 -5/1 -5/1 -5/1 | -7/1 -7/1 -6/1 -7/1 | 1/4 | 0/3',
      },
    },
    sing: [
      [
        'v',
        "She'll be | com-in' 'round the | moun-tain when she | comes. | / She'll be | com-in' 'round the | moun-tain when she | comes. | / She'll be | com-in' 'round the | moun-tain, / she'll be | com-in' 'round the | moun-tain, / she'll be | com-in' 'round the | moun-tain when she | comes. |",
      ],
      [
        'v',
        "She'll be | driv-in' six white | hors-es when she | comes. | / She'll be | driv-in' six white | hors-es when she | comes. | / She'll be | driv-in' six white | hors-es, / she'll be | driv-in' six white | hors-es, / she'll be | driv-in' six white | hors-es when she | comes. |",
      ],
      [
        'v',
        "Oh, we'll | all go out to | meet her when she | comes. | / Oh, we'll | all go out to | meet her when she | comes. | / Oh, we'll | all go out to | meet her, / yes, we'll | all go out to | meet her, / yes, we'll | all go out to | meet her when she | comes. |",
      ],
    ],
  },
  {
    id: 'saints',
    name: 'When the Saints Go Marching In',
    note: 'Loud is good.',
    key: 'D',
    tonic: 62,
    bpm: 172,
    beats: 4,
    pick: 3,
    intro: 2,
    parts: {
      v: {
        ch: 'D D D D D D A7 A7 D D7 G G D A7 D D',
        mel: '1/1 3/1 4/1 | 5/4 | 0/1 1/1 3/1 4/1 | 5/4 | 0/1 1/1 3/1 4/1 | 5/2 3/2 | 1/2 3/2 | 2/4 | 0/1 3/1 3/1 2/1 | 1/3 1/1 | 3/2 5/1 5/1 | 5/1 4/3 | 0/2 3/1 4/1 | 5/2 3/2 | 1/2 2/2 | 1/4 | 0/1',
      },
    },
    sing: [
      [
        'v',
        'Oh, when the | saints | go march-ing | in, | / oh, when the | saints go | march-ing | in, | / oh Lord, I | want to | be in that | num-ber | / when the | saints go | march-ing | in. |',
      ],
      [
        'v',
        'Oh, when the | sun | re-fuse to | shine, | / oh, when the | sun re- | fuse to | shine, | / oh Lord, I | want to | be in that | num-ber | / when the | sun re- | fuse to | shine. |',
      ],
      [
        'v',
        'Oh, when the | stars | fall from the | sky, | / oh, when the | stars fall | from the | sky, | / oh Lord, I | want to | be in that | num-ber | / when the | stars fall | from the | sky. |',
      ],
    ],
  },
  {
    id: 'redriver',
    name: 'Red River Valley',
    note: 'For when the fire burns low.',
    key: 'G',
    tonic: 67,
    bpm: 100,
    beats: 4,
    pick: 1,
    intro: 1,
    parts: {
      v: {
        ch: 'G G G D7 G C D7 G',
        mel: '-5/.5 1/.5 | 3/1 3/.75 2/.25 1/1 2/.75 1/.25 | -6/.5 1/2.5 -5/.5 1/.5 | 3/1 1/.5 3/.5 5/1 4/.5 3/.5 | 2/3 5/.5 4/.5 | 3/1 3/.5 2/.5 1/1 2/.5 3/.5 | 5/.5 4/2.5 -6/.5 -6/.5 | -5/1 -7/.5 1/.5 2/1 3/.5 2/.5 | 1/3',
      },
    },
    sing: [
      [
        'v',
        'From this | val-ley they say you are | go-ing, / we will | miss your bright eyes and sweet | smile, / for they | say you are tak-ing the | sun-shine / that has | bright-ened our path-way a- | while.',
      ],
      [
        'v',
        'Come and | sit by my side if you | love me, / do not | hast-en to bid me a- | dieu, / but re- | mem-ber the Red Riv-er | Val-ley / and the | cow-boy who loved you so | true.',
      ],
      [
        'v',
        "Won't you | think of the val-ley you're | leav-ing? / Oh, how | lone-ly, how sad it will | be. / Oh, _ | think of the fond heart you're | break-ing, / and the | grief you are caus-ing to | me.",
      ],
      [
        'v',
        'Come and | sit by my side if you | love me, / do not | hast-en to bid me a- | dieu, / but re- | mem-ber the Red Riv-er | Val-ley / and the | cow-boy who loved you so | true.',
      ],
    ],
  },
  {
    id: 'susanna',
    name: 'Oh! Susanna',
    note: 'The banjo one.',
    key: 'D',
    tonic: 62,
    bpm: 104,
    beats: 4,
    pick: 0.5,
    intro: 1,
    parts: {
      v: {
        ch: 'D D/A7 D A7/D D D/A7 D A7/D',
        mel: '1/.25 2/.25 | 3/.5 5/.5 5/.75 6/.25 5/.5 3/.5 1/.75 2/.25 | 3/.5 3/.5 2/.5 1/.5 2/1.5 1/.25 2/.25 | 3/.5 5/.5 5/.75 6/.25 5/.5 3/.5 1/.75 2/.25 | 3/.5 3/.5 2/.5 2/.5 1/1.5 1/.25 2/.25 | 3/.5 5/.5 5/.75 6/.25 5/.5 3/.5 1/.75 2/.25 | 3/.5 3/.5 2/.5 1/.5 2/1.5 1/.25 2/.25 | 3/.5 5/.5 5/.75 6/.25 5/.5 3/.5 1/.75 2/.25 | 3/.5 3/.5 2/.5 2/.5 1/2',
      },
      c: {
        ch: 'G D/A7 D A7/D',
        pick: 0,
        mel: '4/1 4/1 6/.5 6/1 6/.5 | 5/.5 5/.5 3/.5 1/.5 2/1.5 1/.25 2/.25 | 3/.5 5/.5 5/.75 6/.25 5/.5 3/.5 1/.75 2/.25 | 3/.5 3/.5 2/.5 2/.5 1/1.5',
      },
    },
    sing: [
      [
        'v',
        "Oh, I | come from Al-a-ba-ma / with my | ban-jo on my knee, / and I'm | goin' to Lou'-si-an-a, / my true | love_ for to see. / It _ | rained all night the day I left, / the | weath-er it was dry; / the _ | sun so hot I froze to death, / Su- | san-na, don't you cry.",
      ],
      [
        'c',
        "Oh, Su-san-na, / oh | don't you cry for me, / for I | come from Al-a-ba-ma / with my | ban-jo on my knee.",
      ],
      [
        'v',
        "I _ | had a dream the oth-er night, / when | ev-ery-thing was still; / I _ | thought I saw Su-san-na dear, / a= | com-in' down the hill. / The _ | buck-wheat cake was in her mouth, / the | tear was in her eye; / says _ | I, I'm com-in' from the South, / Su- | san-na, don't you cry.",
      ],
      [
        'c',
        "Oh, Su-san-na, / oh | don't you cry for me, / for I | come from Al-a-ba-ma / with my | ban-jo on my knee.",
      ],
    ],
  },
  {
    id: 'range',
    name: 'Home on the Range',
    note: 'Wide open and slow.',
    key: 'G',
    tonic: 67,
    bpm: 126,
    beats: 3,
    pick: 1,
    intro: 2,
    parts: {
      v: {
        ch: 'G G C C G A7 D D7 G G7 C C G D7 G G',
        mel: '-5/1 | -5/1 1/1 2/1 | 3/2 1/.5 -7/.5 | -6/1 4/1 4/1 | 4/2 4/.5 4/.5 | 5/1 1/1 1/1 | 1/1 -7/1 1/1 | 2/3 | 0/2 -5/1 | -5/1 1/1 2/1 | 3/2 1/.5 -7/.5 | -6/1 4/1 4/1 | 4/2 4/.5 4/.5 | 3/1 2/1 1/1 | -7/1 1/1 2/1 | 1/3 | 0/3',
      },
      c: {
        ch: 'G D G G Em A7 D D7 G G7 C C G D7 G G',
        pick: 0,
        mel: '5/3 | 4/1 3/1 2/1 | 3/3 | 0/2 1/.5 1/.5 | 1/1 1/1 1/1 | 1/1 -7/1 1/1 | 2/3 | 0/2 -5/1 | -5/1 1/1 2/1 | 3/2 1/.5 -7/.5 | -6/1 4/1 4/1 | 4/2 4/.5 4/.5 | 3/1 2/1 1/1 | -7/1 1/1 2/1 | 1/3 | 0/3',
      },
    },
    sing: [
      [
        'v',
        'Oh, | give me a | home where the | buf-fa-lo | roam, / where the | deer and the | an-te-lope | play, | / where | sel-dom is | heard a dis- | cour-ag-ing | word / and the | skies are not | cloud-y all | day. |',
      ],
      [
        'c',
        'Home, | home on the | range, | / where the | deer and the | an-te-lope | play, | / where | sel-dom is | heard a dis- | cour-ag-ing | word / and the | skies are not | cloud-y all | day. |',
      ],
    ],
  },
  {
    id: 'grace',
    name: 'Amazing Grace',
    note: 'Sing it quietly. It carries over the lake.',
    key: 'G',
    tonic: 67,
    bpm: 88,
    beats: 3,
    pick: 1,
    intro: 2,
    parts: {
      v: {
        ch: 'G G7 C G G G D D7 G G7 C G Em D7 G G',
        mel: '-5/1 | 1/2 3/.5 1/.5 | 3/2 2/1 | 1/2 -6/1 | -5/2 -5/1 | 1/2 3/.5 1/.5 | 3/2 2/1 | 5/3 | 0/2 3/1 | 5/1.5 3/.5 5/.5 3/.5 | 1/2 -5/1 | -6/1.5 1/.5 1/.5 -6/.5 | -5/2 -5/1 | 1/2 3/.5 1/.5 | 3/2 2/1 | 1/3 | 0/2',
      },
    },
    sing: [
      [
        'v',
        'A- | ma-zing_ | grace, how | sweet the | sound / that | saved a_ | wretch like | me. | / I | once_ was_ | lost, but | now_ am_ | found, / was | blind, but_ | now I | see. |',
      ],
      [
        'v',
        "'Twas | grace that_ | taught my | heart to | fear, / and | grace my_ | fears re- | lieved. | / How | pre-_cious_ | did that | grace_ ap-_ | pear / the | hour I_ | first be- | lieved. |",
      ],
      [
        'v',
        "Through | man-y_ | dan-gers, | toils and | snares, / I | have al-_ | read-y | come. | / 'Tis | grace_ hath_ | brought me | safe_ thus_ | far, / and | grace will_ | lead me | home. |",
      ],
    ],
  },
];

const STEP = [0, 2, 4, 5, 7, 9, 11];
/** scale step to semitones above the home note */
export const semi = s => {
  const low = s < 0,
    n = Math.abs(s);
  return low ? STEP[n - 1] - 12 : STEP[(n - 1) % 7] + 12 * Math.floor((n - 1) / 7);
};

/** Splits "moun-tain, she'll be_" into sung pieces: [{s:'moun', j:true}, {s:'tain,'}, ..., {s:'', hold:true}] */
function syllables(bar) {
  const out = [],
    hold = () => {
      const l = out.findLast(x => x);
      out.push({ s: '', hold: true, j: l?.j });
      if (l) l.j = true;
    };
  for (const w of bar.trim().split(/\s+/).filter(Boolean)) {
    if (w === '_') {
      hold();
      continue;
    }
    if (w === '/') {
      out.push(null);
      continue;
    }
    const m = w.match(/[^-_=]+[-=]?|_/g) || [];
    for (const p of m)
      p === '_'
        ? hold()
        : out.push(
            p.endsWith('-')
              ? { s: p.slice(0, -1), j: true }
              : p.endsWith('=')
                ? { s: p.slice(0, -1) + '-', j: true }
                : { s: p },
          );
  }
  return out;
}

const cache = new Map();
/** Lays a song out on a line of beats. Beat 0 is the first beat of the intro. */
export function layout(id) {
  if (cache.has(id)) return cache.get(id);
  const S = SONGS.find(s => s.id === id);
  if (!S) return null;
  const bars = [],
    mel = [],
    lines = [];
  let beat = 0;
  const add = c => {
    bars.push({ b: beat, ch: c.split('/') });
    beat += S.beats;
  };
  for (let i = 0; i < S.intro + (S.pick > S.beats - 1 ? 1 : 0); i++) add(S.parts[S.sing[0][0]].ch.split(' ')[0]);
  for (const [k, words] of S.sing) {
    const P = S.parts[k],
      pick = P.pick ?? S.pick,
      M = P.mel.split('|'),
      W = words.split('|'),
      start = beat;
    let t = beat - pick,
      wi = 0,
      cur = [],
      br = false;
    M.forEach((m, bi) => {
      const notes = m
          .trim()
          .split(/\s+/)
          .map(x => {
            const [a, d] = x.split('/');
            return [+a, +d];
          }),
        sung = notes.filter(n => n[0]).length,
        syl = [];
      let si = 0;
      for (const y of sung ? syllables(W[wi++] || '') : []) {
        if (y) {
          syl.push(br ? { ...y, br } : y);
          br = false;
        } else br = true;
      }
      if (sung && syl.length !== sung)
        throw new Error(`${id} ${k} bar ${bi}: ${sung} notes but ${syl.length} syllables "${W[wi - 1]}"`);
      for (const [n, d] of notes) {
        if (n) {
          const y = syl[si++];
          mel.push({ b: t, d, n: S.tonic + semi(n) });
          cur.push({ b: t, d, ...y });
        }
        t += d;
      }
      if (bi && Math.abs((t - start) % S.beats) > 1e-6 && bi < M.length - 1)
        throw new Error(`${id} ${k} bar ${bi} is ${(t - start) % S.beats} beats off`);
    });
    for (const c of P.ch.split(' ')) add(c);
    let line = [];
    const flush = () => {
      if (line.length) lines.push({ b: line[0].b, e: line[line.length - 1].b + line[line.length - 1].d, w: line });
      line = [];
    };
    for (const y of cur) {
      if (y.br) flush();
      line.push(y);
    }
    flush();
  }
  const end = beat,
    r = {
      ...S,
      bars,
      mel,
      lines,
      end,
      len: Math.round(((end + 3) * 60000) / S.bpm),
      at: b => bars[Math.max(0, Math.min(bars.length - 1, Math.floor(b / S.beats)))],
      chord(b) {
        const x = this.at(b + 1e-6);
        return x.ch[Math.min(x.ch.length - 1, Math.max(0, Math.floor((b + 1e-6 - x.b) / (S.beats / x.ch.length))))];
      },
    };
  cache.set(id, r);
  return r;
}
