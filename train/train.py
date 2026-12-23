"""Teaches the AI what doodles look like, then packs it up for the web page.

Run doodles.py first. This takes about 40 minutes on a computer with four cores, without a graphics card.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

from doodles import load
from pictures import SIZE, make_pictures, random_changes
from things import THINGS

# Each thing gets 20,000 doodles. The AI learns from most of them. A few hundred are used to work
# out how sure it should sound, and the last thousand are kept for check.py. It never learns from those.
EACH = 20_000
LEARN = (0, 18_500)
TUNE = (18_500, 19_000)
TEST = (19_000, 20_000)

STEPS = 20_000
PICTURES_PER_STEP = 512
WEB = Path(__file__).parent.parent / 'web' / 'app'


def pick(rng, things, part):
    """A random doodle of each thing, from one part of the pile."""
    return things * EACH + rng.integers(*part, len(things))


def pictures_for(rng, doodles, things, part, amount, whole=0.0, same_person=0.0):
    """Makes one joined-up picture of each thing.

    whole is how often it's an uncut doodle, and same_person is how often both halves come from
    the same doodle. The rest of the time, two strangers each drew one half.
    """
    n = len(things)
    left = pick(rng, things, part)
    right = np.where(rng.random(n) < same_person, left, pick(rng, things, part))
    pictures = make_pictures(
        doodles, left, right,
        whole=rng.random(n) < whole,
        mirror=rng.random(n) < 0.5,  # half of them face the other way
        changes=random_changes(rng, n, amount),
        close=rng.random((n, 2)) < 0.12 * min(amount, 1),
    )
    return torch.from_numpy(pictures)


def make_ai():
    """A small network. Every step looks for more complicated shapes than the one before it."""
    def look(before, after, size, step=1):
        return [nn.Conv2d(before, after, size, step, size // 2, bias=False), nn.BatchNorm2d(after), nn.ReLU()]

    return nn.Sequential(
        *look(1, 24, 5, step=2),                 # 40 by 40 pixels in, 20 by 20 out
        *look(24, 48, 3), nn.MaxPool2d(2),       # 10 by 10
        *look(48, 96, 3), nn.MaxPool2d(2),       # 5 by 5
        *look(96, 128, 3),
        nn.AdaptiveAvgPool2d(1), nn.Flatten(),   # one number for each of the 128 shapes
        nn.Linear(128, len(THINGS)),             # one score for each thing it knows
    )


def learn(rng, doodles, steps):
    ai = make_ai().to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(ai.parameters(), weight_decay=0.02)
    speed = torch.optim.lr_scheduler.OneCycleLR(optimizer, 4e-3, total_steps=steps, pct_start=0.15)
    mistakes = nn.CrossEntropyLoss(label_smoothing=0.05)
    started = time.time()
    for step in range(steps):
        things = rng.integers(0, len(THINGS), PICTURES_PER_STEP)
        pictures = pictures_for(rng, doodles, things, LEARN, amount=rng.choice([0, 0.6, 1, 1.4]),
                                whole=0.1, same_person=0.3)
        with torch.autocast('cpu', torch.bfloat16):
            loss = mistakes(ai(pictures.contiguous(memory_format=torch.channels_last)), torch.from_numpy(things))
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        speed.step()
        if step % 500 == 0:
            print(f'step {step}, mistakes {loss.item():.2f}, {(time.time() - started) / 60:.1f} minutes', flush=True)
    return ai.eval()


def pack(ai):
    """Shrinks every number the AI learned to one byte, so the page loads fast.

    Each group of numbers shares one scale. The scales and the starting values stay as normal
    numbers and go first in the file. After that come the one-byte numbers.
    """
    layers, exact, small = [], [], []
    parts = list(ai)
    for i, part in enumerate(parts):
        if isinstance(part, nn.MaxPool2d):
            layers.append({'kind': 'shrink'})
        if isinstance(part, nn.AdaptiveAvgPool2d):
            layers.append({'kind': 'average'})
        if not isinstance(part, (nn.Conv2d, nn.Linear)):
            continue
        weights = part.weight.detach().clone()
        start = torch.zeros(len(weights)) if part.bias is None else part.bias.detach().clone()
        if isinstance(part, nn.Conv2d):
            # The step after this one (batch norm) only stretches and shifts the numbers.
            # We can do that to the weights right now, so the page has one less thing to do.
            norm = parts[i + 1]
            stretch = norm.weight.detach() / torch.sqrt(norm.running_var + norm.eps)
            weights *= stretch.reshape(-1, 1, 1, 1)
            start = norm.bias.detach() - norm.running_mean * stretch
            layers.append({'kind': 'look', 'from': part.in_channels, 'to': part.out_channels,
                           'size': part.kernel_size[0], 'step': part.stride[0]})
        else:
            layers.append({'kind': 'decide', 'from': part.in_features, 'to': part.out_features})
        flat = weights.reshape(len(weights), -1)
        scale = (flat.abs().amax(1) / 127).clamp_min(1e-12)
        exact += [scale, start]
        small.append(torch.round(flat / scale[:, None]))
    exact = torch.cat(exact).numpy().astype('<f4')
    small = torch.cat([group.reshape(-1) for group in small]).numpy().astype('i1')
    return layers, exact.tobytes() + small.tobytes()


def unpack(layers, packed):
    """Puts the packed numbers back into a network, so we test the same AI that the page gets."""
    exact_count = sum(2 * layer['to'] for layer in layers if 'to' in layer)
    exact = torch.from_numpy(np.frombuffer(packed, '<f4', exact_count).copy())
    small = torch.from_numpy(np.frombuffer(packed, 'i1', offset=4 * exact_count).copy()).float()
    copy = make_ai()
    for part in copy:
        if isinstance(part, nn.BatchNorm2d):  # already mixed into the weights, so make it do nothing
            nn.init.ones_(part.weight)
            nn.init.zeros_(part.bias)
            part.running_mean.zero_()
            part.running_var.fill_(1 - part.eps)
    parts = list(copy)
    at_exact = at_small = 0
    for i, part in enumerate(parts):
        if isinstance(part, (nn.Conv2d, nn.Linear)):
            groups, count = len(part.weight), part.weight.numel()
            scale = exact[at_exact:at_exact + groups]
            start = exact[at_exact + groups:at_exact + 2 * groups]
            weights = small[at_small:at_small + count].reshape(groups, -1) * scale[:, None]
            part.weight.data.copy_(weights.reshape(part.weight.shape))
            (part if part.bias is not None else parts[i + 1]).bias.data.copy_(start)
            at_exact += 2 * groups
            at_small += count
    return copy.eval()


@torch.no_grad()
def scores(ai, pictures):
    return torch.cat([ai(some) for some in pictures.split(2000)])


def how_sure(ai, rng, doodles):
    """Finds the number that makes "70% sure" mean it's right about 70% of the time."""
    things = np.repeat(np.arange(len(THINGS)), 400)
    pictures = pictures_for(rng, doodles, things, TUNE, amount=1.0)
    raw, answers = scores(ai, pictures), torch.from_numpy(things)
    options = [i / 100 for i in range(30, 200)]
    return min(options, key=lambda option: nn.functional.cross_entropy(raw / option, answers).item())


if __name__ == '__main__':
    # "python train.py 200" is a quick try that shows if everything works. It doesn't replace the AI.
    steps = int(sys.argv[1]) if len(sys.argv) > 1 else STEPS
    torch.manual_seed(1)
    rng = np.random.default_rng(1)
    doodles = load(THINGS, EACH)
    print(f'{EACH * len(THINGS):,} doodles of {len(THINGS)} things', flush=True)
    ai = learn(rng, doodles, steps)
    layers, packed = pack(ai)
    ai = unpack(layers, packed)
    softness = how_sure(ai, rng, doodles)
    if steps < STEPS:
        print('Everything works. This was only a quick try, so the AI in web/app is still the old one.')
    else:
        WEB.mkdir(parents=True, exist_ok=True)
        (WEB / 'ai.bin').write_bytes(packed)
        (WEB / 'ai.json').write_text(json.dumps(
            {'size': SIZE, 'softness': softness, 'layers': layers, 'things': THINGS}, indent=1) + '\n')
        print(f'Done. The AI is {len(packed) / 1000:.0f} KB.')
