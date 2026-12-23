// What this phone remembers, so nobody loses a drawing when a page gets closed by accident.
// It all stays in the browser. Some browsers don't allow that, and then the game works without it.
//
// It keeps two lists, newest first: the drawings you didn't finish, and the halves you did. Both are
// written like the end of a link. Next to each one it says which page you drew it on: the end of the
// link you had open, or nothing if you started the game yourself. That way two games never get mixed
// up, even when two friends both send you half a horse.

import { makeHash, readHash } from './link.js';

const NAME = 'half-a-horse';
const MOST = 20;

function look() {
  let found;
  try { found = JSON.parse(localStorage.getItem(NAME)); } catch { /* nothing there, or not allowed */ }
  const list = (name) => (Array.isArray(found?.[name]) ? found[name] : []);
  return { drafts: list('drafts'), halves: list('halves') };
}

function keep(name, list) {
  try {
    localStorage.setItem(NAME, JSON.stringify({ ...look(), [name]: list.slice(0, MOST) }));
  } catch { /* never mind */ }
}

const isOf = ({ animal, side }) => ({ half }) => half.startsWith(`#${animal}.${side}.`);

// Turns something it remembered back into a drawing, or null if there's nothing to turn back.
function read(one) {
  const found = one ? readHash(one.half) : null;
  if (!found || found === 'broken') return null;
  return { animal: found.animal, side: found.left ? 'left' : 'right', lines: found.left ?? found.right };
}

// Keeps a drawing you're still working on. When there are no lines, it forgets the drawing.
// "game" says which animal and which side.
export function saveDraft(page, game, lines) {
  const others = look().drafts.filter((one) => one.page !== page || !isOf(game)(one));
  const half = makeHash({ animal: game.animal, [game.side]: lines });
  keep('drafts', lines.length ? [{ page, half }, ...others] : others);
}

// Finds a drawing you didn't finish on this page. Without a game, you get the newest one.
export function findDraft(page, game) {
  const here = look().drafts.filter((one) => one.page === page);
  return read(game ? here.find(isOf(game)) : here[0]);
}

export function rememberHalf(page, half) {
  const others = look().halves.filter((one) => one.page !== page || one.half !== half);
  keep('halves', [{ page, half }, ...others]);
}

export const isMine = (half) => look().halves.some((one) => one.half === half);

// Finds the half you drew on this page. If there isn't one, the last one you drew of that animal will do.
export function findHalf(page, game) {
  const fits = look().halves.filter(isOf(game));
  return read(fits.find((one) => one.page === page) ?? fits[0]);
}
