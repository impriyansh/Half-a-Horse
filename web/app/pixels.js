// Paints a drawing on a tiny grid of pixels, because that's all the AI can see.
// train/pictures.py paints in exactly the same way. If you change one, change the other.

const MARGIN = 2;    // empty pixels around the drawing
const THICK = 1.3;   // how far ink reaches from the middle of a line, in pixels

// Gives back a list of size x size numbers, row by row. 0 is empty paper and 1 is solid ink.
export function paint(lines, size) {
  const picture = new Float32Array(size * size);
  const points = lines.flat();
  if (!points.length) return picture;

  // Make the drawing fit, whatever size it was and wherever it sat on the paper.
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const scale = (size - 2 * MARGIN) / Math.max(right - left, bottom - top, 1);
  const moveX = size / 2 - (scale * (left + right)) / 2;
  const moveY = size / 2 - (scale * (top + bottom)) / 2;

  for (const line of lines) {
    // A dot is a line that goes nowhere.
    for (let i = 0; i < Math.max(1, line.length - 1); i++) {
      const [ax, ay] = line[i];
      const [bx, by] = line[Math.min(i + 1, line.length - 1)];
      paintPiece(picture, size, ax * scale + moveX, ay * scale + moveY, bx * scale + moveX, by * scale + moveY);
    }
  }
  return picture;
}

function paintPiece(picture, size, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = dx * dx + dy * dy;
  // Only the pixels near this piece of line can change, so skip the rest.
  const first = (a, b) => Math.max(0, Math.floor(Math.min(a, b) - THICK));
  const last = (a, b) => Math.min(size - 1, Math.floor(Math.max(a, b) + THICK));
  for (let row = first(y1, y2); row <= last(y1, y2); row++) {
    for (let col = first(x1, x2); col <= last(x1, x2); col++) {
      // How far is the middle of this pixel from the line? The closer, the darker.
      const x = col + 0.5;
      const y = row + 0.5;
      const along = length ? Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / length)) : 0;
      const away = Math.hypot(x - x1 - along * dx, y - y1 - along * dy);
      const ink = Math.min(1, THICK - away);
      if (ink > picture[row * size + col]) picture[row * size + col] = ink;
    }
  }
}
