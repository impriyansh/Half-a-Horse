// The paper you draw on, and the pen that draws on it.

import { PAPER, bends, simplify, tidyHalf } from './ink.js';

export const COLORS = { left: '#161D2E', right: '#FF7A1A' };
const PEN = 5; // how thick the pen is, in paper units

// Draws lines on a canvas that shows one half of the paper.
export function drawHalf(canvas, lines, color) {
  // Phones pack more than one real pixel into each pixel. Use them all, so lines look sharp.
  const sharp = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  canvas.width = Math.round(canvas.clientWidth * sharp);
  canvas.height = Math.round(canvas.clientHeight * sharp);
  const pen = canvas.getContext('2d');
  pen.scale(canvas.width / PAPER.wide, canvas.height / PAPER.tall);
  drawLines(pen, lines, color);
}

export function drawLines(pen, lines, color) {
  pen.lineWidth = PEN;
  pen.lineCap = pen.lineJoin = 'round';
  pen.strokeStyle = color;
  pen.beginPath();
  for (const line of lines) {
    const [x, y] = line[0];
    pen.moveTo(x, y);
    // The round ends turn a very short line into a dot. Safari skips lines that go nowhere at all,
    // so it has to go somewhere.
    if (line.length === 1) pen.lineTo(x + 0.01, y);
    for (const bend of bends(line)) pen.bezierCurveTo(...bend);
  }
  pen.stroke();
}

// Lets people draw on a canvas. Calls onLine every time they finish a line.
//
// "around" is a bigger area with the paper in it. A line can start there too, because fingers are
// fat: if you aim for the very edge of the paper, half the time you miss it.
export function makePad(canvas, around, onLine) {
  const pad = {
    lines: [],
    color: COLORS.left,
    locked: false,
    show: () => drawHalf(canvas, pad.lines, pad.color),
  };
  let finger = null; // which finger is drawing
  let line = [];     // the line it's drawing

  const touchesPaper = () => tidyHalf([line]).length > 0;

  const spot = (event) => {
    const box = canvas.getBoundingClientRect();
    return [
      ((event.clientX - box.left) / box.width) * PAPER.wide,
      ((event.clientY - box.top) / box.height) * PAPER.tall,
    ];
  };

  around.addEventListener('pointerdown', (event) => {
    if (pad.locked || event.button > 0) return;
    // Only one finger draws at a time. But if the first one never touched the paper, it's
    // probably just a thumb that holds the phone, so forget about it.
    if (finger !== null && touchesPaper()) return;
    pad.lines = pad.lines.filter((other) => other !== line);

    finger = event.pointerId;
    // Keep following this finger, even when it slides off the paper.
    around.setPointerCapture(finger);
    line = [spot(event)];
    pad.lines.push(line);
    pad.show();
  });

  around.addEventListener('pointermove', (event) => {
    // Somebody can tap a button with another finger. Then the line is gone, or it stays as it is.
    if (event.pointerId !== finger || pad.locked || !pad.lines.includes(line)) return;
    // Fast fingers move a lot between two frames. The browser keeps the spots in between for us.
    const moves = event.getCoalescedEvents?.() ?? [];
    const added = (moves.length ? moves : [event]).map(spot);
    // Only draw the new bit. Drawing everything again for every move is too slow on old phones.
    const pen = canvas.getContext('2d');
    pen.beginPath();
    pen.moveTo(...line.at(-1));
    for (const point of added) pen.lineTo(...point);
    pen.stroke();
    line.push(...added);
  });

  const lift = (event) => {
    if (event.pointerId !== finger) return;
    finger = null;
    const at = pad.lines.indexOf(line);
    if (at < 0) return;
    // A finger leaves hundreds of points. This drops the ones nobody can see the difference of,
    // and forgets lines that never touched the paper.
    pad.lines.splice(at, 1, ...(touchesPaper() ? [simplify(line, 0.4)] : []));
    pad.show();
    if (!pad.locked) onLine();
  };
  around.addEventListener('pointerup', lift);
  around.addEventListener('pointercancel', lift);

  // Some older phones scroll the page while you draw unless you stop them here as well.
  around.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });

  // Draw everything again when the paper changes size, for example when the phone is turned.
  new ResizeObserver(pad.show).observe(canvas);
  return pad;
}
