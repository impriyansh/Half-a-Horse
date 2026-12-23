"""Gets the doodles the AI learns from, and reads them.

They come from Google's Quick, Draw! dataset: 50 million doodles by people who had 20 seconds each.
Google shares them under the CC BY 4.0 licence. https://github.com/googlecreativelab/quickdraw-dataset

The files are big, so this only downloads the start of each one. That's plenty.
"""

import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numba as nb
import numpy as np

from things import THINGS

ADDRESS = 'https://storage.googleapis.com/quickdraw_dataset/full/binary/'
FOLDER = Path(__file__).parent / 'doodles'
BYTES_EACH = 6_000_000


def download(thing):
    path = FOLDER / f'{thing}.bin'
    if not path.exists():
        request = urllib.request.Request(ADDRESS + urllib.parse.quote(thing) + '.bin',
                                         headers={'Range': f'bytes=0-{BYTES_EACH - 1}'})
        # It only gets its real name once all of it is here, so a broken download never counts as done.
        unfinished = path.with_suffix('.part')
        with urllib.request.urlopen(request) as answer:
            unfinished.write_bytes(answer.read())
        unfinished.replace(path)
    return thing


# Every doodle in the file looks like this: 10 bytes we don't need, 1 byte that says whether
# Google's game recognised it, 4 more we don't need, 2 bytes for the number of lines, and then
# for each line 2 bytes for the number of points, all the x values and all the y values.

@nb.njit(cache=True)
def find_doodles(data, most):
    """Finds where the doodles are that Google's game recognised, and counts what's in them."""
    starts = np.zeros(most, np.int64)
    found = lines = points = at = 0
    while found < most and at + 17 <= len(data):
        line_count = data[at + 15] + data[at + 16] * 256
        next_doodle, point_count = at + 17, 0
        for _ in range(line_count):
            if next_doodle + 2 > len(data):
                return starts[:found], lines, points
            count = data[next_doodle] + data[next_doodle + 1] * 256
            next_doodle += 2 + 2 * count
            point_count += count
        if next_doodle > len(data):  # we only have the first half of this one
            break
        if data[at + 10]:
            starts[found] = at
            found += 1
            lines += line_count
            points += point_count
        at = next_doodle
    return starts[:found], lines, points


@nb.njit(cache=True)
def read_doodles(data, starts, lines, points):
    """Gives back the points, plus lists that say where each line and each doodle begins."""
    first_line = np.zeros(len(starts) + 1, np.int64)
    first_point = np.zeros(lines + 1, np.int64)
    xy = np.zeros((points, 2), np.uint8)
    line = point = 0
    for d, at in enumerate(starts):
        line_count = data[at + 15] + data[at + 16] * 256
        at += 17
        for _ in range(line_count):
            count = data[at] + data[at + 1] * 256
            at += 2
            for i in range(count):
                xy[point + i, 0] = data[at + i]
                xy[point + i, 1] = data[at + count + i]
            at += 2 * count
            point += count
            line += 1
            first_point[line] = point
        first_line[d + 1] = line
    return first_line, first_point, xy


def load(things, each):
    """Reads the first few doodles of every thing. All things get the same number."""
    first_lines, first_points, all_points = [np.zeros(1, np.int64)], [np.zeros(1, np.int64)], []
    lines = points = 0
    for thing in things:
        data = np.fromfile(FOLDER / f'{thing}.bin', np.uint8).astype(np.int64)
        starts, line_count, point_count = find_doodles(data, each)
        if len(starts) < each:
            sys.exit(f'Only {len(starts)} doodles of a {thing}, and we need {each}.')
        first_line, first_point, xy = read_doodles(data, starts, line_count, point_count)
        first_lines.append(first_line[1:] + lines)
        first_points.append(first_point[1:] + points)
        all_points.append(xy)
        lines += line_count
        points += point_count
    return np.concatenate(first_lines), np.concatenate(first_points), np.concatenate(all_points)


if __name__ == '__main__':
    FOLDER.mkdir(exist_ok=True)
    with ThreadPoolExecutor(8) as pool:
        for thing in pool.map(download, THINGS):
            print('got', thing)
