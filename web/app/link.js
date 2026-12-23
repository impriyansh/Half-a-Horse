// Puts a drawing inside a link and gets it back out. This is why the game needs no server:
// the link IS the drawing. It all sits after the # sign, and browsers never send that part
// to the website. The only way to see a drawing is to have its link.
//
// A link with one half looks like   #horse.left.<drawing>.<check>
// A link with both halves is        #horse.both.<left drawing>.<right drawing>.<check>

import { ANIMALS } from './animals.js';
import { PAPER, tidyHalf } from './ink.js';

// 64 characters that chat apps never change or cut. Each one can hold a number from 0 to 63.
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// One half can use this many characters. An Instagram message is said to hold 1,000, and the last
// message of a game needs room for two halves, the address of the page and a short sentence.
export const HALF_LIMIT = 440;

const FAR = 31;           // the biggest step that fits in one character
const JUMP = 63;          // this number means: a big step, so here comes a full position
const ROWS = PAPER.tall + 1;

const letter = (number) => LETTERS[number];
const position = ([x, y]) => {
  const spot = x * ROWS + y;
  return letter(spot >> 12) + letter((spot >> 6) & 63) + letter(spot & 63);
};

// Each line is written as: how many more points follow, where it starts, then the steps.
function packLine(line) {
  let text = letter(line.length - 1) + position(line[0]);
  for (let i = 1; i < line.length; i++) {
    const right = line[i][0] - line[i - 1][0];
    const down = line[i][1] - line[i - 1][1];
    const small = Math.abs(right) <= FAR && Math.abs(down) <= FAR;
    text += small ? letter(right + FAR) + letter(down + FAR) : letter(JUMP) + position(line[i]);
  }
  return text;
}

export function packHalf(lines) {
  let text = '';
  for (const line of lines) {
    // One character can only count to 63, so a longer line is cut in pieces that touch.
    for (let start = 0; start === 0 || start < line.length - 1; start += 63) {
      text += packLine(line.slice(start, start + 64));
    }
  }
  return text;
}

// Gives back the lines, or null if the text makes no sense. Anybody can type anything
// into a link, so nothing in here is trusted until it has been checked.
export function unpackHalf(text) {
  if (!text || text.length > HALF_LIMIT) return null;
  const numbers = Array.from(text, (character) => LETTERS.indexOf(character));
  if (numbers.includes(-1)) return null;
  let at = 0;
  const readPosition = () => {
    const spot = numbers[at] * 4096 + numbers[at + 1] * 64 + numbers[at + 2];
    at += 3;
    return [Math.floor(spot / ROWS), spot % ROWS];
  };
  const lines = [];
  while (at < numbers.length) {
    let more = numbers[at++];
    const line = [readPosition()];
    while (more-- > 0) {
      const [x, y] = line.at(-1);
      if (numbers[at] === JUMP) {
        at += 1;
        line.push(readPosition());
      } else {
        line.push([x + numbers[at] - FAR, y + numbers[at + 1] - FAR]);
        at += 2;
      }
    }
    lines.push(line);
  }
  // Running past the end gives points that aren't numbers, and those fail this check too.
  const onPaper = ([x, y]) => x >= 0 && x <= PAPER.wide && y >= 0 && y <= PAPER.tall;
  return at === numbers.length && lines.flat().every(onPaper) ? lines : null;
}

// Tidy a drawing until it fits in the link. Most drawings fit straight away.
// Gives back null when there is simply too much ink.
export function fitHalf(lines) {
  for (const tolerance of [1.5, 2, 2.7, 3.6, 4.8]) {
    const tidy = tidyHalf(lines, tolerance);
    if (packHalf(tidy).length <= HALF_LIMIT) return tidy;
  }
  return null;
}

// Three characters worked out from all the others. If a link gets cut off or changed
// on the way, they no longer match, and we can say so instead of showing a mess.
export function checkLetters(text) {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) {
    sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  }
  return ((sum >>> 0) % 46656).toString(36).padStart(3, '0');
}

// Which halves are in a link, and in what order.
const INSIDE = { left: ['left'], right: ['right'], both: ['left', 'right'] };

export function makeHash({ animal, left, right }) {
  const which = left && right ? 'both' : left ? 'left' : 'right';
  const text = [animal, which, ...[left, right].filter(Boolean).map(packHalf)].join('.');
  return `#${text}.${checkLetters(text)}`;
}

// Gives back { animal, left, right } with only the halves the link holds.
// null means there was no drawing in the link. 'broken' means there was, but it got damaged.
export function readHash(hash) {
  // Some apps stick their own bits on the end of a link, like ?fbclid=123.
  // Our own part stops at the first character we never use.
  const text = hash.replace(/^#/, '').replace(/[^\w.-].*$/s, '');
  // Our links start with a letter. Anything else was put there by another app.
  if (!/^[a-z]/i.test(text)) return null;

  const parts = text.split('.');
  while (!parts.at(-1)) parts.pop(); // a link at the end of a sentence can have a dot too many
  const check = parts.pop();
  const [animal, which, ...halves] = parts;
  if (check !== checkLetters(parts.join('.'))) return 'broken';
  if (!Object.hasOwn(ANIMALS, animal) || !Object.hasOwn(INSIDE, which)) return 'broken';
  const names = INSIDE[which];
  if (names.length !== halves.length) return 'broken';

  const drawing = { animal };
  for (const [i, name] of names.entries()) {
    drawing[name] = unpackHalf(halves[i]);
    if (!drawing[name]) return 'broken';
  }
  return drawing;
}
