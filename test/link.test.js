import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLetters, packHalf, unpackHalf, fitHalf, makeHash, readHash, HALF_LIMIT } from '../web/app/link.js';
import { PAPER } from '../web/app/ink.js';
import { EXAMPLES } from '../web/app/examples.js';

const SMALL = [[[10, 20], [30, 25], [60, 80]], [[100, 200]]];

test('a half comes back out of the link exactly as it went in', () => {
  assert.deepEqual(unpackHalf(packHalf(SMALL)), SMALL);
});

test('every corner of the paper survives the trip', () => {
  const edges = [[[0, 0], [PAPER.wide, PAPER.tall], [PAPER.wide, 0], [0, PAPER.tall], [0, 0]]];
  assert.deepEqual(unpackHalf(packHalf(edges)), edges);
});

test('steps of every size survive the trip', () => {
  for (let step = -PAPER.tall; step <= PAPER.tall; step++) {
    const down = Math.max(0, -step);
    const line = [[[90, down], [90, down + step]]];
    assert.deepEqual(unpackHalf(packHalf(line)), line, `a step of ${step}`);
  }
});

test('a very long line survives, even if it has to be cut in pieces', () => {
  const zigzag = [Array.from({ length: 200 }, (_, i) => [i % 2 ? 20 : 5, i])];
  const back = unpackHalf(packHalf(zigzag));
  // The pieces share their end points, so joining them again gives the same line.
  const joined = back.flatMap((piece, i) => (i ? piece.slice(1) : piece));
  assert.deepEqual(joined, zigzag[0]);
});

test('the link text only uses characters that chat apps leave alone', () => {
  const hash = makeHash({ animal: 'horse', left: SMALL });
  assert.match(hash, /^#[A-Za-z0-9_.-]+$/);
  // Chat apps often leave out a dash or dot at the very end of a link.
  assert.match(hash, /[a-z0-9]$/);
});

test('a link with one half says which half it is', () => {
  assert.deepEqual(readHash(makeHash({ animal: 'horse', left: SMALL })), { animal: 'horse', left: SMALL });
  assert.deepEqual(readHash(makeHash({ animal: 'cat', right: SMALL })), { animal: 'cat', right: SMALL });
});

test('a finished picture carries both halves', () => {
  const other = [[[0, 5], [50, 60]]];
  assert.deepEqual(readHash(makeHash({ animal: 'crab', left: SMALL, right: other })),
    { animal: 'crab', left: SMALL, right: other });
});

test('no hash means a fresh start, not a broken link', () => {
  assert.equal(readHash(''), null);
  assert.equal(readHash('#'), null);
});

test('a link that lost its end is called broken', () => {
  const hash = makeHash({ animal: 'horse', left: SMALL });
  for (let keep = 2; keep < hash.length; keep++) {
    assert.equal(readHash(hash.slice(0, keep)), 'broken', `only ${keep} characters left`);
  }
});

test('a link with one wrong letter is called broken', () => {
  const hash = makeHash({ animal: 'horse', left: SMALL });
  for (let i = 1; i < hash.length; i++) {
    const wrong = hash.slice(0, i) + (hash[i] === 'x' ? 'y' : 'x') + hash.slice(i + 1);
    assert.equal(readHash(wrong), 'broken', `letter ${i} changed`);
  }
});

test('an animal we do not know is called broken', () => {
  assert.equal(readHash(makeHash({ animal: 'toString', left: SMALL })), 'broken');
  assert.equal(readHash(makeHash({ animal: 'wardrobe', left: SMALL })), 'broken');
});

test('words that mean something in JavaScript are not mistaken for halves', () => {
  for (const which of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'middle']) {
    const text = makeHash({ animal: 'horse', left: SMALL }).slice(1).replace('.left.', `.${which}.`);
    // Put the right check letters on it, the way somebody who wants to break the page would.
    const honest = text.split('.').slice(0, -1).join('.');
    assert.equal(readHash(`#${honest}.${checkLetters(honest)}`), 'broken', which);
  }
});

test('junk after a good link is ignored, because some apps add their own', () => {
  const good = makeHash({ animal: 'horse', left: SMALL });
  assert.deepEqual(readHash(good + '?fbclid=abc123'), { animal: 'horse', left: SMALL });
  assert.deepEqual(readHash(good + '&utm_source=chat'), { animal: 'horse', left: SMALL });
  // People put links at the end of a sentence...
  assert.deepEqual(readHash(good + '...'), { animal: 'horse', left: SMALL });
});

test('packed text that points off the paper is refused', () => {
  assert.equal(unpackHalf('!!!!'), null);
  assert.equal(unpackHalf('A'), null);
  assert.equal(unpackHalf('____'), null);
});

test('a half that is longer than any we make is refused, so a strange link can’t freeze the page', () => {
  const dots = Array.from({ length: 200 }, (_, i) => [[i % 190, i]]);
  assert.equal(readHash(makeHash({ animal: 'horse', left: dots })), 'broken');
  const started = performance.now();
  assert.equal(readHash(`#a${'.'.repeat(100_000)}a`), 'broken');
  assert.ok(performance.now() - started < 1000);
});

test('a hash that some other app added is ignored', () => {
  assert.equal(readHash('#_=_'), null);
});

test('an ordinary drawing goes into the link as it is', () => {
  assert.deepEqual(fitHalf([[[10, 20], [30, 25], [60, 80]]]), [[[10, 20], [30, 25], [60, 80]]]);
});

test('a drawing with too much detail is made simpler until it fits', () => {
  // A tight spiral with thousands of points, the way a finger would send them.
  const spiral = Array.from({ length: 4000 }, (_, i) => {
    const turn = i / 40;
    return [96 + turn * 0.9 * Math.cos(turn), 128 + turn * 0.9 * Math.sin(turn)];
  });
  const fitted = fitHalf([spiral]);
  assert.ok(packHalf(fitted).length <= HALF_LIMIT);
  // It still starts in the middle and ends on the outside.
  assert.deepEqual(fitted[0][0], [96, 128]);
  assert.ok(Math.hypot(fitted[0].at(-1)[0] - 96, fitted[0].at(-1)[1] - 128) > 80);
});

test('more ink than any link can hold is refused', () => {
  const dots = Array.from({ length: 500 }, (_, i) => [[i % 190, (i * 7) % 250]]);
  assert.equal(fitHalf(dots), null);
});

test('the examples on the start page are good links', () => {
  assert.ok(EXAMPLES.length > 0);
  for (const example of EXAMPLES) {
    const drawing = readHash(example);
    assert.ok(drawing?.left && drawing.right, example);
  }
});
