// Plays the game in a real browser, the way two friends would. It draws with a finger, sends the
// link, opens it on a "second phone", and waits for the AI. It does that on several screen sizes and
// checks that nothing sticks out or gets cut off. Then it tries the things that tend to go wrong.
// Screenshots go into e2e/screens/.
//
//   npm run check:ui              does everything
//   npm run check:ui -- finger    only does the checks with "finger" in their name

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANIMALS } from '../web/app/animals.js';
import { makeHash } from '../web/app/link.js';

// Playwright may be installed for the whole computer instead of in this folder, so we load it
// the old way, which looks there too.
const { chromium } = createRequire(import.meta.url)('playwright');

const WEB = fileURLToPath(new URL('../web', import.meta.url));
const SCREENS = fileURLToPath(new URL('./screens/', import.meta.url));
mkdirSync(SCREENS, { recursive: true });

const doodles = JSON.parse(readFileSync(new URL('../test/doodles.json', import.meta.url)));
const PHONE = { width: 390, height: 664 }; // an iPhone, minus the bars of the Instagram browser
const SIZES = {
  'tiny phone': [320, 568],
  'small phone': [360, 640],
  'phone inside Instagram': [390, 664],
  'big phone': [430, 932],
  'phone on its side': [844, 390],
  'small phone on its side': [800, 280],
  'tablet': [820, 1180],
  'laptop': [1280, 720],
  'big screen': [1920, 1080],
};

// ---------- A small web server for the web/ folder ----------

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const file = resolve(join(WEB, path.endsWith('/') ? `${path}index.html` : path));
  try {
    if (!file.startsWith(WEB + sep)) throw new Error('outside the folder');
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((ready) => { server.once('listening', ready); });
const SITE = `http://127.0.0.1:${server.address().port}/`;

// ---------- Helpers ----------

const browser = await chromium.launch();

// Opens the page on a new phone. "before" runs in the page before the game starts.
async function openPhone(phones, { size = PHONE, before, link = SITE, ...options } = {}) {
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: size.width < 1000, ...options });
  phones.push(context);
  if (before) await context.addInitScript(before);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (error) => page.problems.push(error.message));
  page.on('console', (line) => { if (line.type() === 'error') page.problems.push(line.text()); });
  await page.goto(link);
  return page;
}

// Draws with one finger, a little shaky, like a person.
async function draw(page, lines) {
  page.touch ??= await page.context().newCDPSession(page);
  const paper = await page.locator('#paper').boundingBox();
  const send = (type, point) => page.touch.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: point ? [{ x: paper.x + (point[0] / 192) * paper.width, y: paper.y + (point[1] / 256) * paper.height }] : [],
  });
  const shaky = (value) => value + (Math.random() - 0.5) * 1.2;
  for (const line of lines) {
    await send('touchStart', line[0]);
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 20);
      for (let step = 1; step <= steps; step++) {
        const part = step / steps;
        await send('touchMove', [shaky(ax + (bx - ax) * part), shaky(ay + (by - ay) * part)]);
      }
    }
    await send('touchEnd');
  }
}

const tap = (page, id) => page.locator(`#${id}`).tap();
const words = (page, id) => page.locator(`#${id}`).innerText();
const sees = (page, id) => page.locator(`#${id}`).waitFor({ timeout: 20_000 });
const isOpen = (page, id) => page.locator(`#${id}`).isVisible();

// Gives back a list of things that stick out, are cut off, or are too small to tap.
const layoutProblems = (page) => page.evaluate(() => {
  const problems = [];
  const wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > wide) problems.push('the page scrolls sideways');
  // These screens have to fit without scrolling. The others may be longer than the phone.
  const fits = ['draw', 'pass-on'].includes(document.body.dataset.screen);
  if (fits && document.documentElement.scrollHeight > innerHeight) problems.push('the page scrolls');
  for (const element of document.querySelectorAll('main *, dialog[open] *')) {
    // Your friend's sheet runs off the screen on purpose, and the loose sheets are tilted.
    if (!element.checkVisibility() || element.closest('.theirs, .picture, .cut')) continue;
    const box = element.getBoundingClientRect();
    const name = `${element.tagName.toLowerCase()} #${element.id}`;
    if (box.left < -1 || box.right > wide + 1) problems.push(`${name} sticks out`);
    if (element.matches('button') && Math.min(box.width, box.height) < 40) problems.push(`${name} is too small to tap`);
    if (element.matches('button') && fits && box.bottom > innerHeight) problems.push(`${name} is off the screen`);
    // Phones think that a finger near the side of the screen wants to go back a page.
    if (element.matches('.mark') && (box.left < 40 || box.right > wide - 40)) problems.push(`${name} is too close to the edge`);
  }
  const paper = document.querySelector('#paper').getBoundingClientRect();
  if (paper.top < 0 || paper.bottom > innerHeight) problems.push('the paper is cut off');
  return problems;
});

// Puts a check on the list. "work" gets a function that opens the page on a new phone.
const only = process.argv[2] ?? '';
const checks = [];
function check(name, work) {
  if (name.includes(only)) checks.push({ name, work });
}

const animal = (name, nth = 0) => doodles.filter((doodle) => doodle.animal === name)[nth];
const horse = animal('horse');

// Draws the left half and gives back the link for the friend.
async function drawLeft(page, lines = horse.left) {
  await tap(page, 'start');
  await draw(page, lines);
  await tap(page, 'done');
  return page.url();
}

// Stands in for the share menu of a phone, and remembers what it was given.
const fakeShare = () => {
  navigator.share = async (data) => { window.shared = data; };
  navigator.canShare = () => true;
};

// How many pixels on the paper have ink.
const ink = (page) => page.locator('#paper').evaluate((canvas) => canvas.getContext('2d')
  .getImageData(0, 0, canvas.width, canvas.height).data.filter((value, i) => i % 4 === 3 && value).length);

// ---------- A whole round, on every size ----------

for (const [name, [width, height]] of Object.entries(SIZES)) {
  check(`a whole round on a ${name} (${width} by ${height})`, async (phone) => {
    // Phones have a share menu, so there's one more button to find a place for.
    const same = { size: { width, height }, before: width < 1000 ? fakeShare : undefined };
    const one = await phone(same);
    const look = async (page, step) => {
      await page.screenshot({ path: `${SCREENS}${name.replaceAll(' ', '-')}-${step}.png` });
      assert.deepEqual(await layoutProblems(page), [], `${name}, ${step}`);
    };
    await one.waitForTimeout(2500);
    await look(one, '1-start');
    await tap(one, 'start');
    assert.match(await words(one, 'draw-title'), /left\shalf of a horse/);
    const before = await one.locator('#paper').boundingBox();
    await draw(one, horse.left);
    assert.deepEqual(await one.locator('#paper').boundingBox(), before, 'the paper moved while drawing');
    await look(one, '2-draw');
    await tap(one, 'done');
    await look(one, '3-send');
    await tap(one, 'pass');
    await look(one, '3-take-turns');

    const two = await phone({ ...same, link: one.url() });
    assert.match(await words(two, 'draw-title'), /right\shalf of a horse/);
    await draw(two, horse.right);
    await look(two, '4-friend');
    await tap(two, 'done');
    await sees(two, 'verdict');
    await two.waitForTimeout(400);
    await look(two, '5-answer');
    await tap(two, 'save');
    await sees(two, 'saved');
    await look(two, '6-save');

    const three = await phone({ ...same, link: two.url() });
    assert.equal(await words(three, 'ready-title'), 'Your horse is ready');
    await look(three, '7-ready');
    await tap(three, 'show-ai');
    await sees(three, 'verdict');
    assert.equal(await words(three, 'says'), await words(two, 'says'), 'both friends must get the same answer');
    for (const page of [one, two, three]) assert.deepEqual(page.problems, []);
  });
}

// ---------- Things that tend to go wrong ----------

check('opening your own link shows your own half, not your friend’s turn', async (phone) => {
  const page = await phone();
  const link = await drawLeft(page);
  await page.goto('about:blank');
  await page.goto(link);
  assert.match(await words(page, 'draw-title'), /your\sown half/);
  assert.ok(await isOpen(page, 'send'));
});

check('opening an older link of yours still shows your own half', async (phone) => {
  const page = await phone();
  const link = await drawLeft(page);
  await tap(page, 'keep-drawing');
  await draw(page, [[[20, 20], [60, 30]]]);
  await tap(page, 'done');
  assert.notEqual(page.url(), link);
  await page.goto('about:blank');
  await page.goto(link);
  assert.match(await words(page, 'draw-title'), /your\sown half/);
});

check('a page that closes by accident doesn’t lose the drawing', async (phone) => {
  const one = await phone();
  await tap(one, 'start');
  await tap(one, 'other-side');
  await draw(one, horse.right);
  const drawn = await ink(one);
  await one.goto('about:blank');
  await one.goto(SITE);
  await tap(one, 'start');
  assert.match(await words(one, 'draw-title'), /right\shalf of a horse/);
  assert.match(await words(one, 'toast'), /drawing you started/);
  assert.ok(Math.abs(await ink(one) - drawn) < drawn * 0.1, 'the drawing is gone');
  await tap(one, 'done');

  const two = await phone({ link: one.url() });
  await draw(two, horse.left);
  await two.goto('about:blank');
  await two.goto(one.url());
  assert.match(await words(two, 'toast'), /drawing you started/);
  assert.ok(await isOpen(two, 'done'), 'the friend’s drawing is gone');
  await tap(two, 'done');
  await sees(two, 'verdict');
  // The next game starts with an empty paper.
  await tap(two, 'again');
  assert.equal(await ink(two), 0);
});

check('what you add after “Keep drawing” doesn’t get lost either', async (phone) => {
  const page = await phone();
  await drawLeft(page);
  await tap(page, 'keep-drawing');
  await draw(page, [[[20, 230], [170, 230]]]);
  const drawn = await ink(page);
  await page.reload();
  assert.ok(await isOpen(page, 'done'), 'it only shows the half without the new line');
  assert.ok(Math.abs(await ink(page) - drawn) < drawn * 0.1, 'the new line is gone');
  // Changing your mind about the animal or the side makes it a new game. That one is kept too.
  await tap(page, 'clear');
  await tap(page, 'other-side');
  await draw(page, horse.right);
  await page.reload();
  await tap(page, 'start');
  assert.match(await words(page, 'draw-title'), /right\shalf of a horse/);
  assert.ok(await isOpen(page, 'done'), 'the new game is gone');
});

check('two games at the same time don’t get mixed up', async (phone) => {
  const other = animal('horse', 1);
  const anna = await drawLeft(await phone());
  const ben = await drawLeft(await phone(), other.left);
  const page = await phone({ link: anna });
  const open = async (link) => {
    await page.goto('about:blank');
    await page.goto(link);
  };
  await draw(page, horse.right);
  const drawn = await ink(page);
  // Before that one is done, Ben's link gets opened and finished.
  await open(ben);
  assert.equal(await ink(page), 0, 'this is a different game, so the paper must be empty');
  await draw(page, other.right);
  await tap(page, 'done');
  await sees(page, 'verdict');
  const withBen = page.url();
  await open(anna);
  assert.ok(Math.abs(await ink(page) - drawn) < drawn * 0.1, 'the drawing for Anna is gone');
  await tap(page, 'done');
  await sees(page, 'verdict');
  const withAnna = page.url();
  // Both links still find the half that was drawn for them.
  for (const [link, finished] of [[ben, withBen], [anna, withAnna]]) {
    await open(link);
    await tap(page, 'use-saved');
    await sees(page, 'verdict');
    assert.equal(page.url(), finished);
  }
});

check('you can still send it back after the page was loaded again', async (phone) => {
  const one = await phone();
  const link = await drawLeft(one);
  const two = await phone({ link, before: fakeShare });
  await draw(two, horse.right);
  await tap(two, 'done');
  await sees(two, 'verdict');
  const finished = two.url();
  await two.reload();
  await tap(two, 'show-ai');
  await sees(two, 'verdict');
  await tap(two, 'send-back');
  assert.equal((await two.evaluate(() => window.shared)).url, finished);
  // Opening the friend's link again offers the half you already drew.
  await two.goto('about:blank');
  await two.goto(link);
  await tap(two, 'use-saved');
  await sees(two, 'verdict');
  assert.equal(two.url(), finished);
  // Somebody else who opens the finished link has nobody to send it back to.
  const three = await phone({ link: finished });
  await tap(three, 'show-ai');
  await sees(three, 'verdict');
  assert.ok(!await isOpen(three, 'send-back'));
});

check('after a round with a stranger and a reload, you can still send your half', async (phone) => {
  const page = await phone({ before: fakeShare });
  const link = await drawLeft(page);
  await tap(page, 'stranger');
  await sees(page, 'verdict');
  await page.reload();
  await tap(page, 'show-ai');
  await sees(page, 'verdict');
  assert.match(await words(page, 'made-by'), /You and a stranger/);
  await tap(page, 'send-back');
  assert.equal((await page.evaluate(() => window.shared)).url, link);
});

check('two friends who both drew already can put their halves together', async (phone) => {
  const two = await phone();
  await tap(two, 'start');
  await tap(two, 'other-side');
  await draw(two, horse.right);
  await tap(two, 'done');
  const one = await phone();
  const link = await drawLeft(one);
  await two.goto(link); // same page, so this only changes the part after the #
  await sees(two, 'use-saved');
  await tap(two, 'use-saved');
  await sees(two, 'verdict');
});

check('taking turns on one phone', async (phone) => {
  const page = await phone();
  await drawLeft(page);
  await tap(page, 'pass');
  assert.match(await words(page, 'pass-hint'), /right\shalf of a\shorse/);
  await tap(page, 'pass-ready');
  assert.ok(await page.locator('#done').isDisabled(), 'the paper must be empty for the friend');
  await draw(page, horse.right);
  await tap(page, 'done');
  await sees(page, 'verdict');
});

check('a page that loads again during your friend’s turn doesn’t show them your half', async (phone) => {
  const page = await phone();
  await drawLeft(page);
  await tap(page, 'pass');
  await tap(page, 'pass-back'); // not yet
  assert.ok(await isOpen(page, 'send'));
  await tap(page, 'pass');
  await tap(page, 'pass-ready');
  await page.reload();
  assert.match(await words(page, 'draw-title'), /right\shalf of a horse/);
  assert.equal(await ink(page), 0);
  await draw(page, horse.right);
  const drawn = await ink(page);
  await page.reload();
  assert.match(await words(page, 'draw-title'), /right\shalf of a horse/);
  assert.ok(Math.abs(await ink(page) - drawn) < drawn * 0.1, 'your friend’s drawing is gone');
  await tap(page, 'done');
  await sees(page, 'verdict');
  assert.equal(await words(page, 'send-back'), 'Send it to your friend');
});

check('no friend around: a stranger’s half first, and then a real friend', async (phone) => {
  const page = await phone({ before: fakeShare });
  const link = await drawLeft(page);
  await tap(page, 'stranger');
  await sees(page, 'verdict');
  assert.match(await words(page, 'made-by'), /You and a stranger/);
  await tap(page, 'send-back');
  const { url } = await page.evaluate(() => window.shared);
  assert.equal(url, link, 'your friend should only get your own half');
});

check('the share menu gets the link and never gives the answer away', async (phone) => {
  const one = await phone({ before: fakeShare });
  const link = await drawLeft(one);
  await tap(one, 'send');
  const invite = await one.evaluate(() => window.shared);
  assert.equal(invite.url, link);
  assert.match(invite.text, /half of a horse/);
  const two = await phone({ before: fakeShare, link });
  await draw(two, horse.right);
  await tap(two, 'done');
  await sees(two, 'verdict');
  await tap(two, 'send-back');
  const result = await two.evaluate(() => window.shared);
  assert.equal(result.url, two.url());
  assert.ok(!result.text.includes(await words(two, 'says')));
});

check('an app that blocks copying still shows the link to copy by hand', async (phone) => {
  const page = await phone({
    before: () => {
      Object.defineProperty(navigator, 'share', { value: undefined });
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      document.execCommand = () => false;
    },
  });
  const link = await drawLeft(page);
  await tap(page, 'send');
  await sees(page, 'by-hand');
  assert.equal(await page.locator('#link').inputValue(), link);
});

check('a browser that stores nothing can still play', async (phone) => {
  const page = await phone({
    before: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); },
  });
  const link = await drawLeft(page);
  const two = await phone({ link });
  await draw(two, horse.right);
  await tap(two, 'done');
  await sees(two, 'verdict');
  assert.deepEqual(page.problems, []);
});

check('links that other apps changed: extra bits are ignored, missing bits are noticed', async (phone) => {
  const one = await phone();
  const [site, half] = (await drawLeft(one)).split('#');
  const extra = await phone({ link: `${site}?fbclid=abc#${half}?utm_source=chat` });
  assert.match(await words(extra, 'draw-title'), /right\shalf of a horse/);
  const cut = await phone({ link: `${site}#${half.slice(0, -9)}` });
  assert.ok(await isOpen(cut, 'broken'));
  await tap(cut, 'start-over');
  assert.match(await words(cut, 'draw-title'), /left\shalf of a horse/);
});

check('when the AI doesn’t load, you can try again without losing the drawing', async (phone) => {
  const one = await phone();
  const link = await drawLeft(one);
  const two = await phone({ link: 'about:blank' });
  await two.route('**/ai.bin', (route) => route.abort());
  await two.goto(link);
  await draw(two, horse.right);
  await tap(two, 'done');
  await sees(two, 'show-ai');
  assert.match(await words(two, 'toast'), /didn’t load/);
  await two.unroute('**/ai.bin');
  await tap(two, 'show-ai');
  await sees(two, 'verdict');

  // The start page doesn't stop in the middle of a sentence.
  const three = await phone({ link: 'about:blank' });
  await three.route('**/ai.bin', (route) => route.abort());
  await three.goto(SITE);
  await three.waitForFunction(() => /horse\.$/.test(document.querySelector('#show-meant').textContent));
});

check('a link that arrives in the middle of a reveal takes over', async (phone) => {
  const one = await phone();
  const link = await drawLeft(one);
  const two = await phone({ link });
  await draw(two, horse.right);
  await tap(two, 'done');
  const cat = animal('cat');
  await two.evaluate(() => { location.hash = ''; });
  await sees(two, 'start');
  await two.waitForTimeout(5000);
  assert.ok(await isOpen(two, 'home'), 'the old reveal came back');
  await tap(two, 'start');
  await draw(two, cat.left);
  assert.deepEqual(two.problems, []);
});

check('a link that arrives while a window is open closes the window', async (phone) => {
  const page = await phone();
  await drawLeft(page);
  await tap(page, 'stranger');
  await sees(page, 'verdict');
  await tap(page, 'save');
  await sees(page, 'saved');
  await page.evaluate(() => { location.hash = ''; });
  await sees(page, 'start');
  await tap(page, 'start');
  assert.ok(await isOpen(page, 'draw-title'));
});

check('undo, clear and keep drawing', async (phone) => {
  const page = await phone();
  await tap(page, 'start');
  assert.equal(await ink(page), 0);
  await draw(page, [[[20, 20], [150, 20]]]);
  const first = await ink(page);
  await draw(page, [[[20, 90], [150, 90]]]);
  assert.ok(await ink(page) > first);
  await tap(page, 'undo');
  assert.equal(await ink(page), first);
  await tap(page, 'done');
  await tap(page, 'keep-drawing');
  // This line leaves the paper twice. It still goes away with one undo.
  await draw(page, [[[150, 150], [210, 160], [150, 170], [210, 180], [150, 190]]]);
  await tap(page, 'done');
  await tap(page, 'keep-drawing');
  await tap(page, 'undo');
  assert.equal(await ink(page), first);
  await tap(page, 'clear');
  assert.equal(await ink(page), 0);
});

check('a finger that lands just past the fold still draws', async (phone) => {
  const page = await phone();
  await tap(page, 'start');
  await draw(page, [[[200, 90], [120, 90]]]);
  assert.ok(await page.locator('#done').isEnabled());
  // A tap that never touches the paper leaves nothing behind.
  await tap(page, 'clear');
  await draw(page, [[[200, 90]]]);
  assert.ok(await isOpen(page, 'other-animal'));
});

check('a thumb that holds the edge of the phone doesn’t get in the way of the finger that draws', async (phone) => {
  const page = await phone();
  await tap(page, 'start');
  const paper = await page.locator('#paper').boundingBox();
  const touch = await page.context().newCDPSession(page);
  const thumb = { x: 6, y: paper.y + paper.height * 0.7, id: 1 };
  const finger = (x, y) => ({ x: paper.x + paper.width * x, y: paper.y + paper.height * y, id: 2 });
  const send = (type, ...touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', thumb);
  await send('touchStart', thumb, finger(0.3, 0.3));
  for (const x of [0.4, 0.5, 0.6, 0.7]) await send('touchMove', thumb, finger(x, 0.3));
  await send('touchEnd', thumb);
  await send('touchEnd');
  assert.ok(await isOpen(page, 'done'), 'the line is gone');
  // One line, so one undo makes the paper empty again.
  await tap(page, 'undo');
  assert.ok(await isOpen(page, 'other-animal'));
});

check('buttons work while another finger is still drawing', async (phone) => {
  const page = await phone();
  await tap(page, 'start');
  await draw(page, horse.left);
  const paper = await page.locator('#paper').boundingBox();
  const touch = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
  const finger = (part) => ({ x: paper.x + paper.width * part, y: paper.y + paper.height * 0.95 });
  for (const [button, next] of [['undo', 'done'], ['done', 'send']]) {
    await send('touchStart', finger(0.1));
    await send('touchMove', finger(0.3));
    await page.locator(`#${button}`).evaluate((element) => element.click());
    await page.waitForTimeout(100);
    const before = await ink(page);
    await send('touchMove', finger(0.6));
    await send('touchEnd');
    assert.ok(await isOpen(page, next));
    assert.ok(Math.abs(await ink(page) - before) < before * 0.02, `the paper still changes after ${button}`);
  }
  const link = page.url();
  await page.evaluate(() => { document.execCommand = () => false; Object.defineProperty(navigator, 'clipboard', { value: undefined }); });
  await tap(page, 'send');
  assert.equal(await page.locator('#link').inputValue(), link, 'the drawing changed after it was done');
  await page.goto('about:blank');
  await page.goto(SITE);
  await tap(page, 'start');
  assert.equal(await ink(page), 0, 'the finished drawing came back');
  assert.deepEqual(page.problems, []);
});

check('too much ink is stopped before the link gets too long', async (phone) => {
  const page = await phone();
  await tap(page, 'start');
  for (let i = 0; i < 20; i++) {
    const row = 8 + i * 12;
    await draw(page, [Array.from({ length: 24 }, (_, n) => [n * 8, row + (n % 2) * 40 - 20])]);
  }
  await page.waitForFunction(() => /all the ink/.test(document.querySelector('#toast').textContent));
  await tap(page, 'done');
  assert.ok(page.url().length < 600, `the link has ${page.url().length} characters`);
});

check('a dot shows up, even in Safari, which doesn’t draw lines that go nowhere', async (phone) => {
  const page = await phone({
    before: () => {
      const { moveTo, lineTo } = CanvasRenderingContext2D.prototype;
      let at = '';
      CanvasRenderingContext2D.prototype.moveTo = function (x, y) { at = `${x},${y}`; moveTo.call(this, x, y); };
      CanvasRenderingContext2D.prototype.lineTo = function (x, y) {
        if (at !== `${x},${y}`) lineTo.call(this, x, y);
        at = `${x},${y}`;
      };
    },
  });
  await tap(page, 'start');
  await draw(page, [[[90, 90]]]);
  assert.ok(await ink(page) > 20);
  await tap(page, 'done');
  assert.ok(await ink(page) > 20);
});

check('a phone in dark mode doesn’t turn the paper black', async (phone) => {
  const page = await phone();
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setAutoDarkModeOverride', { enabled: true });
  await tap(page, 'start');
  await page.waitForTimeout(300);
  const paper = await page.locator('#paper').boundingBox();
  const spot = { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2, width: 1, height: 1 };
  const picture = (await page.screenshot({ clip: spot })).toString('base64');
  const color = await page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const pen = new OffscreenCanvas(1, 1).getContext('2d');
    pen.drawImage(image, 0, 0);
    return [...pen.getImageData(0, 0, 1, 1).data];
  }, picture);
  assert.deepEqual(color, [255, 255, 255, 255]);
});

check('nothing hides under the notch of a phone on its side', async (phone) => {
  const page = await phone({ size: { width: 844, height: 340 } });
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59 } });
  const hidden = () => page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main p, main button')]
    .filter((element) => element.checkVisibility())
    .filter((element) => {
      const { left, right } = element.getBoundingClientRect();
      return left < 59 || right > innerWidth - 59;
    }).map((element) => element.id || element.textContent));
  assert.deepEqual(await hidden(), [], 'start page');
  await tap(page, 'start');
  assert.deepEqual(await hidden(), [], 'drawing');
  await draw(page, horse.left);
  await tap(page, 'done');
  await tap(page, 'stranger');
  await sees(page, 'verdict');
  assert.deepEqual(await hidden(), [], 'answer');
});

check('every animal’s words fit on a small phone on its side', async (phone) => {
  const page = await phone({ size: { width: 800, height: 280 } });
  for (const animal of Object.keys(ANIMALS)) {
    await page.goto('about:blank');
    await page.goto(SITE + makeHash({ animal, left: horse.left })); // the longest words are for the friend
    assert.deepEqual(await layoutProblems(page), [], animal);
  }
});

check('saving the picture works when the font didn’t load', async (phone) => {
  const page = await phone({ link: 'about:blank' });
  await page.route('**/*.woff2', (route) => route.abort());
  await page.goto(SITE);
  await drawLeft(page);
  await tap(page, 'stranger');
  await sees(page, 'verdict');
  await tap(page, 'save');
  await sees(page, 'saved');
});

check('you can download the picture on a laptop, but not inside Instagram', async (phone) => {
  const save = async (options) => {
    const page = await phone({ before: fakeShare, ...options });
    await drawLeft(page);
    await tap(page, 'stranger');
    await sees(page, 'verdict');
    await tap(page, 'save');
    await sees(page, 'saved');
    return page;
  };
  const laptop = await save({ size: { width: 1280, height: 720 } });
  assert.ok(await isOpen(laptop, 'share-picture'));
  const [file] = await Promise.all([laptop.waitForEvent('download'), tap(laptop, 'download')]);
  assert.equal(file.suggestedFilename(), 'half-a-horse.png');
  const instagram = await save({ userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile Safari/537.36 Instagram 410.0' });
  assert.ok(!await isOpen(instagram, 'download'));
});

check('people who asked for less movement get the answer straight away', async (phone) => {
  const one = await phone();
  const link = await drawLeft(one);
  const two = await phone({ link, reducedMotion: 'reduce' });
  await draw(two, horse.right);
  await tap(two, 'done');
  await two.locator('#verdict').waitFor({ timeout: 1500 });
});

// ---------- Go ----------

// Most of a check is waiting for a drawing to draw itself, so a few of them can run side by side.
const todo = [...checks];
const failed = [];
async function goOn() {
  while (todo.length) {
    const next = todo.shift();
    const phones = [];
    try {
      await next.work((options) => openPhone(phones, options));
      console.log(`ok      ${next.name}`);
    } catch (error) {
      failed.push(next.name);
      console.log(`FAILED  ${next.name}\n${error.stack}\n`);
    }
    await Promise.all(phones.map((phone) => phone.close()));
  }
}
await Promise.all([goOn(), goOn(), goOn(), goOn()]);
await browser.close();
server.close();

if (failed.length || !checks.length) {
  console.log(checks.length ? `\n${failed.length} of ${checks.length} checks failed.` : `No check has "${only}" in its name.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${checks.length} checks passed. Screenshots are in e2e/screens/.`);
}
