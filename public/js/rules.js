// The rules of the camp. Shared by the browser and the server so both always agree.
import { clamp, smooth } from './math.js';

export const HOLD = ['', 'guitar', 'banjo', 'drum', 'harmonica', 'stick', 'log', 'axe', 'torch', 'mug'];
export const INSTRUMENTS = ['guitar', 'banjo', 'drum', 'harmonica'];
export const EMOTES = [
  'wave',
  'wave2',
  'cheer',
  'cheer2',
  'clap',
  'laugh',
  'chuckle',
  'shrug',
  'dance1',
  'dance2',
  'dance3',
  'stretch',
  'yawn',
  'drink',
  'look',
  'look2',
  'scratch',
];
export const MODES = ['stand', 'sit', 'crouch', 'down'];
export const MAX_PEOPLE = 24;
export const LOG_KINDS = ['split0', 'split1', 'split2', 'round0', 'round1'];

// ---- the fire. A log takes a moment to catch, burns for a few minutes, then falls to coals.
export const LOG_LIFE = 760, // seconds. One log every five minutes keeps a good fire
  MAX_LOGS = 8,
  PILE_START = 14,
  PILE_MAX = 26;
export const burnt = (g, now) => clamp((now - g.t) / 1000 / g.l);
export const heatOf = b => smooth(0, 0.045, b) * smooth(1, 0.7, b);
export const fireLevel = (logs, now) =>
  clamp(0.15 + 0.31 * logs.reduce((a, g) => a + heatOf(burnt(g, now)), 0), 0, 1.5);

// ---- marshmallows. 0 raw, .45-.8 golden, over 1 it is on fire
export const toastWord = t =>
  t > 1.02 ? 'burnt' : t > 0.84 ? 'dark' : t > 0.42 ? 'golden' : t > 0.16 ? 'warm' : 'cold';

// ---- the bear
export const BEAR = { gone: 0, prowl: 1, watch: 2, stalk: 3, charge: 4, raid: 5, eat: 6, flee: 7, sniff: 8 };
/** the bear will not cross this ring while the fire is up */
export const fireRing = level => (level < 0.3 ? 0 : 2.6 + 2.6 * Math.min(1, level));
export const cleanName = s =>
  [
    ...String(s ?? '')
      // control characters, and everything that shows as nothing at all: nobody listens in without a name
      .replace(
        /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb<>]|[\u{e0000}-\u{e0fff}]/gu,
        '',
      )
      .replace(/(\p{M}{3})\p{M}+/gu, '$1')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, 18)
    .join('')
    .trim() || 'Camper';
export const cleanCamp = s =>
  String(s ?? '')
    .normalize('NFC')
    .toLowerCase()
    // other alphabets spelled out in ours, or every camp named in Cyrillic would be the public one
    .replace(/[^\x00-\x7f]/g, c => c.charCodeAt(0).toString(36))
    .replace(/[^a-z0-9-]+/g, '-')
    .slice(0, 32) // before the dashes go, so that cleaning a clean name changes nothing
    .replace(/^-+|-+$/g, '') || 'main';
