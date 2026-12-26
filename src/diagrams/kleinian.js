import { insideMaskitSlice, maskitTraces } from './maskit.js';
import {
  abs, add, applyMobius, attractingFixedPoint, circleThrough, closeness, compose, div, identity, inverse, moveCircle, moveDisk, mul, scale, sqrt, sub,
} from './mobius.js';

// Limit sets of two-generator Kleinian groups (Mumford, Series and Wright, "Indra's Pearls").
// Grandma's recipe builds generators a and b from their traces so that the commutator
// abAB is parabolic. The limit set is then a connected curve. It is divided by words in a,
// b, A and B: the arc of a word holds the limit points whose infinite words begin with it,
// and falls into the arcs of the three words that are one letter longer. Round disks, the
// pearls, hang on the curve at every scale and fill its loops.

const I = [0, 1];

// Grandma's recipe for traces ta and tb, taking the root of tab with the given sign.
export function grandmaGenerators(ta, tb, sign = -1) {
  const product = mul(ta, tb);
  const discriminant = sub(mul(product, product), scale(add(mul(ta, ta), mul(tb, tb)), 4));
  const tab = scale((sign > 0 ? add : sub)(product, sqrt(discriminant)), 0.5);
  const z0 = div(mul(sub(tab, [2, 0]), tb), add(sub(mul(tb, tab), scale(ta, 2)), mul(scale(I, 2), tab)));
  const a = [
    scale(ta, 0.5),
    div(add(sub(mul(ta, tab), scale(tb, 2)), scale(I, 4)), mul(add(scale(tab, 2), [4, 0]), z0)),
    div(mul(sub(sub(mul(ta, tab), scale(tb, 2)), scale(I, 4)), z0), sub(scale(tab, 2), [4, 0])),
    scale(ta, 0.5),
  ];
  const b = [scale(sub(tb, scale(I, 2)), 0.5), scale(tb, 0.5), scale(tb, 0.5), scale(add(tb, scale(I, 2)), 0.5)];
  return [a, b, inverse(a), inverse(b)];
}

// Presets: traces of a and b, and which root of the trace equation gives tab.
export const kleinianPresets = [
  { label: '首飾り', ta: [1.87, 0.1], tb: [1.87, -0.1], sign: -1 },
  { label: 'らせんの円盤', ta: [1.95, 0.02], tb: [2, 0], sign: -1 },
  { label: 'ねじれた円盤', ta: [1.8, 0.2], tb: [2, 0], sign: -1 },
];

// If b is parabolic, whole loops of the curve are round. The two disks that touch at the
// fixed point of b are the first pearls, and every word that ends in a or A adds one.
function loopPearls([a, b, A]) {
  const touch = attractingFixedPoint(b);
  const loopAround = (map, other) => {
    const point = applyMobius(map, touch), disk = circleThrough(touch, point, applyMobius(b, point));
    // The rest of the curve, such as this point, lies outside.
    const [x, y] = applyMobius(other, touch), [k, X, Y, K] = disk;
    return k * (x * x + y * y) - 2 * (X * x + Y * y) + K < 0 ? disk.map((value) => -value) : disk;
  };
  const left = loopAround(A, a), right = loopAround(a, A);
  return { first: [left, right].sort((one, other) => one[0] - other[0]), byLetter: [[right], [], [left], []] };
}

// Otherwise a pearl hangs at each point that is fixed by a conjugate of abAB: the largest
// disk that touches the curve there and is not cut by its own images.
function cuspPearls(generators, starts, inside) {
  const [, , c] = generators.reduce(compose), direction = scale(c, 1 / abs(c)), [x, y] = starts[0];
  // The disks that abAB maps to themselves are sums of the fixed point, times their
  // curvature, and one of two opposite lines, one for each side of the curve.
  const point = [1, x, y, x * x + y * y];
  const lineOn = (side) => [0, direction[1] * side, direction[0] * side, 2 * side * (direction[1] * x + direction[0] * y)];
  const diskOn = (line, curvature) => point.map((value, index) => curvature * value + line[index]);
  const line = lineOn(inside(diskOn(lineOn(1), 1000)) ? 1 : -1);
  let curvature = 0;
  // The first images to come near are those by repeated letters, with one more at each end.
  const ends = [identity, ...generators];
  for (const generator of generators) {
    for (let count = 1, power = generator; count <= 40; count++, power = compose(power, generator)) {
      for (const before of ends) for (const after of ends) {
        const map = compose(compose(before, power), after);
        if (abs(sub(applyMobius(map, starts[0]), starts[0])) < 1e-6) continue;
        // The disk and its image touch where their closeness, a quadratic in the curvature, is −1.
        const image = moveCircle(map, point), side = moveCircle(map, line);
        const p = closeness(point, image), q = closeness(point, side) + closeness(line, image), r = closeness(line, side) + 1;
        if (q * q > 4 * p * r) curvature = Math.max(curvature, (-q - Math.sqrt(q * q - 4 * p * r)) / (2 * p));
      }
    }
  }
  const disks = [diskOn(line, curvature)];
  for (let letter = 1; letter < 4; letter++) disks.push(moveCircle(generators[(letter + 1) % 4], disks[letter - 1]));
  return { first: disks, byLetter: disks.map((disk, letter) => [disk, disks[(letter + 3) % 4]]) };
}

// The choice after the presets is a group picked on the Maskit slice; mx and my hold
// Re μ and Im μ in millionths.
export const kleinianSliceChoice = kleinianPresets.length;
export const kleinianScale = 1e6;

const groups = new Map();

// Below the slice the pearls would overlap, as the maps no longer form a discrete group.
// A point from there moves straight up into the slice.
function pickedTraces(x, y) {
  while (!insideMaskitSlice([x, y])) y += 0.005;
  return maskitTraces([x, y]);
}

// group is a preset index, or exhibit options with preset, mx and my. Returns the
// generators [a, b, A, B] and, for each letter k as the last one of a word,
//   starts[k], ends[k]  where the arc of the word k begins and ends
//   middles[k]          the point that repeating the letter leads to
//   pearls              the first pearls, and those that each word adds by its last letter
export function kleinianGroup(group) {
  const options = typeof group === 'number' ? { preset: group } : group;
  const custom = options.preset === kleinianSliceChoice;
  const key = custom ? `${options.mx},${options.my}` : options.preset;
  if (!groups.has(key)) {
    const { ta, tb, sign } = custom
      ? pickedTraces(options.mx / kleinianScale, options.my / kleinianScale)
      : kleinianPresets[options.preset];
    const generators = grandmaGenerators(ta, tb, sign);
    const word = (...letters) => letters.map((letter) => generators[letter & 3]).reduce(compose);
    const letters = [0, 1, 2, 3];
    const starts = letters.map((k) => attractingFixedPoint(word(k, k + 1, k + 2, k + 3)));
    const ends = letters.map((k) => starts[k + 3 & 3]);
    const middles = generators.map(attractingFixedPoint);
    const round = abs(sub(tb, [2, 0])) < 1e-12;
    const result = { generators, starts, ends, middles, round, pearls: { first: [], byLetter: [[], [], [], []] } };
    result.pearls = round ? loopPearls(generators) : cuspPearls(generators, starts, insideOf(result));
    // Keep only the latest picked group besides the presets.
    if (custom) for (const cached of groups.keys()) if (typeof cached === 'string') groups.delete(cached);
    groups.set(key, result);
  }
  return groups.get(key);
}

// Tells whether the center of a small disk lies inside the curve.
function insideOf(group) {
  const outline = [];
  traceLimitSet(group, 0.01, { arc: (x0, y0, x1, y1) => outline.push([x0, y0], [x1, y1]) });
  return ([k, X, Y]) => {
    const x = X / k, y = Y / k;
    let inside = false;
    for (let index = 0; index < outline.length; index++) {
      const [ax, ay] = outline[index], [bx, by] = outline[(index + 1) % outline.length];
      if (ay > y !== by > y && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
    }
    return inside;
  };
}

// Follows the curve once around, in order, until its arcs are smaller than the tolerance.
//   arc(x0, y0, x1, y1, x2, y2, at)   an arc that is not divided further, by three points
//   pearl(k, X, Y, K, at)             a disk, before all smaller ones that touch it
//   hidden(left, bottom, right, top)  whether an arc within this box may be left out
//   gap(x, y)                         the end of an arc that was left out
// `at` is the place along the curve, from 0 to 1. Lengths are in world units.
export function traceLimitSet(group, tolerance, { arc = () => {}, pearl = () => {}, hidden = () => false, gap = () => {} }, most = 1e6) {
  const { generators, starts, ends, middles, round, pearls } = group.generators ? group : kleinianGroup(group);
  const flat = generators.map((map) => Float64Array.from(map.flat()));
  // The matrix of a word and the ends of its arc, for each word that is followed.
  let stack = new Float64Array(14 * 512), top = 0, visited = 0;
  const lasts = [];
  const point = new Float64Array(8);
  function move(at, from, to, map = stack) {
    const x = from[0], y = from[1];
    const nr = map[at] * x - map[at + 1] * y + map[at + 2], ni = map[at] * y + map[at + 1] * x + map[at + 3];
    const dr = map[at + 4] * x - map[at + 5] * y + map[at + 6], di = map[at + 4] * y + map[at + 5] * x + map[at + 7];
    const square = dr * dr + di * di;
    point[to] = (nr * dr + ni * di) / square;
    point[to + 1] = (ni * dr - nr * di) / square;
  }
  function push(from, letter, x0, y0, x1, y1, t0, t1) {
    if (14 * (top + 1) > stack.length) {
      const larger = new Float64Array(2 * stack.length);
      larger.set(stack);
      stack = larger;
    }
    const at = 14 * top, map = flat[letter];
    if (from) {
      for (let row = 0; row < 8; row += 4) {
        const ar = from[row], ai = from[row + 1], br = from[row + 2], bi = from[row + 3];
        stack[at + row] = ar * map[0] - ai * map[1] + br * map[4] - bi * map[5];
        stack[at + row + 1] = ar * map[1] + ai * map[0] + br * map[5] + bi * map[4];
        stack[at + row + 2] = ar * map[2] - ai * map[3] + br * map[6] - bi * map[7];
        stack[at + row + 3] = ar * map[3] + ai * map[2] + br * map[7] + bi * map[6];
      }
    } else stack.set(map, at);
    stack[at + 8] = x0;
    stack[at + 9] = y0;
    stack[at + 10] = x1;
    stack[at + 11] = y1;
    stack[at + 12] = t0;
    stack[at + 13] = t1;
    lasts[top++] = letter;
  }
  for (const [index, disk] of pearls.first.entries()) pearl(...disk, round ? 3 / 8 : (4 - index) / 4);
  // The arcs of the letters follow each other in the order B, A, b, a.
  for (let letter = 0; letter < 4; letter++) push(null, letter, ...starts[letter], ...ends[letter], (3 - letter) / 4, (4 - letter) / 4);
  const word = new Float64Array(8), extended = new Float64Array(8), powers = new Float64Array(8);
  // Close to a point where two round loops touch, very many arcs lie one behind another
  // before the first one that is in the view. Extends the word by the letter as often as the
  // arcs that this passes by are hidden, or returns false if nothing else is left. All powers
  // of a parabolic map are known.
  function skipHidden(letter, x1, y1, mx, my, x2, y2) {
    const step = flat[letter];
    let count = 0;
    for (let trial = 1; trial < 2 ** 40; trial *= 2) {
      powerOf(step, trial);
      move(0, starts[letter], 0, powers);
      move(0, starts[letter + 3 & 3], 2, powers);
      if (!hidden(Math.min(x1, point[0]), Math.min(y1, point[1]), Math.max(x1, point[0]), Math.max(y1, point[1]))
        || !hidden(Math.min(x2, point[2]), Math.min(y2, point[3]), Math.max(x2, point[2]), Math.max(y2, point[3]))) break;
      if (hidden(Math.min(point[0], mx, point[2]), Math.min(point[1], my, point[3]),
        Math.max(point[0], mx, point[2]), Math.max(point[1], my, point[3]))) return false;
      count = trial;
    }
    if (count) {
      powerOf(step, count);
      extended.set(powers);
    }
    return true;
  }
  // Writes the word times the given power of a map with trace 2 to `powers`.
  function powerOf(map, count) {
    for (let row = 0; row < 8; row += 4) {
      for (let column = 0; column < 4; column += 2) {
        let re = 0, im = 0;
        for (let index = 0; index < 4; index += 2) {
          const pr = count * (map[2 * index + column] - (2 * index === 2 * column ? 1 : 0)) + (2 * index === 2 * column ? 1 : 0);
          const pi = count * map[2 * index + column + 1];
          re += word[row + index] * pr - word[row + index + 1] * pi;
          im += word[row + index] * pi + word[row + index + 1] * pr;
        }
        powers[row + column] = re;
        powers[row + column + 1] = im;
      }
    }
  }
  while (top && visited++ < most) {
    const at = 14 * --top, letter = lasts[top], next = letter + 1 & 3, previous = letter + 3 & 3;
    const x0 = stack[at + 8], y0 = stack[at + 9], x3 = stack[at + 10], y3 = stack[at + 11], t0 = stack[at + 12], t1 = stack[at + 13];
    move(at, starts[letter], 0);
    move(at, starts[previous], 2);
    move(at, middles[letter], 4);
    const x1 = point[0], y1 = point[1], x2 = point[2], y2 = point[3], mx = point[4], my = point[5];
    const left = Math.min(x0, x1, x2, x3, mx), right = Math.max(x0, x1, x2, x3, mx);
    const bottom = Math.min(y0, y1, y2, y3, my), above = Math.max(y0, y1, y2, y3, my);
    if (hidden(left, bottom, right, above)) {
      gap(x3, y3);
      continue;
    }
    if (right - left < tolerance && above - bottom < tolerance) {
      arc(x0, y0, mx, my, x3, y3, (t0 + t1) / 2);
      continue;
    }
    for (let index = 0; index < 8; index++) word[index] = stack[at + index];
    const hanging = pearls.byLetter[letter], third = (t1 - t0) / 3;
    for (let index = 0; index < hanging.length; index++) {
      moveDisk(word, hanging[index], point);
      pearl(point[0], point[1], point[2], point[3], round ? (t0 + t1) / 2 : t0 + (index + 1) * third);
    }
    // The arcs are pushed in reverse, so that the first one is followed next.
    push(word, previous, x2, y2, x3, y3, t1 - third, t1);
    // Between two round loops that touch, the arcs only get smaller toward the point where
    // they do. There is nothing more to see once the outer thirds are small.
    const between = round && letter & 1;
    const narrow = between && Math.hypot(x1 - x0, y1 - y0) < tolerance && Math.hypot(x3 - x2, y3 - y2) < tolerance;
    extended.set(word);
    if (!narrow && (!between || skipHidden(letter, x1, y1, mx, my, x2, y2))) {
      move(0, starts[letter], 0, extended);
      move(0, starts[previous], 2, extended);
      push(extended, letter, point[0], point[1], point[2], point[3], t0 + third, t1 - third);
    }
    push(word, next, x0, y0, x1, y1, t0, t0 + third);
  }
  return visited;
}
