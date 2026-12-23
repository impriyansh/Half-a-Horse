// Everything about the lines people draw: how big the paper is, and how we tidy the lines up.
//
// A line is a list of points, like [[10, 20], [30, 25]]. A half is a list of lines.

// Each person gets a sheet this big. Two sheets side by side make the whole picture.
export const PAPER = { wide: 192, tall: 256 };

// How far is a point from the straight line between two others?
function distance([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  // How far along the line is the nearest spot? 0 is the start and 1 is the end.
  const along = length ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}

// A finger sends hundreds of points, and most of them don't matter. This keeps the ones
// that do: find the point that sticks out the most, keep it, and do the same on both sides.
// (It's called the Ramer-Douglas-Peucker method. Google's doodles were tidied the same way.)
export function simplify(line, tolerance) {
  if (line.length < 3) return line.slice();
  const keep = new Set([0, line.length - 1]);
  const todo = [[0, line.length - 1]];
  while (todo.length) {
    const [from, to] = todo.pop();
    let furthest = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = distance(line[i], line[from], line[to]);
      if (d > furthest) [furthest, at] = [d, i];
    }
    if (at > 0) {
      keep.add(at);
      todo.push([from, at], [at, to]);
    }
  }
  return line.filter((_, i) => keep.has(i));
}

// Cuts off everything that isn't on the paper. If a line leaves and comes back, that gives two lines.
function keepOnPaper(line) {
  if (line.length === 1) return onPaper(line[0]) ? [line] : [];
  const kept = [];
  let last = null; // the last point we kept, if the line hasn't left the paper since
  for (let i = 1; i < line.length; i++) {
    const piece = cutPiece(line[i - 1], line[i]);
    if (!piece) {
      last = null;
      continue;
    }
    if (last && last[0] === piece[0][0] && last[1] === piece[0][1]) kept.at(-1).push(piece[1]);
    else kept.push(piece);
    last = piece[1];
  }
  return kept;
}

const onPaper = ([x, y]) => x >= 0 && x <= PAPER.wide && y >= 0 && y <= PAPER.tall;

// The part of one straight piece that's on the paper, or null if there isn't any.
function cutPiece([ax, ay], [bx, by]) {
  let from = 0; // 0 is the start of the piece and 1 is its end
  let to = 1;
  for (const [start, step, max] of [[ax, bx - ax, PAPER.wide], [ay, by - ay, PAPER.tall]]) {
    if (step === 0 && (start < 0 || start > max)) return null;
    if (step === 0) continue;
    const [enter, leave] = [-start / step, (max - start) / step].sort((a, b) => a - b);
    from = Math.max(from, enter);
    to = Math.min(to, leave);
  }
  if (from > to) return null;
  const at = (part) => [ax + (bx - ax) * part, ay + (by - ay) * part];
  return [from === 0 ? [ax, ay] : at(from), to === 1 ? [bx, by] : at(to)];
}

// Cut off what's outside the paper, simplify what's left, and round it to whole numbers.
export function tidyHalf(lines, tolerance = 1.5) {
  return lines.filter((line) => line.length > 0).flatMap(keepOnPaper).map((line) => {
    const rounded = simplify(line, tolerance).map(([x, y]) => [Math.round(x), Math.round(y)]);
    // Rounding can put two points in the same spot. One is enough.
    return rounded.filter(([x, y], i) => i === 0 || x !== rounded[i - 1][0] || y !== rounded[i - 1][1]);
  });
}

// Puts the two halves next to each other, as one drawing.
export function join(left, right) {
  return [...left, ...right.map((line) => line.map(([x, y]) => [x + PAPER.wide, y]))];
}

// The first bit of a drawing, in the order it was drawn. part goes from 0 (nothing) to 1 (all of it).
export function firstPart(lines, part) {
  const lengthOf = (line) => line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i][0], y - line[i][1]), 0);
  if (part <= 0) return [];
  if (part >= 1) return lines;
  let ink = part * lines.reduce((sum, line) => sum + lengthOf(line), 0);
  const drawn = [];
  for (const line of lines) {
    if (ink <= 0) break;
    const bit = [line[0]];
    for (let i = 1; i < line.length && ink > 0; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      const length = Math.hypot(bx - ax, by - ay);
      const share = Math.min(1, ink / length);
      bit.push(share === 1 ? line[i] : [ax + (bx - ax) * share, ay + (by - ay) * share]);
      ink -= length;
    }
    drawn.push(bit);
  }
  return drawn;
}

// Simplified lines are only a few points each, so drawn as they are they look like folded wire.
// This says how to bend each piece so the line flows. Sharp corners, like the tip of an ear, stay
// sharp. Each answer is six numbers for the canvas's bezierCurveTo.
export function bends(line) {
  const toward = ([ax, ay], [bx, by]) => {
    const length = Math.hypot(bx - ax, by - ay) || 1;
    return [(bx - ax) / length, (by - ay) / length];
  };
  // Which way is the line heading as it passes point i? null means it turns a sharp corner there.
  const heading = (i) => {
    if (i === 0 || i === line.length - 1) return null;
    const [ax, ay] = toward(line[i - 1], line[i]);
    const [bx, by] = toward(line[i], line[i + 1]);
    return ax * bx + ay * by > 0.4 ? toward(line[i - 1], line[i + 1]) : null;
  };
  return line.slice(1).map((end, i) => {
    const start = line[i];
    const reach = Math.hypot(end[0] - start[0], end[1] - start[1]) / 3;
    const straight = toward(start, end);
    const leaving = heading(i) ?? straight;
    const arriving = heading(i + 1) ?? straight;
    return [
      start[0] + leaving[0] * reach, start[1] + leaving[1] * reach,
      end[0] - arriving[0] * reach, end[1] - arriving[1] * reach,
      ...end,
    ];
  });
}
