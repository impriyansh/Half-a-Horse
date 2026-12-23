// Puts the game together: which screen you see, and what every button does.

import { ANIMALS, anotherAnimal } from './animals.js';
import { wakeUp } from './ai.js';
import { EXAMPLES } from './examples.js';
import { fitHalf, makeHash, readHash } from './link.js';
import { findDraft, findHalf, isMine, rememberHalf, saveDraft } from './memory.js';
import { COLORS, makePad } from './pad.js';
import { playReveal, showHalves } from './reveal.js';
import { makePicture } from './save.js';
import { strangersHalf } from './strangers.js';
import { invite, nameOf, sendBack, verdict, widestRow } from './words.js';

const $ = (id) => document.getElementById(id);
const wait = (time) => new Promise((done) => { setTimeout(done, time); });
const OTHER_SIDE = { left: 'right', right: 'left' };

// The game you're in. "side" is the half you draw. "mine" is that half once it's finished.
// "theirs" is your friend's half, if it's already here. "from" says how you got to the reveal.
let game = { animal: 'horse', side: 'left', mine: null, theirs: null, from: null };

// ---------- Small helpers ----------

let playing = 0; // goes up with every new screen, so a reveal can tell that it's not wanted any more

function show(screen) {
  playing += 1;
  for (const section of document.querySelectorAll('main > section')) section.hidden = section.id !== screen;
  for (const small of document.querySelectorAll('dialog')) small.close();
  document.body.dataset.screen = screen;
  document.querySelector('meta[name="theme-color"]').content = screen === 'reveal' ? '#161D2E' : '#F6F3EE';
  scrollTo(0, 0);
  // Tells screen readers that there's something new to read.
  document.querySelector(`#${screen} h2:not([hidden] h2)`)?.focus({ preventScroll: true });
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3500);
}

// The AI is only loaded once. If that fails, the next try starts over.
let ai = null;
function loadAI() {
  const get = async (name) => {
    const answer = await fetch(new URL(name, import.meta.url));
    if (!answer.ok) throw new Error(`Could not get ${name}`);
    return answer;
  };
  ai ??= Promise.all([get('ai.json').then((a) => a.json()), get('ai.bin').then((a) => a.arrayBuffer())])
    .then(([about, file]) => wakeUp(about, file))
    .catch((error) => {
      ai = null;
      throw error;
    });
  return ai;
}

// ---------- Sharing links ----------

const linkTo = (hash) => location.origin + location.pathname + hash;

async function copy(link) {
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    // Some apps don't allow that. Try the old way, and leave the link on screen if that fails too.
    $('by-hand').showModal();
    $('link').value = link;
    $('link').select();
    if (!document.execCommand('copy')) return;
    $('by-hand').close();
  }
  toast('Link copied. Paste it in a message to your friend.');
}

async function share(text, link) {
  if (!navigator.share) return copy(link);
  try {
    await navigator.share({ text, url: link });
  } catch (error) {
    if (error.name !== 'AbortError') copy(link); // AbortError means they changed their mind
  }
}

// ---------- Drawing ----------

const pad = makePad($('paper'), $('desk'), () => {
  if (!fitHalf(pad.lines)) {
    pad.lines.pop();
    pad.show();
    toast('That’s all the ink a link can hold.');
  }
  linesChanged();
});

// Something was added or taken away. Keep a copy, in case the phone closes the page.
function linesChanged() {
  saveDraft(location.hash, game, fitHalf(pad.lines) ?? []);
  showDrawTools();
}

const halfHash = (lines) => makeHash({ animal: game.animal, [game.side]: lines });

function showDrawTools() {
  const empty = pad.lines.length === 0;
  const canChoose = empty && !game.theirs;
  $('other-animal').hidden = $('other-side').hidden = !canChoose;
  $('undo').hidden = $('clear').hidden = $('done').hidden = canChoose;
  $('undo').disabled = $('clear').disabled = $('done').disabled = empty;
}

// The paper has four uses: drawing on it, sending it, looking at your own link again,
// and choosing whether to use a half you drew before.
function showPaper(use) {
  const { animal, side, theirs } = game;
  const it = nameOf(ANIMALS[animal].name);
  const other = OTHER_SIDE[side];
  const [note, title, hint] = {
    draw: [
      theirs ? `Your friend drew the ${other} half. You can’t see it.` : '',
      `Draw the ${side} half of ${it}`,
      `${ANIMALS[animal][side]} Let it touch both marks, so the halves join up.`,
    ],
    send: ['', 'Now send it to a friend', `They draw the ${other} half without seeing yours.`],
    own: ['', 'This is your own half', `Send it to a friend. They draw the ${other} half of ${it}.`],
    choose: [
      `Your friend drew the ${other} half of ${it}. You can’t see it.`,
      `You already drew the ${side} half`,
      'Do you want to put the two together?',
    ],
  }[use];

  $('draw').dataset.side = side;
  $('draw-note').textContent = note;
  $('draw-note').hidden = !note;
  $('draw-title').textContent = title;
  $('draw-hint').textContent = hint;
  $('theirs-label').textContent = theirs ? 'Your friend’s half. No peeking!' : 'Your friend’s half';
  $('paper').setAttribute('aria-label', `The ${side} half of the paper`);

  const drawing = use === 'draw';
  const [top, bottom] = ANIMALS[animal].fold;
  $('mark-top').style.top = `${(top / 256) * 100}%`;
  $('mark-bottom').style.top = `${(bottom / 256) * 100}%`;
  $('mark-top').hidden = $('mark-bottom').hidden = !drawing;
  $('draw-tools').hidden = !drawing;
  $('send-tools').hidden = use !== 'send' && use !== 'own';
  $('use-tools').hidden = use !== 'choose';

  pad.color = COLORS[side];
  pad.locked = !drawing;
  showDrawTools();
  show('draw');
  fitPaper();
  pad.show();
}

// Makes the paper as big as the screen allows. It keeps a strip of your friend's half in view on one
// side (48) and some space on the other (24), because phones think that a finger near the edge of
// the screen wants to go back a page. Most lines start at the fold, so that side needs more.
function fitPaper() {
  const { clientWidth, clientHeight } = $('desk');
  const wide = Math.floor(Math.min(clientWidth - 48 - 24, (clientHeight * 3) / 4, 480));
  $('desk').style.setProperty('--wide', `${Math.max(wide, 90)}px`);
}
new ResizeObserver(fitPaper).observe($('desk'));

// Hands you the paper. If you never finished what you were drawing on it, you get that back.
function takePaper() {
  const unfinished = findDraft(location.hash, game);
  pad.lines = unfinished?.lines ?? [];
  showPaper('draw');
  if (unfinished) toast('Here’s the drawing you started.');
}

// A game without a friend's half in it yet.
function startNew(animal, side = 'left') {
  history.replaceState(null, '', location.pathname);
  game = { animal, side, mine: null, theirs: null, from: null };
  takePaper();
}

// The big button on the start page. An unfinished drawing decides which animal you get.
function start() {
  const { animal, side } = findDraft('') ?? { animal: 'horse' };
  startNew(animal, side);
}

// Your friend's half is in the link, or on this phone. Now it's your turn.
function startFriend({ animal, left, right }, from) {
  const side = left ? 'right' : 'left';
  game = { animal, side, mine: null, theirs: left ?? right, from };
  // Maybe you already finished this half. If you two share one phone, it's probably not yours.
  const before = from === 'link' && !findDraft(location.hash, game) ? findHalf(location.hash, game) : null;
  if (!before) return takePaper();
  pad.lines = before.lines;
  showPaper('choose');
}

$('start').onclick = start;
$('start-over').onclick = start;
$('other-animal').onclick = () => startNew(anotherAnimal(game.animal), game.side);
$('other-side').onclick = () => startNew(game.animal, OTHER_SIDE[game.side]);
$('undo').onclick = () => {
  pad.lines.pop();
  pad.show();
  linesChanged();
};
$('clear').onclick = () => {
  pad.lines = [];
  pad.show();
  linesChanged();
};
$('done').onclick = () => {
  const lines = fitHalf(pad.lines);
  if (!lines?.length) return toast('Draw something on the paper first.');
  saveDraft(location.hash, game, []); // it's not a draft any more
  useHalf(lines);
};
$('use-saved').onclick = () => useHalf(pad.lines);
$('draw-new').onclick = takePaper;

// This is your half now. If your friend's half is already here, the two can meet.
function useHalf(lines) {
  pad.locked = true; // even if another finger is still drawing
  game.mine = lines;
  if (game.from !== 'phone') rememberHalf(location.hash, halfHash(lines));
  if (game.theirs) return finish();
  history.replaceState(null, '', halfHash(lines));
  showPaper('send');
}

// ---------- Sending your half ----------

const myLink = () => linkTo(halfHash(game.mine));

$('send').onclick = () => share(invite(ANIMALS[game.animal].name), myLink());
$('copy').onclick = () => copy(myLink());
$('keep-drawing').onclick = () => showPaper('draw');
$('pass').onclick = () => {
  const { animal, side } = game;
  $('pass-hint').textContent = `Pass it over. They draw the ${OTHER_SIDE[side]} half of ${nameOf(ANIMALS[animal].name)}. No peeking!`;
  show('pass-on');
};
$('pass-back').onclick = () => showPaper('send');
$('pass-ready').onclick = () => {
  const { animal, side, mine } = game;
  // The browser keeps this note with the page. If it has to load the page again, we still know
  // that it's your friend's turn, and don't show them your half.
  history.replaceState({ from: 'phone' }, '');
  startFriend({ animal, [side]: mine }, 'phone');
};

// Nobody around? Then somebody who once played Quick, Draw! is your friend for a minute.
$('stranger').onclick = () => {
  game.theirs = strangersHalf(game.animal, OTHER_SIDE[game.side]);
  game.from = 'stranger';
  finish();
};

// Without a share menu, the big button copies the link, so we don't need the small one.
if (!navigator.share) {
  $('send').textContent = 'Copy the link';
  $('copy').hidden = true;
}

// ---------- The reveal ----------

let finished = null; // both halves, and later what the AI said about them
const SEND_IT = { phone: 'Send it to your friend', stranger: 'Now send your half to a friend' };

function finish() {
  const { animal, side, mine, theirs, from } = game;
  finished = { animal, [side]: mine, [OTHER_SIDE[side]]: theirs, from };
  // Another note for when the page has to load again. It says which half is yours.
  history.replaceState({ side, from }, '', makeHash(finished));
  reveal();
}

function showStage(stage) {
  for (const name of ['waiting', 'looking', 'verdict']) $(name).hidden = name !== stage;
  $('reveal-tools').hidden = stage !== 'verdict';
}

// Both halves are here, but you haven't seen them together yet. Keep them covered until you're ready.
function showReady(halves) {
  finished = halves;
  $('picture').classList.add('apart', 'secret');
  $('ready-title').textContent = `Your ${ANIMALS[halves.animal].name} is ready`;
  showStage('waiting');
  show('reveal');
}

async function reveal() {
  const { animal, from } = finished;
  $('guess').textContent = '';
  showStage('looking');
  $('picture').classList.add('apart');
  show('reveal');
  const round = playing;
  const stopped = () => round !== playing;

  let ask;
  try {
    ask = await loadAI();
  } catch {
    if (stopped()) return;
    showReady(finished);
    toast('The AI didn’t load. Check your internet and try again.');
    return;
  }
  if (stopped()) return;
  const guesses = await playReveal($('picture'), finished, ask, {
    onGuess: ({ thing }) => { $('guess').textContent = `${nameOf(thing)}?`; },
    stopped,
  });
  if (!guesses) return;

  const { name } = ANIMALS[animal];
  const { says, detail, madeOf } = verdict(name, guesses);
  Object.assign(finished, { says: `${says}.`, detail, madeOf, madeBy: `You and a ${from === 'stranger' ? 'stranger' : 'friend'}, ${new Date().getFullYear()}` });
  $('says').textContent = finished.says;
  $('says').style.setProperty('--letters', widestRow(finished.says));
  $('detail').textContent = detail;
  $('made-by').textContent = finished.madeBy;
  $('made-of').textContent = madeOf;

  // If you opened a finished link, there's nobody to send it back to. Then the big button is "Play again".
  $('send-back').hidden = from === 'opened';
  $('send-back').textContent = SEND_IT[from] ?? 'Send it back';
  $('again').classList.toggle('main', from === 'opened');
  showStage('verdict');
  $('says').focus({ preventScroll: true });
}

$('show-ai').onclick = reveal;
$('watch').onclick = reveal;
$('again').onclick = () => startNew(anotherAnimal(finished.animal));
$('send-back').onclick = () => {
  const { name } = ANIMALS[finished.animal];
  // After a round with a stranger, only your own half goes to your friend.
  if (finished.from === 'stranger') share(invite(name), myLink());
  else share(sendBack(name), linkTo(makeHash(finished)));
};

// ---------- Saving the picture ----------

let file = null;

$('save').onclick = async () => {
  const round = playing;
  const blob = await makePicture(finished, finished, location.host + location.pathname.replace(/\/$/, ''));
  file = new File([blob], 'half-a-horse.png', { type: 'image/png' });
  URL.revokeObjectURL($('saved-picture').src);
  $('saved-picture').src = $('download').href = URL.createObjectURL(blob);
  $('saved-picture').alt = `The finished drawing. The AI says this is ${finished.says}`;
  const canShare = navigator.canShare?.({ files: [file] }) ?? false;
  // Downloads don't work inside Instagram and Facebook, so don't offer one there.
  const insideAnApp = /Instagram|FBAN|FBAV/.test(navigator.userAgent);
  $('share-picture').hidden = !canShare;
  $('download').hidden = insideAnApp;
  $('download').classList.toggle('main', !canShare);
  $('saved-hint').textContent = canShare || !insideAnApp ? ''
    : 'Press and hold the picture to save it. If nothing happens, take a screenshot.';
  $('saved-hint').hidden = !$('saved-hint').textContent;
  await $('saved-picture').decode().catch(() => {}); // so the window doesn't open empty
  // By now you may be looking at something else, or an impatient second tap already opened it.
  if (round === playing && !$('saved').open) $('saved').showModal();
};
$('share-picture').onclick = () => navigator.share({ files: [file] }).catch(() => {});
$('close-saved').onclick = () => $('saved').close();
$('close-by-hand').onclick = () => $('by-hand').close();

// ---------- The examples on the start page ----------

async function playExamples() {
  const round = playing;
  const stopped = () => round !== playing;
  const picture = document.querySelector('.show .picture');
  const examples = EXAMPLES.map(readHash);
  const drew = ({ animal }) => `Two people drew this ${ANIMALS[animal].name}.`;
  showHalves(picture, examples[0]);
  const ask = await loadAI().catch(() => null);
  if (!ask) {
    $('show-meant').textContent = drew(examples[0]);
    return;
  }
  // Go around twice and then rest, to be kind to people's batteries.
  for (const halves of [...examples, ...examples]) {
    if (stopped()) return;
    $('show-meant').textContent = `${drew(halves)} The AI says it’s`;
    $('show-says').textContent = '\u00a0'; // an empty row, so nothing jumps
    const guesses = await playReveal(picture, halves, ask, {
      onGuess: ({ thing }) => { $('show-says').textContent = `${nameOf(thing)}?`; },
      stopped,
    });
    if (!guesses) return;
    $('show-says').textContent = `${nameOf(guesses[0].thing)}.`;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    await wait(3500);
  }
}

// ---------- Go ----------

// Look at the link to see where to start.
function open() {
  const found = readHash(location.hash);
  if (found === 'broken') return show('broken');
  if (!found) {
    show('home');
    return playExamples();
  }
  loadAI().catch(() => {}); // get the AI out of bed while they draw
  // Some apps add their own bits to a link. Take those off, so the same link is always the same page.
  history.replaceState(history.state, '', makeHash(found));

  if (found.left && found.right) {
    // If you just finished this one yourself, the note from finish() is still here.
    const { side, from } = history.state ?? { from: 'opened' };
    game = { animal: found.animal, side, mine: found[side], theirs: null, from };
    return showReady({ ...found, from });
  }
  if (history.state?.from === 'phone') return startFriend(found, 'phone');
  if (!isMine(location.hash)) return startFriend(found, 'link');

  const side = found.left ? 'left' : 'right';
  game = { animal: found.animal, side, mine: found[side], theirs: null, from: null };
  // Maybe you went on drawing after you were done.
  if (findDraft(location.hash, game)) return takePaper();
  pad.lines = found[side];
  showPaper('own');
}

addEventListener('hashchange', open);
open();
