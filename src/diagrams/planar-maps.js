import { fastCosine, fastSine } from './fast-math.js';
import { exhibitRandom } from './random.js';

export const henonParameters = { a: 1.4, b: 0.3 };
export const ikedaParameters = { u: 0.9 };
export const tinkerbellParameters = { a: 0.9, b: -0.6013, c: 2, d: 0.5 };

// The forms of a map: its parameters, the middle and the larger side of the attractor in map
// units, and where and how large it is drawn in the world. The first form of every map has
// the scale of the earlier versions, so that shared links show the same part of it. `target`
// is a place in the world where new detail appears at every zoom level.
const dejong = (label, a, b, c, d, middle, size, target) => ({
  label, parameters: { a, b, c, d }, middle, size, scale: 0.56, place: [0, 0], target,
});
const clifford = (label, a, b, c, d, middle, size, scale, target) => ({
  label, parameters: { a, b, c, d }, middle, size, scale, place: [0.15904, 0.06328], target,
});
const single = (parameters, middle, size) => [{ parameters, middle, size, scale: 1, place: middle }];

// Maps of the plane whose orbits are drawn by their density. advance() moves the points with
// the coordinates in the arrays x and y one step ahead; many orbits side by side run several
// times faster than one after the other.
//   start       a random starting point in the basin of the attractor
//   settle      steps until an orbit has come so close to the attractor that it can be drawn
//   streak      steps in which a spot of one pixel is drawn out to a streak of about 30
//               pixels along the attractor, for createStreaks()
export const planarMaps = {
  dejong: {
    settle: 40, streak: 7, start: (random) => [4 * random() - 2, 4 * random() - 2],
    forms: [
      dejong('心臓', 1.4, -2.3, 2.4, -2.1, [0, 0], 4, [-0.0481, 0.0898]),
      dejong('シャボン玉', 2.47, -1.53, -0.91, -2.32, [-0.005, -0.008], 3.99, [0.21235, -0.16809]),
      dejong('ハチドリ', -0.78, -2.93, -1.64, 1.82, [0.092, -0.096], 3.81, [0.40866, 0.09766]),
      dejong('帆', -2.06, -2.8, -0.51, 1.55, [0.003, -0.159], 3.99, [0.23814, 0.92806]),
      dejong('三日月', -2, -2, -1.2, 2, [0, -0.045], 4, [0.15234, 0.186]),
    ],
    advance(x, y, { a, b, c, d }) {
      for (let i = 0; i < x.length; i++) {
        const oldX = x[i], oldY = y[i];
        x[i] = fastSine(a * oldY) - fastCosine(b * oldX);
        y[i] = fastSine(c * oldX) - fastCosine(d * oldY);
      }
    },
  },
  clifford: {
    settle: 40, streak: 11, start: (random) => [4 * random() - 2, 4 * random() - 2],
    forms: [
      clifford('傘', -1.4, 1.6, 1, 0.7, [0.284, 0.113], 3.39, 0.56, [0.67251, 0.50804]),
      clifford('薄絹', 0.66, 1.72, 2.03, 1.49, [1.008, 0.182], 4.62, 0.344, [-0.411, 0.00985]),
      clifford('巻き貝', -1.78, -1.53, -1.09, 1.02, [-0.008, 0.012], 4.16, 0.396, [0.12633, 0.14318]),
      clifford('天球', 2, 2, 1, -1, [0, 0], 4, 0.397, [0.16236, 0.05644]),
      clifford('地層', 1.88, -0.68, -2.18, -2.04, [0.002, -0.616], 6.36, 0.299, [1.04081, -0.03409]),
    ],
    advance(x, y, { a, b, c, d }) {
      for (let i = 0; i < x.length; i++) {
        const oldX = x[i], oldY = y[i];
        x[i] = fastSine(a * oldY) + c * fastCosine(a * oldX);
        y[i] = fastSine(b * oldX) + d * fastCosine(b * oldY);
      }
    },
  },
  henon: {
    settle: 40, start: (random) => [0.2 * random() - 0.1, 0.2 * random() - 0.1],
    forms: single(henonParameters, [-0.006, -0.002], 2.56),
    advance(x, y, { a, b }) {
      for (let i = 0; i < x.length; i++) {
        const oldX = x[i];
        x[i] = 1 - a * oldX * oldX + y[i];
        y[i] = b * oldX;
      }
    },
  },
  ikeda: {
    settle: 80, start: (random) => [random(), -random()],
    forms: single(ikedaParameters, [0.677, -0.665], 3.06),
    advance(x, y, { u }) {
      for (let i = 0; i < x.length; i++) {
        const oldX = x[i], oldY = y[i];
        const angle = 0.4 - 6 / (1 + oldX * oldX + oldY * oldY);
        const cos = fastCosine(angle), sin = fastSine(angle);
        x[i] = 1 + u * (oldX * cos - oldY * sin);
        y[i] = u * (oldX * sin + oldY * cos);
      }
    },
  },
  tinkerbell: {
    settle: 200, streak: 16, start: (random) => [-0.72 + 0.01 * random(), -0.64 + 0.01 * random()],
    forms: single(tinkerbellParameters, [-0.387, -0.499], 2.09),
    advance(x, y, { a, b, c, d }) {
      for (let i = 0; i < x.length; i++) {
        const oldX = x[i], oldY = y[i];
        x[i] = oldX * oldX - oldY * oldY + a * oldX + b * oldY;
        y[i] = 2 * oldX * oldY + c * oldX + d * oldY;
      }
    },
  },
};

export const formChoices = (name) => Object.fromEntries(planarMaps[name].forms.map(({ label }, index) => [index, label]));

// One step of a single point, for checks.
export function planarStep(name, x, y, parameters = planarMaps[name].forms[0].parameters) {
  const xs = new Float64Array([x]), ys = new Float64Array([y]);
  planarMaps[name].advance(xs, ys, parameters);
  return [xs[0], ys[0]];
}

// Returns a function that moves `count` orbits of a map one step ahead. It gives the
// coordinates x and y in map units and the x that each point came from.
export function createOrbits(name, count, seed, parameters = planarMaps[name].forms[0].parameters) {
  const { advance, start, settle } = planarMaps[name];
  const random = exhibitRandom(seed);
  const x = new Float64Array(count), y = new Float64Array(count), before = new Float64Array(count);
  for (let i = 0; i < count; i++) [x[i], y[i]] = start(random);
  for (let i = 0; i < settle; i++) advance(x, y, parameters);
  const orbits = { x, y, before };
  return () => {
    before.set(x);
    advance(x, y, parameters);
    return orbits;
  };
}

// Points of a small part of an attractor. Free orbits rarely visit it, so each visit is used
// for many points: starting `streak` steps earlier, a cloud of them as small as a pixel
// arrives as a fine streak that follows the folds of the attractor.
//   box      [left, bottom, right, top] of the part, in map units
//   spot     the size of the cloud
// Returns a function that writes the coordinates of up to `count` points and where they came
// from into the arrays x, y and before, and returns {found, steps}: how many it wrote,
// `cloud` for each visit, and how many steps the orbits took to find them.
export const cloud = 32;
export function createStreaks(name, count, seed, parameters, [left, bottom, right, top], spot) {
  const { advance, streak } = planarMaps[name];
  const orbits = createOrbits(name, count, seed, parameters), random = exhibitRandom(seed + 1e6);
  // The coordinates of the latest steps, as a ring.
  const pastX = Array.from({ length: streak }, () => new Float64Array(count)), pastY = Array.from({ length: streak }, () => new Float64Array(count));
  let step = 0;
  function remember({ x, y }) {
    pastX[step % streak].set(x);
    pastY[step % streak].set(y);
    step++;
  }
  while (step < streak) remember(orbits());
  // Where the visits began that have not been drawn yet, x and y in turn.
  const waiting = [];
  const patience = 64;
  return (toX, toY, before) => {
    let turns = 0;
    for (; turns < patience && waiting.length < 2 * count / cloud; turns++) {
      const now = orbits(), { x, y } = now, fromX = pastX[step % streak], fromY = pastY[step % streak];
      for (let i = 0; i < count; i++) {
        if (x[i] > left && x[i] < right && y[i] > bottom && y[i] < top) waiting.push(fromX[i], fromY[i]);
      }
      remember(now);
    }
    let found = 0;
    while (waiting.length && found < count) {
      const y = waiting.pop(), x = waiting.pop();
      for (let copy = 0; copy < cloud; copy++, found++) {
        toX[found] = x + spot * (random() + random() - 1);
        toY[found] = y + spot * (random() + random() - 1);
      }
    }
    const lastX = toX.subarray(0, found), lastY = toY.subarray(0, found);
    for (let i = 0; i < streak; i++) {
      if (i === streak - 1) before.set(lastX);
      advance(lastX, lastY, parameters);
    }
    return { found, steps: turns * count };
  };
}
