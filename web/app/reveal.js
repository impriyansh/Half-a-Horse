// The big moment: the halves slide together, the drawing draws itself again, and the AI makes
// up its mind while it watches.

import { drawHalf, COLORS } from './pad.js';
import { firstPart, join } from './ink.js';

const LOOKS = 9;          // how many times the AI looks before it decides
const DRAWING_TIME = 2600; // how long the drawing takes to draw itself, in milliseconds

const wait = (time) => new Promise((done) => { setTimeout(done, time); });
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Shows both halves, or only the first part of them.
export function showHalves(picture, { left, right }, part = 1) {
  const [leftCanvas, rightCanvas] = picture.querySelectorAll('canvas');
  drawHalf(leftCanvas, firstPart(left, part), COLORS.left);
  drawHalf(rightCanvas, firstPart(right, part), COLORS.right);
}

// Plays the whole thing and gives back what the AI thinks in the end. onGuess gets everything it
// thinks along the way. Those guesses are real: it only ever sees what's drawn so far.
// stopped() says whether somebody opened something else in the meantime.
export async function playReveal(picture, halves, ask, { onGuess = () => {}, stopped = () => false } = {}) {
  const look = (part) => ask(join(firstPart(halves.left, part), firstPart(halves.right, part)));
  if (calm()) {
    picture.classList.remove('apart', 'secret');
    showHalves(picture, halves);
    return look(1);
  }

  picture.classList.add('apart');
  picture.classList.remove('secret');
  showHalves(picture, halves, 0);
  await wait(250);
  if (stopped()) return null;
  picture.classList.remove('apart');

  // Let the AI do its thinking now, while the paper slides, so the drawing runs smoothly after.
  const thoughts = [];
  const sliding = wait(700);
  for (let i = 1; i <= LOOKS; i++) {
    thoughts.push(look(i / LOOKS));
    await wait(0);
  }
  await sliding;

  const started = performance.now();
  let looks = 0;
  for (let part = 0; part < 1;) {
    const now = await new Promise(requestAnimationFrame);
    if (stopped()) return null;
    part = Math.min(1, Math.max(0, (now - started) / DRAWING_TIME));
    showHalves(picture, halves, part);
    // It says its last thought out loud only when it's done, so skip that one here.
    if (looks < LOOKS - 1 && part >= (looks + 1) / LOOKS) onGuess(thoughts[looks++][0]);
  }
  await wait(900);
  return stopped() ? null : thoughts.at(-1);
}
