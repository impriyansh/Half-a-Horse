"""Finds out how good the AI is, and saves some doodles so the web page's own tests can check it too.

Every score here is for doodles the AI never learned from. They all come from people whose doodle
Google's game managed to recognise, so a really wild drawing can still do worse than this.
"""

import json
from pathlib import Path

import numpy as np
import torch

from doodles import load
from pictures import MOST_PIECES, add_half, paint, random_changes
from things import ANIMALS, THINGS
from train import EACH, TEST, WEB, pick, pictures_for, scores, unpack

PAPER_WIDE, PAPER_TALL = 192, 256  # one person's half, the same as in web/app/ink.js
TESTS = Path(__file__).parent.parent / 'test'


def chances(ai, pictures, softness):
    return torch.softmax(scores(ai, pictures) / softness, 1).numpy()


def show_scores(ai, rng, doodles, softness):
    animals = np.repeat(np.arange(len(ANIMALS)), 1000)
    for amount, meaning in [(0, 'line up well'), (1, 'line up badly'), (2, 'are a real mess')]:
        found = chances(ai, pictures_for(rng, doodles, animals, TEST, amount), softness)
        order = np.argsort(-found, 1)
        first = (order[:, 0] == animals).mean()
        top3 = (order[:, :3] == animals[:, None]).any(1).mean()
        print(f'Two strangers, halves that {meaning}: right {first:.1%}, in its top three {top3:.1%}')
        if amount == 1:
            middle = found, order

    found, order = middle
    print('\nWhen the halves line up badly:')
    for n, animal in enumerate(ANIMALS):
        guesses = order[animals == n, 0]
        wrong, times = np.unique(guesses[guesses != n], return_counts=True)
        often = ', '.join(THINGS[wrong[i]] for i in np.argsort(-times)[:4])
        print(f'  {animal:11s} right {(guesses == n).mean():.0%}. When wrong, mostly: {often}')

    print('\nDoes it know how sure it is?')
    sure, right = found.max(1), order[:, 0] == animals
    group = np.minimum((sure * 5).astype(int), 4)  # 0 to 20%, 20 to 40% and so on
    for n in range(5):
        some = group == n
        print(f'  says {n * 20} to {n * 20 + 20}% sure: right {right[some].mean():.0%} of {some.sum():,} times')


def draw_on_paper(doodles, d, side, mirror, change):
    """Copies half of a doodle onto one person's paper, as lines of whole numbers."""
    first_line, first_point, points = doodles
    mine = points[first_point[first_line[d]]:first_point[first_line[d + 1]]].astype(float)
    wide, tall = np.maximum(np.ptp(mine, axis=0), 1)
    fit = min((2 * PAPER_WIDE - 40) / wide, (PAPER_TALL - 40) / tall)
    pieces = np.zeros((MOST_PIECES, 4))
    stretch_x, stretch_y, down, gap, tilt = change
    n = add_half(doodles, d, side, mirror, stretch_x * fit, stretch_y * fit, down, gap, tilt, False, pieces, 0)
    pieces = pieces[:n] + [0, PAPER_TALL / 2, 0, PAPER_TALL / 2]
    if side == -1:
        pieces += [PAPER_WIDE, 0, PAPER_WIDE, 0]
    pieces = np.clip(np.rint(pieces), 0, [PAPER_WIDE, PAPER_TALL] * 2).astype(int).tolist()
    lines = []
    for x1, y1, x2, y2 in pieces:
        if lines and lines[-1][-1] == [x1, y1]:
            if [x1, y1] != [x2, y2]:
                lines[-1].append([x2, y2])
        else:
            lines.append([[x1, y1], [x2, y2]] if [x1, y1] != [x2, y2] else [[x1, y1]])
    return lines


def picture_of(left, right):
    """Paints two halves that sit side by side, the way the web page does it."""
    pieces = []
    for lines, move in ((left, 0), (right, PAPER_WIDE)):
        for line in lines:
            for (x1, y1), (x2, y2) in zip(line, line[1:] or line):
                pieces.append([x1 + move, y1, x2 + move, y2])
    picture = np.zeros((1, 1, *[json.loads((WEB / 'ai.json').read_text())['size']] * 2), np.float32)
    paint(np.array(pieces, float), picture[0, 0])
    return torch.from_numpy(picture)


def save_doodles(ai, rng, doodles, softness, each=8):
    """Saves a few joined doodles of every animal, with what this AI says about them."""
    saved = []
    for n, animal in enumerate(ANIMALS):
        while len(saved) < (n + 1) * each:
            left, right = pick(rng, np.array([n, n]), TEST)
            changes = random_changes(rng, 1, 0.6)[0]
            mirror = rng.random() < 0.5
            left = draw_on_paper(doodles, left, -1, mirror, changes[0])
            right = draw_on_paper(doodles, right, 1, mirror, changes[1])
            if not left or not right:
                continue
            found = chances(ai, picture_of(left, right), softness)[0]
            saved.append({'animal': animal, 'left': left, 'right': right,
                          'says': THINGS[found.argmax()], 'sure': round(float(found.max()), 4)})
    text = ',\n'.join(json.dumps(one, separators=(',', ':')) for one in saved)
    (TESTS / 'doodles.json').write_text(f'[\n{text}\n]\n')
    right = np.mean([one['says'] == one['animal'] for one in saved])
    print(f'\nSaved {len(saved)} joined doodles for the tests. The AI gets {right:.1%} of them right.')


if __name__ == '__main__':
    rng = np.random.default_rng(2)
    doodles = load(THINGS, EACH)
    about = json.loads((WEB / 'ai.json').read_text())
    ai = unpack(about['layers'], (WEB / 'ai.bin').read_bytes())
    show_scores(ai, rng, doodles, about['softness'])
    save_doodles(ai, rng, doodles, about['softness'])
