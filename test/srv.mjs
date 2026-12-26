// The real server, plus a way for tests to reach in: each line on stdin is run with the list of camps in hand.
import readline from 'node:readline';
import { camps, visits, END } from '../server/index.js';
import { BEAR } from '../public/js/rules.js';
readline.createInterface({ input: process.stdin }).on('line', l => {
  try {
    new Function('camps', 'camp', 'BEAR', 'visits', 'END', l)(camps, camps.get('main'), BEAR, visits, END);
  } catch (e) {
    console.error('test hook', e);
  }
});
