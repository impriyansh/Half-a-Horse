"""Turns doodles into the small pictures the AI looks at.

The AI has to learn from joined halves, not from neat whole drawings. So this file cuts doodles
down the middle, moves the two sides around a bit (your friend can't see how big you drew yours),
sticks them together, and paints the result on a tiny grid of pixels.

web/app/pixels.js paints pictures in exactly the same way. If you change one, change the other.
"""

import math

import numba as nb
import numpy as np

SIZE = 40       # the AI looks at pictures of 40 by 40 pixels
MARGIN = 2      # empty pixels around the drawing
THICK = 1.3     # how far ink reaches from the middle of a line, in pixels

# A drawing never has more pieces of line than this. Longer ones are cut short.
MOST_PIECES = 2500


@nb.njit(cache=True)
def add_half(doodles, d, side, mirror, wide, tall, down, gap, tilt, close, pieces, n):
    """Copies one side of doodle number d into the list of pieces of line.

    side is -1 for the left half, 1 for the right half and 0 for the whole doodle.
    The fold is at x = 0. Gives back how many pieces there are now.
    """
    first_line, first_point, points = doodles
    lines = range(first_line[d], first_line[d + 1])
    start, end = first_point[first_line[d]], first_point[first_line[d + 1]]
    middle_x = (float(points[start:end, 0].min()) + float(points[start:end, 0].max())) / 2
    middle_y = (float(points[start:end, 1].min()) + float(points[start:end, 1].max())) / 2
    flip = -1.0 if mirror else 1.0
    turn_x, turn_y = math.cos(tilt), math.sin(tilt)
    highest, lowest = 1e9, -1e9  # where this half touches the fold

    for line in lines:
        a, b = first_point[line], first_point[line + 1]
        for p in range(a, max(b - 1, a + 1)):
            q = min(p + 1, b - 1)
            x1, y1 = (points[p, 0] - middle_x) * flip, points[p, 1] - middle_y
            x2, y2 = (points[q, 0] - middle_x) * flip, points[q, 1] - middle_y
            if side != 0:
                # Keep only what's on our side of the fold. A line that crosses it is cut there.
                in1, in2 = x1 * side, x2 * side
                if in1 < 0 and in2 < 0:
                    continue
                if in1 < 0 or in2 < 0:
                    cut = y1 + (y2 - y1) * in1 / (in1 - in2)
                    highest, lowest = min(highest, cut), max(lowest, cut)
                    if in1 < 0:
                        x1, y1 = 0.0, cut
                    else:
                        x2, y2 = 0.0, cut
            n = add_piece(pieces, n, x1, y1, x2, y2, side, wide, tall, down, gap, turn_x, turn_y)

    # Some people close their half off with a line along the fold.
    if close and lowest > highest:
        n = add_piece(pieces, n, 0.0, highest, 0.0, lowest, side, wide, tall, down, gap, turn_x, turn_y)
    return n


@nb.njit(cache=True)
def add_piece(pieces, n, x1, y1, x2, y2, side, wide, tall, down, gap, turn_x, turn_y):
    """Stretches, tilts and moves one piece of line, and adds it to the list."""
    if n == len(pieces):
        return n
    x1, y1, x2, y2 = x1 * wide, y1 * tall, x2 * wide, y2 * tall
    pieces[n, 0] = x1 * turn_x - y1 * turn_y + gap * side
    pieces[n, 1] = x1 * turn_y + y1 * turn_x + down
    pieces[n, 2] = x2 * turn_x - y2 * turn_y + gap * side
    pieces[n, 3] = x2 * turn_y + y2 * turn_x + down
    return n + 1


@nb.njit(cache=True)
def paint(pieces, picture):
    """Fits the drawing into the picture, keeps its shape, and paints every line."""
    picture[:] = 0
    if len(pieces) == 0:
        return
    left = min(pieces[:, 0].min(), pieces[:, 2].min())
    right = max(pieces[:, 0].max(), pieces[:, 2].max())
    top = min(pieces[:, 1].min(), pieces[:, 3].min())
    bottom = max(pieces[:, 1].max(), pieces[:, 3].max())
    scale = (SIZE - 2 * MARGIN) / max(right - left, bottom - top, 1.0)
    move_x = SIZE / 2 - scale * (left + right) / 2
    move_y = SIZE / 2 - scale * (top + bottom) / 2

    for i in range(len(pieces)):
        x1, y1 = pieces[i, 0] * scale + move_x, pieces[i, 1] * scale + move_y
        x2, y2 = pieces[i, 2] * scale + move_x, pieces[i, 3] * scale + move_y
        dx, dy = x2 - x1, y2 - y1
        length = dx * dx + dy * dy
        for row in range(max(0, math.floor(min(y1, y2) - THICK)), min(SIZE - 1, math.floor(max(y1, y2) + THICK)) + 1):
            for col in range(max(0, math.floor(min(x1, x2) - THICK)), min(SIZE - 1, math.floor(max(x1, x2) + THICK)) + 1):
                # How far is the middle of this pixel from the line? The closer, the darker.
                along = 0.0
                if length > 0:
                    along = min(1.0, max(0.0, ((col + 0.5 - x1) * dx + (row + 0.5 - y1) * dy) / length))
                away = math.hypot(col + 0.5 - x1 - along * dx, row + 0.5 - y1 - along * dy)
                ink = min(1.0, THICK - away)
                if ink > picture[row, col]:
                    picture[row, col] = ink


@nb.njit(parallel=True, cache=True)
def make_pictures(doodles, left, right, whole, mirror, changes, close):
    """Makes one picture for each pair of doodle numbers in left and right.

    Where whole is true, the picture is simply the left doodle, uncut.
    """
    pictures = np.zeros((len(left), 1, SIZE, SIZE), np.float32)
    for i in nb.prange(len(left)):
        pieces = np.zeros((MOST_PIECES, 4))
        wide, tall, down, gap, tilt = changes[i, 0]
        if whole[i]:
            n = add_half(doodles, left[i], 0, mirror[i], wide, tall, 0.0, 0.0, tilt, False, pieces, 0)
        else:
            n = add_half(doodles, left[i], -1, mirror[i], wide, tall, down, gap, tilt, close[i, 0], pieces, 0)
            wide, tall, down, gap, tilt = changes[i, 1]
            n = add_half(doodles, right[i], 1, mirror[i], wide, tall, down, gap, tilt, close[i, 1], pieces, n)
        paint(pieces[:n], pictures[i, 0])
    return pictures


def random_changes(rng, n, amount):
    """How differently two people draw. amount 0 is a perfect match, 1 is normal, 2 is a mess."""
    size = np.exp(rng.normal(0, 0.16 * amount, (n, 2)))
    # Your half of the paper is tall and narrow, so both halves may come out taller than usual.
    stretch = np.exp(rng.normal(0, 0.12 * amount, (n, 2)) + rng.normal(0, 0.10 * amount, (n, 1)))
    down = rng.normal(0, 22 * amount, (n, 2))
    # Half the people stop a bit before the fold. The rest draw right up to it.
    gap = np.where(rng.random((n, 2)) < 0.5, np.abs(rng.normal(0, 14 * amount, (n, 2))), 0)
    tilt = rng.normal(0, 0.06 * amount, (n, 2))
    return np.stack([size * stretch, size / stretch, down, gap, tilt], axis=2)
