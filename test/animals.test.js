import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS, anotherAnimal } from '../web/app/animals.js';
import { PAPER } from '../web/app/ink.js';

test('every animal tells both people what to draw', () => {
  for (const [id, animal] of Object.entries(ANIMALS)) {
    assert.match(id, /^[a-z-]+$/, id);
    assert.match(animal.left, /^You get .+\.$/, id);
    assert.match(animal.right, /^You get .+\.$/, id);
  }
});

test('the marks on the fold are on the paper, with room for a body between them', () => {
  for (const [id, { fold: [top, bottom] }] of Object.entries(ANIMALS)) {
    assert.ok(top > 0 && bottom < PAPER.tall, id);
    assert.ok(bottom - top > 40, id);
  }
});

test('there is a horse', () => {
  assert.ok(ANIMALS.horse);
});

test('asking for another animal never gives the one you had', () => {
  for (let i = 0; i < 200; i++) assert.notEqual(anotherAnimal('horse'), 'horse');
});

test('every animal comes up sooner or later', () => {
  const seen = new Set();
  for (let i = 0; i < 25; i++) seen.add(anotherAnimal('horse', () => i / 25));
  assert.equal(seen.size, Object.keys(ANIMALS).length - 1);
});
