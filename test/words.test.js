import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { invite, nameOf, percent, place, sendBack, verdict, widestRow } from '../web/app/words.js';
import { ANIMALS } from '../web/app/animals.js';
import { HALF_LIMIT } from '../web/app/link.js';

const { things } = JSON.parse(readFileSync(new URL('../web/app/ai.json', import.meta.url)));

test('things get the right little word in front', () => {
  assert.equal(nameOf('horse'), 'a horse');
  assert.equal(nameOf('owl'), 'an owl');
  assert.equal(nameOf('umbrella'), 'an umbrella');
  assert.equal(nameOf('hot dog'), 'a hot dog');
});

test('things that break the rule are written the way people say them', () => {
  assert.equal(nameOf('scissors'), 'a pair of scissors');
  assert.equal(nameOf('The Mona Lisa'), 'the Mona Lisa');
  assert.equal(nameOf('yoga'), 'yoga');
  assert.equal(nameOf('underwear'), 'underwear');
});

test('nothing the AI knows comes out as nonsense', () => {
  for (const thing of things) {
    assert.doesNotMatch(nameOf(thing), /^a [aeiou]|^an [^aeiou]|undefined/, thing);
    // Words that end in s need special care, because "a stairs" is wrong.
    if (/s$/.test(thing) && !/us$/.test(thing)) assert.doesNotMatch(nameOf(thing), new RegExp(`^an? ${thing}$`), thing);
  }
});

test('chances are shown as whole percentages that never lie', () => {
  assert.equal(percent(0.934), '93%');
  assert.equal(percent(0.9999), 'more than 99%');
  assert.equal(percent(0.002), 'less than 1%');
  assert.equal(percent(0.5), '50%');
});

test('places are written the way people say them', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31, 89].map(place),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '31st', '89th']);
});

const guesses = (...list) => list.map(([thing, sure]) => ({ thing, sure }));

test('a right answer says so', () => {
  const { says, right, detail } = verdict('horse', guesses(['horse', 0.93], ['camel', 0.02]));
  assert.equal(says, 'a horse');
  assert.equal(right, true);
  assert.match(detail, /^It’s 93% sure/);
});

test('a wrong answer says where the real animal came', () => {
  const { says, right, detail } = verdict('horse', guesses(['garden hose', 0.61], ['trombone', 0.2], ['yoga', 0.1], ['horse', 0.09]));
  assert.equal(says, 'a garden hose');
  assert.equal(right, false);
  assert.match(detail, /61% sure/);
  assert.match(detail, /[Hh]orse came 4th/);
});

test('coming second is called close', () => {
  const { detail } = verdict('horse', guesses(['camel', 0.5], ['horse', 0.4]));
  assert.match(detail, /second/);
});

test('short answers go on one row, long ones on two', () => {
  assert.equal(widestRow('a horse.'), 8);
  assert.equal(widestRow('a stethoscope.'), 14);
  assert.equal(widestRow('a washing machine.'), 9);     // a washing / machine.
  assert.equal(widestRow('a pair of scissors.'), 9);    // a pair of / scissors.
});

test('the messages say which animal it is, and the last one keeps the answer a secret', () => {
  assert.equal(invite('owl'), 'I drew half of an owl. Draw the other half. No peeking!');
  assert.equal(sendBack('owl'), 'We drew an owl. See what the AI makes of it.');
});

test('even the longest message fits in one Instagram message', () => {
  const site = 'https://impriyansh.github.io/Half-a-Horse/';
  for (const [id, { name }] of Object.entries(ANIMALS)) {
    const first = `${invite(name)} ${site}#${id}.right..abc`.length + HALF_LIMIT;
    const last = `${sendBack(name)} ${site}#${id}.both...abc`.length + 2 * HALF_LIMIT;
    assert.ok(Math.max(first, last) <= 1000, `${id}: ${first} and ${last} characters`);
  }
});
