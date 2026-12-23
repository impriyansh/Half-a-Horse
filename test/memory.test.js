import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { findDraft, findHalf, isMine, rememberHalf, saveDraft } from '../web/app/memory.js';
import { makeHash } from '../web/app/link.js';

const LINES = [[[10, 20], [30, 25], [60, 80]]];
const OTHER_LINES = [[[90, 90], [100, 200]]];
const link = (animal, side, lines = LINES) => makeHash({ animal, [side]: lines });

// Two friends who both sent you the left half of a horse.
const ANNA = link('horse', 'left');
const BEN = link('horse', 'left', OTHER_LINES);
const RIGHT_HORSE = { animal: 'horse', side: 'right' };
const LEFT_OWL = { animal: 'owl', side: 'left' };
const LEFT_CAT = { animal: 'cat', side: 'left' };

// Stands in for the storage of a browser.
beforeEach(() => {
  const stored = new Map();
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, String(value)); },
  };
});

test('a half you drew on this phone is yours, anything else is not', () => {
  rememberHalf('', link('horse', 'left'));
  assert.ok(isMine(link('horse', 'left')));
  assert.ok(!isMine(link('horse', 'left', OTHER_LINES)));
  assert.ok(!isMine(link('horse', 'right')));
});

test('it still knows older halves after you drew new ones', () => {
  rememberHalf('', link('horse', 'left'));
  rememberHalf('', link('cat', 'left'));
  rememberHalf('', link('crab', 'right'));
  assert.ok(isMine(link('horse', 'left')));
});

test('it does not keep things forever', () => {
  const different = (i) => [[[i, i], [100, 100]]];
  rememberHalf('', link('horse', 'left'));
  saveDraft('', LEFT_OWL, LINES);
  for (let i = 0; i < 50; i++) {
    rememberHalf('', link('cat', 'left', different(i)));
    saveDraft(link('cat', 'left', different(i)), RIGHT_HORSE, LINES);
  }
  assert.ok(!isMine(link('horse', 'left')));
  assert.ok(isMine(link('cat', 'left', different(49))));
  assert.equal(findDraft('', LEFT_OWL), null);
});

test('a friend’s link finds the half you drew for that friend', () => {
  rememberHalf(ANNA, link('horse', 'right'));
  rememberHalf(BEN, link('horse', 'right', OTHER_LINES));
  assert.deepEqual(findHalf(ANNA, RIGHT_HORSE), { ...RIGHT_HORSE, lines: LINES });
  assert.deepEqual(findHalf(BEN, RIGHT_HORSE), { ...RIGHT_HORSE, lines: OTHER_LINES });
});

test('a new friend’s link finds the last half you drew of that animal', () => {
  rememberHalf('', link('horse', 'right'));
  rememberHalf('', link('horse', 'right', OTHER_LINES));
  rememberHalf('', link('cat', 'right'));
  assert.deepEqual(findHalf(ANNA, RIGHT_HORSE).lines, OTHER_LINES);
  assert.equal(findHalf(ANNA, { animal: 'horse', side: 'left' }), null);
  assert.equal(findHalf(ANNA, { animal: 'owl', side: 'right' }), null);
});

test('an unfinished drawing comes back until it is done', () => {
  assert.equal(findDraft(''), null);
  saveDraft('', LEFT_OWL, LINES);
  assert.deepEqual(findDraft(''), { ...LEFT_OWL, lines: LINES });
  saveDraft('', LEFT_OWL, OTHER_LINES);
  assert.deepEqual(findDraft('', LEFT_OWL), { ...LEFT_OWL, lines: OTHER_LINES });
  saveDraft('', LEFT_OWL, []);
  assert.equal(findDraft(''), null);
});

test('unfinished drawings from different games don’t get mixed up', () => {
  saveDraft('', LEFT_OWL, LINES);
  saveDraft(ANNA, RIGHT_HORSE, LINES);
  saveDraft(BEN, RIGHT_HORSE, OTHER_LINES);
  assert.deepEqual(findDraft(ANNA, RIGHT_HORSE).lines, LINES);
  assert.deepEqual(findDraft(BEN, RIGHT_HORSE).lines, OTHER_LINES);
  // Being done with one of them doesn't touch the others.
  saveDraft(BEN, RIGHT_HORSE, []);
  assert.equal(findDraft(BEN, RIGHT_HORSE), null);
  assert.deepEqual(findDraft(ANNA, RIGHT_HORSE).lines, LINES);
  assert.deepEqual(findDraft(''), { ...LEFT_OWL, lines: LINES });
});

test('of all the games you started yourself, the newest one comes back first', () => {
  saveDraft('', LEFT_OWL, LINES);
  saveDraft('', LEFT_CAT, OTHER_LINES);
  assert.equal(findDraft('').animal, 'cat');
  saveDraft('', LEFT_CAT, []);
  assert.equal(findDraft('').animal, 'owl');
});

test('halves and unfinished drawings don’t push each other out', () => {
  rememberHalf('', link('horse', 'left'));
  saveDraft('', LEFT_OWL, LINES);
  assert.ok(isMine(link('horse', 'left')));
  rememberHalf('', link('cat', 'left'));
  assert.ok(findDraft('', LEFT_OWL));
});

test('everything still works in a browser that stores nothing, or stored nonsense', () => {
  const blocked = () => { throw new Error('blocked'); };
  const nonsense = ['nonsense', 'null', '{"halves":7,"drafts":7}', '{"halves":[{"page":"","half":"#horse.left.oops"}],"drafts":[{"page":"","half":"#horse.left.oops"}]}'];
  for (const getItem of [blocked, ...nonsense.map((text) => () => text)]) {
    globalThis.localStorage = { getItem, setItem: blocked };
    const horse = { animal: 'horse', side: 'left' };
    rememberHalf('', link('horse', 'left'));
    saveDraft('', horse, LINES);
    assert.equal(isMine(link('horse', 'left')), false);
    assert.equal(findHalf('', horse), null);
    assert.equal(findDraft(''), null);
    assert.equal(findDraft('', horse), null);
  }
});
