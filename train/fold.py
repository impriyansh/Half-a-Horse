"""Works out where to put the two little marks on the fold.

If you both start at the marks, your halves join up. To find good spots, this looks at where real
doodles of each animal cross the middle. The numbers go in web/app/animals.js.
"""

import numpy as np

from check import PAPER_WIDE, draw_on_paper
from doodles import load
from things import ANIMALS

UNCHANGED = (1, 1, 0, 0, 0)

if __name__ == '__main__':
    each = 2000
    doodles = load(ANIMALS, each)
    for n, animal in enumerate(ANIMALS):
        tops, bottoms = [], []
        for d in range(n * each, (n + 1) * each):
            half = draw_on_paper(doodles, d, -1, False, UNCHANGED)
            at_fold = [y for line in half for x, y in line if x == PAPER_WIDE]
            if at_fold:
                tops.append(min(at_fold))
                bottoms.append(max(at_fold))
        print(f'{animal:11s} fold: [{np.median(tops):.0f}, {np.median(bottoms):.0f}]')
