// How the AI talks. It takes this very seriously.

// Most things just need "a" or "an" in front. These don't work that way.
const SAID_DIFFERENTLY = {
  'broccoli': 'broccoli',
  'eyeglasses': 'a pair of glasses',
  'scissors': 'a pair of scissors',
  'stairs': 'a set of stairs',
  'The Mona Lisa': 'the Mona Lisa',
  'underwear': 'underwear',
  'yoga': 'yoga',
};

export function nameOf(thing) {
  return SAID_DIFFERENTLY[thing] ?? `${/^[aeiou]/.test(thing) ? 'an' : 'a'} ${thing}`;
}

export function percent(sure) {
  if (sure > 0.99) return 'more than 99%';
  if (sure < 0.01) return 'less than 1%';
  return `${Math.round(sure * 100)}%`;
}

export function place(number) {
  const ending = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
  return number + ending[new Intl.PluralRules('en', { type: 'ordinal' }).select(number)];
}

// What it says when it has made up its mind. "guesses" is the list from the AI, best first.
export function verdict(animal, guesses) {
  const [best] = guesses;
  const came = guesses.findIndex(({ thing }) => thing === animal) + 1;
  const sure = `It’s ${percent(best.sure)} sure`;
  const it = nameOf(animal);
  const capital = it[0].toUpperCase() + it.slice(1);
  const details = {
    1: best.sure > 0.6 ? `${sure}, and it’s right. You two are good at this.` : `${sure}, but it’s right. ${capital} is ${it}.`,
    2: `${sure}. ${capital} came second. So close.`,
  };
  return {
    says: nameOf(best.thing),
    right: came === 1,
    detail: details[came] ?? `${sure}. ${capital} came ${place(came)}, right after ${nameOf(guesses[came - 2].thing)}.`,
    // The bottom line of the museum label, where it would normally say "Oil on canvas".
    madeOf: `Finger on glass, ${percent(guesses[came - 1].sure)} ${animal}`,
  };
}

// The message that goes out with your half.
export function invite(animal) {
  return `I drew half of ${nameOf(animal)}. Draw the other half. No peeking!`;
}

// The message that goes back with the finished drawing. It doesn't give away what the AI said,
// because your friend should see that for themselves.
export function sendBack(animal) {
  return `We drew ${nameOf(animal)}. See what the AI makes of it.`;
}

// The answer is written as big as it can be. This says how many letters have to fit side by side:
// all of them if it's short, or the longer of two rows if it isn't.
export function widestRow(text) {
  if (text.length <= 14) return text.length;
  const breaks = [...text.matchAll(/ /g)].map(({ index }) => Math.max(index, text.length - index - 1));
  return Math.min(...breaks);
}
