import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bends, firstPart, join, simplify, tidyHalf, PAPER } from '../web/app/ink.js';

test('a straight line only needs its two ends', () => {
  const line = [[0, 0], [10, 10], [20, 20], [30, 30]];
  assert.deepEqual(simplify(line, 1), [[0, 0], [30, 30]]);
});

test('a corner is kept', () => {
  const corner = [[0, 0], [25, 0], [50, 0], [50, 25], [50, 50]];
  assert.deepEqual(simplify(corner, 1), [[0, 0], [50, 0], [50, 50]]);
});

test('a small wobble goes, a big one stays', () => {
  assert.deepEqual(simplify([[0, 0], [10, 1], [20, 0]], 2), [[0, 0], [20, 0]]);
  assert.deepEqual(simplify([[0, 0], [10, 8], [20, 0]], 2), [[0, 0], [10, 8], [20, 0]]);
});

test('a loop that ends where it started keeps its shape', () => {
  const loop = [[0, 0], [40, 0], [40, 40], [0, 40], [0, 0]];
  assert.deepEqual(simplify(loop, 1), loop);
});

test('tidying gives whole numbers', () => {
  assert.deepEqual(tidyHalf([[[10.2, 10.6], [55.5, 100.1], [90, 20.49]]]), [[[10, 11], [56, 100], [90, 20]]]);
});

test('a line that leaves the paper and comes back is cut there', () => {
  // Goes over the fold at the horse's back, and comes back at the belly.
  const line = [[100, 80], [PAPER.wide + 50, 80], [PAPER.wide + 50, 160], [100, 160]];
  assert.deepEqual(tidyHalf([line]), [[[100, 80], [PAPER.wide, 80]], [[PAPER.wide, 160], [100, 160]]]);
});

test('a line that crosses a corner of the paper keeps the bit on the paper', () => {
  assert.deepEqual(tidyHalf([[[-10, 20], [20, -10]]]), [[[0, 10], [10, 0]]]);
});

test('ink that never touches the paper is gone', () => {
  assert.deepEqual(tidyHalf([[[-50, 10], [-20, 90]], [[300, 300]]]), []);
});

test('a tap becomes a dot', () => {
  assert.deepEqual(tidyHalf([[[20.2, 30.1]]]), [[[20, 30]]]);
  assert.deepEqual(tidyHalf([[[20.2, 30.1], [20.3, 30.2]]]), [[[20, 30]]]);
});

test('empty lines are dropped', () => {
  assert.deepEqual(tidyHalf([[], [[5, 5], [60, 60]]]), [[[5, 5], [60, 60]]]);
  assert.deepEqual(tidyHalf([]), []);
});

test('joining puts the right half next to the left one', () => {
  assert.deepEqual(join([[[10, 20], [192, 30]]], [[[0, 30], [50, 60]]]),
    [[[10, 20], [192, 30]], [[192, 30], [242, 60]]]);
});

test('drawing it again bit by bit follows the order you drew in', () => {
  const lines = [[[0, 0], [100, 0]], [[0, 50], [0, 150]]];
  assert.deepEqual(firstPart(lines, 0), []);
  assert.deepEqual(firstPart(lines, 0.25), [[[0, 0], [50, 0]]]);
  assert.deepEqual(firstPart(lines, 0.75), [[[0, 0], [100, 0]], [[0, 50], [0, 100]]]);
  assert.deepEqual(firstPart(lines, 1), lines);
});

test('dots show up too when a drawing is drawn again', () => {
  const lines = [[[5, 5]], [[0, 0], [100, 0]], [[7, 7]]];
  assert.deepEqual(firstPart(lines, 0.5), [[[5, 5]], [[0, 0], [50, 0]]]);
  assert.deepEqual(firstPart(lines, 1), lines);
  assert.deepEqual(firstPart([[[5, 5]]], 1), [[[5, 5]]]);
});

test('a straight line stays straight when it is drawn', () => {
  const [bend] = bends([[0, 0], [30, 0]]);
  assert.deepEqual(bend, [10, 0, 20, 0, 30, 0]);
});

test('a gentle turn becomes a curve', () => {
  const [first] = bends([[0, 0], [30, 0], [60, 10]]);
  // The line arrives at the middle point already turning a little.
  assert.ok(first[3] < 0 && first[3] > -5, `${first}`);
});

test('a sharp corner, like the tip of an ear, stays sharp', () => {
  const [up, down] = bends([[0, 60], [20, 0], [40, 60]]);
  assert.deepEqual(up.map(Math.round), [7, 40, 13, 20, 20, 0]);
  assert.deepEqual(down.map(Math.round), [27, 20, 33, 40, 40, 60]);
});
