// Makes the finished picture that people can save and post. It looks like a drawing on a gallery
// wall, with one of those little signs next to it.

import { drawLines, COLORS } from './pad.js';
import { PAPER } from './ink.js';

const WIDE = 1080;
const TALL = 1350;
const EDGE = 60;
const FONT = 'Bricolage, system-ui, sans-serif';

export async function makePicture({ left, right }, { says, detail, madeBy, madeOf }, address) {
  // Without its own font, the picture just looks a bit plainer.
  await document.fonts?.load('800 100px Bricolage').catch(() => {});
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#161D2E';
  pen.fillRect(0, 0, WIDE, TALL);

  // The paper, with a fold down the middle.
  const scale = (WIDE - 2 * EDGE) / (2 * PAPER.wide);
  pen.save();
  pen.translate(EDGE, EDGE);
  pen.scale(scale, scale);
  pen.fillStyle = '#FFFFFF';
  pen.fillRect(0, 0, 2 * PAPER.wide, PAPER.tall);
  pen.beginPath();
  pen.rect(0, 0, 2 * PAPER.wide, PAPER.tall);
  pen.clip();
  pen.setLineDash([4, 4]);
  pen.lineWidth = 0.8;
  pen.strokeStyle = 'rgb(22 29 46 / 0.25)';
  pen.beginPath();
  pen.moveTo(PAPER.wide, 0);
  pen.lineTo(PAPER.wide, PAPER.tall);
  pen.stroke();
  pen.setLineDash([]);
  drawLines(pen, left, COLORS.left);
  pen.translate(PAPER.wide, 0);
  drawLines(pen, right, COLORS.right);
  pen.restore();

  const room = WIDE - 2 * EDGE;
  const soft = 'rgb(246 243 238 / 0.75)';
  let y = EDGE + PAPER.tall * scale + 70;
  const write = (text, size, weight, color, rowHeight = size * 1.25) => {
    pen.font = `${weight} ${size}px ${FONT}`;
    pen.fillStyle = color;
    const rows = rowsOf(pen, text, room);
    rows.forEach((row, i) => pen.fillText(row, EDGE, y + i * rowHeight));
    y += (rows.length - 1) * rowHeight;
  };
  write('The AI says this is', 38, 500, soft);

  // The answer is as big as it can be without taking more than two rows.
  let size = 176;
  do {
    size -= 6;
    pen.font = `800 ${size}px ${FONT}`;
  } while (rowsOf(pen, says, room).length > 2 || widest(pen, says) > room
    || (size > 146 && rowsOf(pen, says, room).length > 1));
  y += size * 0.85 + 10;
  write(says, size, 800, '#FF7A1A', size * 0.92);
  y += size * 0.24 + 50;
  write(detail, 36, 500, '#F6F3EE');

  // The little sign, always at the bottom, with the address of the game next to it.
  y = TALL - EDGE - 43;
  write(madeBy, 34, 700, '#F6F3EE');
  pen.textAlign = 'right';
  pen.font = `500 30px ${FONT}`;
  pen.fillStyle = soft;
  pen.fillText(address, WIDE - EDGE, y);
  pen.textAlign = 'left';
  y += 43;
  write(madeOf, 34, 500, soft);

  return new Promise((done) => { canvas.toBlob(done, 'image/png'); });
}

const widest = (pen, text) => Math.max(...text.split(' ').map((word) => pen.measureText(word).width));

// Splits text into rows that fit.
function rowsOf(pen, text, room) {
  const rows = [''];
  for (const word of text.split(' ')) {
    const longer = `${rows.at(-1)} ${word}`.trim();
    if (rows.at(-1) && pen.measureText(longer).width > room) rows.push(word);
    else rows[rows.length - 1] = longer;
  }
  return rows;
}
