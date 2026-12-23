import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from '../web/app/ink.js';
import { paint } from '../web/app/pixels.js';
import { wakeUp } from '../web/app/ai.js';
import { ANIMALS } from '../web/app/animals.js';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const about = JSON.parse(read('../web/app/ai.json'));
const file = read('../web/app/ai.bin');
const ask = wakeUp(about, file.buffer.slice(file.byteOffset, file.byteOffset + file.length));

// Joined halves of real doodles the AI never learned from, with what the AI said about them
// in Python, where it was trained. train/check.py makes this file.
const doodles = JSON.parse(read('doodles.json'));

const SQUARE = [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]];
const total = (picture) => picture.reduce((sum, ink) => sum + ink, 0);

test('no ink gives an empty picture', () => {
  const picture = paint([], 40);
  assert.equal(picture.length, 1600);
  assert.equal(total(picture), 0);
});

test('the picture is the same wherever you drew, and however big', () => {
  const moved = SQUARE.map((line) => line.map(([x, y]) => [x * 2 + 50, y * 2 + 31]));
  const [a, b] = [paint(SQUARE, 40), paint(moved, 40)];
  a.forEach((ink, i) => assert.ok(Math.abs(ink - b[i]) < 1e-5));
});

test('a square is painted along its edges, with two empty pixels around it', () => {
  const picture = paint(SQUARE, 40);
  const at = (x, y) => picture[y * 40 + x];
  assert.equal(at(20, 20), 0);           // the middle is empty
  assert.equal(at(0, 20), 0);            // so is the edge of the picture
  assert.ok(at(2, 20) > 0.7);            // the left side
  assert.ok(at(37, 20) > 0.7);           // the right side
  assert.equal(at(20, 2), at(2, 20));    // the top looks like the left side
});

test('one tap is a dot in the middle', () => {
  const picture = paint([[[70, 30]]], 40);
  assert.ok(picture[20 * 40 + 20] > 0);
  assert.equal(picture[0], 0);
});

test('the AI says the same here as it did in Python', () => {
  for (const { left, right, says, sure } of doodles) {
    const [best] = ask(join(left, right));
    assert.ok(Math.abs(best.sure - sure) < 0.002, `${says}: ${best.sure} here, ${sure} in Python`);
    if (sure > 0.5) assert.equal(best.thing, says);
  }
});

test('the AI recognises most animals from two halves', () => {
  const right = doodles.filter(({ animal, left, right }) => ask(join(left, right))[0].thing === animal);
  const share = right.length / doodles.length;
  assert.ok(share > 0.8, `only ${(share * 100).toFixed()}% were right`);
});

test('the AI gives every thing a chance, best first, and they add up to 100%', () => {
  const guesses = ask(SQUARE);
  assert.equal(guesses.length, about.things.length);
  assert.ok(Math.abs(guesses.reduce((sum, guess) => sum + guess.sure, 0) - 1) < 1e-6);
  guesses.slice(1).forEach((guess, i) => assert.ok(guess.sure <= guesses[i].sure));
});

test('the AI knows every animal people can be asked to draw', () => {
  for (const { name } of Object.values(ANIMALS)) assert.ok(about.things.includes(name), name);
});

test('a file with missing numbers is refused', () => {
  assert.throws(() => wakeUp(about, new ArrayBuffer(1000)), /AI file/);
});
