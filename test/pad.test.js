import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawLines } from '../web/app/pad.js';

// Stands in for a canvas and writes down where the pen goes.
function fakePen() {
  const trips = [];
  const go = (x, y) => trips.push([x, y]);
  return { trips, beginPath() {}, stroke() {}, moveTo: go, lineTo: go, bezierCurveTo: (a, b, c, d, x, y) => go(x, y) };
}

test('a dot is a very short line, because Safari doesn’t draw lines that go nowhere', () => {
  const pen = fakePen();
  drawLines(pen, [[[50, 60]]], 'navy');
  const [from, to] = pen.trips;
  assert.notDeepEqual(from, to);
  assert.ok(Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.1);
});

test('a line goes through all its points', () => {
  const pen = fakePen();
  drawLines(pen, [[[0, 0], [50, 10], [90, 80]]], 'navy');
  assert.deepEqual(pen.trips, [[0, 0], [50, 10], [90, 80]]);
});
