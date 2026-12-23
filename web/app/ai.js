// The AI. It runs right here in the page, so your drawing never goes to a server.
//
// It's a small neural network: about 175,000 numbers that it learned by looking at doodles.
// Those numbers are in ai.bin. The list of steps, and the things it knows, are in ai.json.
// To see how it learned them, look in the train/ folder.

import { paint } from './pixels.js';

// Takes the two files and gives back a function. Give that function some lines, and it tells
// you what it thinks they are: a list like [{ thing: 'horse', sure: 0.93 }, ...], best guess first.
export function wakeUp({ size, softness, layers, things }, file) {
  // First in the file: for each layer, a scale and a starting value for each group, as normal
  // numbers. After those come all the learned numbers, one byte each, to keep the file small.
  const learned = layers.filter((layer) => layer.to);
  const exactCount = learned.reduce((sum, layer) => sum + 2 * layer.to, 0);
  const smallCount = learned.reduce((sum, layer) => sum + layer.to * numbersPerGroup(layer), 0);
  if (file.byteLength !== exactCount * 4 + smallCount) throw new Error('The AI file is not complete');
  const exact = new Float32Array(file, 0, exactCount);
  const small = new Int8Array(file, exactCount * 4);

  let atExact = 0;
  let atSmall = 0;
  const steps = layers.map((layer) => {
    if (!layer.to) return layer;
    const each = numbersPerGroup(layer);
    const scales = exact.subarray(atExact, atExact += layer.to);
    const start = exact.subarray(atExact, atExact += layer.to);
    const weights = Float32Array.from(small.subarray(atSmall, atSmall += layer.to * each),
      (number, i) => number * scales[Math.floor(i / each)]);
    return { ...layer, start, weights };
  });

  return (lines) => {
    let picture = { maps: paint(lines, size), count: 1, side: size };
    for (const step of steps) picture = DO[step.kind](picture, step);

    // Turn the scores into chances that add up to 1.
    const scores = Array.from(picture.maps, (score) => score / softness);
    const best = Math.max(...scores);
    const powers = scores.map((score) => Math.exp(score - best));
    const total = powers.reduce((sum, power) => sum + power, 0);
    return things
      .map((thing, i) => ({ thing, sure: powers[i] / total }))
      .sort((a, b) => b.sure - a.sure);
  };
}

const numbersPerGroup = (layer) => layer.from * (layer.size ?? 1) ** 2;

// Between steps, the AI holds a stack of small square pictures. Each one shows where in the
// drawing it found a certain shape. "count" is how many there are and "side" is how wide they are.
const DO = {
  // Slide a little window over the pictures and look for shapes. (People call this a convolution.)
  look({ maps, side }, { from, to, size, step, weights, start }) {
    const edge = size >> 1;
    const newSide = Math.ceil(side / step);
    const found = new Float32Array(to * newSide * newSide);
    let at = 0;
    for (let shape = 0; shape < to; shape++) {
      const out = found.subarray(shape * newSide * newSide, (shape + 1) * newSide * newSide);
      out.fill(start[shape]);
      for (let map = 0; map < from; map++) {
        for (let down = -edge; down <= edge; down++) {
          for (let right = -edge; right <= edge; right++) {
            const weight = weights[at++];
            for (let y = 0; y < newSide; y++) {
              const row = y * step + down;
              if (row < 0 || row >= side) continue;
              const rowStart = (map * side + row) * side + right;
              // Skip the spots where the window hangs over the edge.
              const firstX = right < 0 ? Math.ceil(-right / step) : 0;
              const lastX = Math.min(newSide - 1, Math.floor((side - 1 - right) / step));
              for (let x = firstX; x <= lastX; x++) {
                out[y * newSide + x] += weight * maps[rowStart + x * step];
              }
            }
          }
        }
      }
      // "Didn't find it" is the lowest answer there is.
      for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
    }
    return { maps: found, count: to, side: newSide };
  },

  // Make every picture half as big. Of each 2 by 2 pixels, keep the strongest.
  shrink({ maps, count, side }) {
    const half = side >> 1;
    const smaller = new Float32Array(count * half * half);
    for (let map = 0; map < count; map++) {
      for (let y = 0; y < half; y++) {
        for (let x = 0; x < half; x++) {
          const at = (map * side + 2 * y) * side + 2 * x;
          smaller[(map * half + y) * half + x] = Math.max(maps[at], maps[at + 1], maps[at + side], maps[at + side + 1]);
        }
      }
    }
    return { maps: smaller, count, side: half };
  },

  // By now it doesn't matter where a shape was, only how much of it there is.
  average({ maps, count, side }) {
    const area = side * side;
    const amounts = new Float32Array(count);
    for (let i = 0; i < maps.length; i++) amounts[Math.floor(i / area)] += maps[i] / area;
    return { maps: amounts, count, side: 1 };
  },

  // Every shape votes for or against every thing the AI knows.
  decide({ maps }, { from, to, weights, start }) {
    const votes = Float32Array.from(start);
    for (let thing = 0; thing < to; thing++) {
      for (let shape = 0; shape < from; shape++) votes[thing] += weights[thing * from + shape] * maps[shape];
    }
    return { maps: votes, count: to, side: 1 };
  },
};
