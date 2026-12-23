import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS } from '../web/app/animals.js';
import { PAPER } from '../web/app/ink.js';
import { readHash } from '../web/app/link.js';
import { STRANGERS, strangersHalf } from '../web/app/strangers.js';

test('every animal has a few strangers, and their doodles are good links', () => {
  const count = Object.fromEntries(Object.keys(ANIMALS).map((animal) => [animal, 0]));
  for (const doodle of STRANGERS) {
    const { animal, left, right } = readHash(doodle);
    assert.ok(left && right, doodle);
    count[animal] += 1;
  }
  for (const [animal, number] of Object.entries(count)) assert.ok(number >= 3, `${animal} has ${number}`);
});

test('strangers start their lines near the marks, so their half joins up with yours', () => {
  for (const doodle of STRANGERS) {
    const { animal, left } = readHash(doodle);
    const atFold = left.flat().filter(([x]) => x > PAPER.wide - 3).map(([, y]) => y);
    const [top, bottom] = ANIMALS[animal].fold;
    assert.ok(Math.abs(Math.min(...atFold) - top) < 30, `${animal} starts at ${Math.min(...atFold)}, not ${top}`);
    assert.ok(Math.abs(Math.max(...atFold) - bottom) < 30, `${animal} ends at ${Math.max(...atFold)}, not ${bottom}`);
  }
});

test('you get the half you did not draw', () => {
  const first = readHash(STRANGERS.find((doodle) => doodle.startsWith('#crab.')));
  assert.deepEqual(strangersHalf('crab', 'left', () => 0), first.left);
  assert.deepEqual(strangersHalf('crab', 'right', () => 0), first.right);
});

test('it is not always the same stranger', () => {
  assert.notDeepEqual(strangersHalf('horse', 'right', () => 0), strangersHalf('horse', 'right', () => 0.99));
});
