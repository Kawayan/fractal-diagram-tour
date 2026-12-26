import { batchSize, emptyStream } from '../rendering/raster/density-cells.js';
import { orbitIndex, pickPieces, piecesInPicture, playChaosGame } from './chaos-game.js';
import { fastCosine, fastSine } from './fast-math.js';
import { exhibitRandom } from './random.js';

// Fractal flames after Scott Draves: every map moves the points by an affine map first and
// then bends the plane by a sum of variations. Each point carries a color that moves halfway
// to the color of a map whenever the map is taken.

// The variations. Each adds its image of the points (u, v), times a weight, to x and y.
const variations = {
  linear(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      x[i] += weight * u[i];
      y[i] += weight * v[i];
    }
  },
  sinusoidal(u, v, x, y, count, weight, pace) {
    for (let i = 0; i < count; i++) {
      x[i] += weight * fastSine(pace * u[i]);
      y[i] += weight * fastSine(pace * v[i]);
    }
  },
  swirl(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      const square = u[i] * u[i] + v[i] * v[i], sin = weight * fastSine(square), cos = weight * fastCosine(square);
      x[i] += u[i] * sin - v[i] * cos;
      y[i] += u[i] * cos + v[i] * sin;
    }
  },
  handkerchief(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      const radius = Math.sqrt(u[i] * u[i] + v[i] * v[i]), sin = weight * fastSine(radius), cos = weight * fastCosine(radius);
      x[i] += u[i] * cos + v[i] * sin;
      y[i] += v[i] * cos + u[i] * sin;
    }
  },
  blade(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      const radius = Math.sqrt(u[i] * u[i] + v[i] * v[i]), sin = fastSine(radius), cos = fastCosine(radius);
      x[i] += weight * u[i] * (cos + sin);
      y[i] += weight * u[i] * (cos - sin);
    }
  },
  bubble(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      const factor = 4 * weight / (u[i] * u[i] + v[i] * v[i] + 4);
      x[i] += factor * u[i];
      y[i] += factor * v[i];
    }
  },
  eyefish(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      const factor = 2 * weight / (Math.sqrt(u[i] * u[i] + v[i] * v[i]) + 1);
      x[i] += factor * u[i];
      y[i] += factor * v[i];
    }
  },
  // z / (1 + first z + second z²) in complex numbers.
  curl(u, v, x, y, count, weight, [first, second]) {
    for (let i = 0; i < count; i++) {
      const a = 1 + first * u[i] + second * (u[i] * u[i] - v[i] * v[i]), b = first * v[i] + 2 * second * u[i] * v[i];
      const factor = weight / (a * a + b * b + 1e-9);
      x[i] += factor * (u[i] * a + v[i] * b);
      y[i] += factor * (v[i] * a - u[i] * b);
    }
  },
  // One of the two square roots of z / |z|², by the sign of the weight.
  root(u, v, x, y, count, weight) {
    for (let i = 0; i < count; i++) {
      const radius = Math.sqrt(u[i] * u[i] + v[i] * v[i]) + 1e-12, factor = weight / radius;
      x[i] += factor * Math.sqrt(Math.max(0, 0.5 * (radius + u[i])));
      y[i] += factor * Math.sqrt(Math.max(0, 0.5 * (radius - u[i]))) * (v[i] < 0 ? -1 : 1);
    }
  },
};

const u = new Float64Array(batchSize), v = new Float64Array(batchSize);

function createMap({ share, matrix: [a, b, c, d, e, f], bend, color }, turn) {
  const steps = bend.map(([name, weight, values]) => ({ add: variations[name], weight, values }));
  const cos = Math.cos(turn), sin = Math.sin(turn);
  // Moves the first `count` points of x and y.
  function apply(x, y, count) {
    for (let i = 0; i < count; i++) {
      u[i] = a * x[i] + b * y[i] + e;
      v[i] = c * x[i] + d * y[i] + f;
    }
    x.fill(0, 0, count);
    y.fill(0, 0, count);
    for (const { add, weight, values } of steps) add(u, v, x, y, count, weight, values);
    if (turn === 0) return;
    for (let i = 0; i < count; i++) {
      const oldX = x[i];
      x[i] = cos * oldX - sin * y[i];
      y[i] = sin * oldX + cos * y[i];
    }
  }
  const nearX = new Float64Array(batchSize), nearY = new Float64Array(batchSize);
  function move({ x, y, hue }, from, to, stride, shift) {
    for (let n = from; n < to; n++) {
      const i = orbitIndex(n, stride, shift);
      nearX[n - from] = x[i];
      nearY[n - from] = y[i];
    }
    apply(nearX, nearY, to - from);
    for (let n = from; n < to; n++) {
      const i = orbitIndex(n, stride, shift);
      x[i] = nearX[n - from];
      y[i] = nearY[n - from];
      hue[i] = 0.5 * (hue[i] + color);
    }
  }
  return { share, color, apply, move };
}

// The two maps of the earlier versions, turned to all sides.
const spokes = (count, bend) => Array.from({ length: count }, (_, index) => {
  const angle = index * 2 * Math.PI / count, cos = Math.cos(angle), sin = Math.sin(angle);
  return { share: 1, matrix: [0.54 * cos, -0.54 * sin, 0.54 * sin, 0.54 * cos, 0.61 * cos, 0.61 * sin], bend, color: (index + 0.5) / count };
});

// The figures. `turns` is the number of directions in which every map is taken. `scale`
// and `middle` place the figure in the world; `size` is its larger side in the world. For
// the exposure, `floor` and `white` are relative to points spread evenly over that square.
export const flames = [
  { label: '炎', turns: 1, scale: 1, middle: [0, 0], size: 2.4, floor: 0.4, white: 9, growth: 0.22, maps: spokes(3, [['swirl', 1]]) },
  {
    label: '花弁', turns: 1, scale: 1, middle: [0, 0], size: 2.4, floor: 0.4, white: 9, growth: 0.1,
    maps: spokes(5, [['linear', 0.7], ['sinusoidal', 0.3, 2.4]]),
  },
  {
    label: 'ガラス玉', turns: 5, scale: 1.3, middle: [0, 0], size: 2.4, floor: 0.12, white: 22, growth: 0.2,
    maps: [
      { share: 0.553, matrix: [-0.59, -0.15, 0.062, -0.684, 0.179, -0.127], bend: [['bubble', 0.752]], color: 0 },
      { share: 0.672, matrix: [0.818, -0.211, 0.397, 0.754, 0.993, 0.681], bend: [['bubble', 0.954]], color: 1 },
    ],
  },
  {
    label: '羽', turns: 1, scale: 0.51, middle: [0, 0], size: 2.4, floor: 0.12, white: 22, growth: 0.25,
    maps: [
      { share: 0.613, matrix: [0.631, 0.188, -0.051, 0.698, 0.019, 0.033], bend: [['linear', 0.955]], color: 0 },
      { share: 0.3735, matrix: [0.456, -0.121, 0.47, 0.331, -0.321, -0.19], bend: [['root', 1.053]], color: 1 },
      { share: 0.3735, matrix: [0.456, -0.121, 0.47, 0.331, -0.321, -0.19], bend: [['root', -1.053]], color: 1 },
    ],
  },
  {
    label: 'くらげ', turns: 7, scale: 0.59, middle: [0, 0], size: 2.4, floor: 0.12, white: 25, growth: 0.1,
    maps: [
      { share: 0.61, matrix: [-0.151, -0.588, 0.573, -0.116, 1.071, 0.076], bend: [['swirl', 0.726]], color: 0 },
      { share: 0.87, matrix: [-0.434, 0.338, -0.19, -0.415, 0.033, -0.003], bend: [['curl', 0.551, [0.813, 0.141]], ['bubble', 0.373]], color: 1 / 3 },
      { share: 0.499, matrix: [0.568, 0.849, -0.596, 0.637, -0.068, 0.839], bend: [['eyefish', 1.076]], color: 2 / 3 },
      { share: 1.032, matrix: [0.384, -0.422, 0.661, 0.279, 0.531, 1.081], bend: [['handkerchief', 0.9], ['linear', 0.466]], color: 1 },
    ],
  },
  {
    label: '星', turns: 5, scale: 0.95, middle: [0, 0], size: 2.4, floor: 0.12, white: 25, growth: 0.15,
    maps: [
      { share: 0.372, matrix: [0.869, -0.176, 0.41, 0.595, -0.244, -0.3], bend: [['handkerchief', 0.827]], color: 0 },
      { share: 0.412, matrix: [0.37, -0.536, 0.306, 0.373, -0.538, 0.507], bend: [['curl', 0.658, [-0.379, 0.461]], ['blade', 0.491]], color: 1 },
    ],
  },
];

const systems = new Map();

// The maps of a flame in all directions, and points spread over the figure, by which the
// boxes of its pieces are found.
export function flameSystem(preset) {
  if (systems.has(preset)) return systems.get(preset);
  const { maps, turns } = flames[preset];
  const total = turns * maps.reduce((sum, { share }) => sum + share, 0);
  const all = maps.flatMap((map) => Array.from({ length: turns }, (_, turn) => createMap({ ...map, share: map.share / total }, 2 * Math.PI * turn / turns)));
  const { orbits: { x, y }, step } = flameOrbits(all, 999);
  // The outermost points in several directions, and some between them.
  const probes = Array.from({ length: 24 }, (_, index) => [x[index], y[index]]);
  const directions = 24, rim = [];
  for (let turn = 0; turn < 40; turn++) {
    step();
    const direction = turn % directions, cos = Math.cos(2 * Math.PI * direction / directions), sin = Math.sin(2 * Math.PI * direction / directions);
    let farthest = -Infinity, found = 0;
    for (let i = 0; i < batchSize; i++) {
      const reach = x[i] * cos + y[i] * sin;
      if (reach > farthest) [farthest, found] = [reach, i];
    }
    rim.push([x[found], y[found]]);
  }
  probes.push(...rim);
  const system = { maps: all, probes: [Float64Array.from(probes, ([value]) => value), Float64Array.from(probes, ([, value]) => value)] };
  systems.set(preset, system);
  return system;
}

function flameOrbits(maps, seed) {
  const random = exhibitRandom(seed);
  const orbits = { x: new Float64Array(batchSize), y: new Float64Array(batchSize), hue: new Float64Array(batchSize).fill(0.5) };
  for (let i = 0; i < batchSize; i++) {
    orbits.x[i] = random() - 0.5;
    orbits.y[i] = random() - 0.5;
  }
  const step = playChaosGame(maps, orbits, random);
  for (let i = 0; i < 50; i++) step();
  return { orbits, step };
}

// Streams of points of a flame in a view.
export async function flamePoints(preset, { left, top, step }, width, height, { quick = false, pause }) {
  const { scale, middle } = flames[preset];
  const { maps, probes } = flameSystem(preset);
  const across = scale / step, columnOffset = (middle[0] - left) / step, rowOffset = (top - middle[1]) / step;
  // A piece is given by the word of the maps that lead to it, the last one first.
  const split = ({ word, share }) => maps.map((map) => ({ word: [...word, map], share: share * map.share }));
  const x = new Float64Array(batchSize), y = new Float64Array(batchSize), hue = new Float64Array(batchSize);
  const columns = new Float64Array(probes[0].length), rows = new Float64Array(probes[0].length);
  function outline({ word }) {
    columns.set(probes[0]);
    rows.set(probes[1]);
    for (let k = word.length - 1; k >= 0; k--) word[k].apply(columns, rows, columns.length);
    for (let i = 0; i < columns.length; i++) {
      columns[i] = columns[i] * across + columnOffset;
      rows[i] = rowOffset - rows[i] * across;
    }
    return [columns, rows];
  }
  const pieces = await piecesInPicture({ word: [], share: 1 }, split, outline, 0.05, width, height, quick ? 800 : 5000, pause);
  if (!pieces) return;
  if (!pieces.length) return () => emptyStream;
  const share = pieces.reduce((sum, piece) => sum + piece.share, 0);
  return (stream) => {
    const { orbits, step: move } = flameOrbits(maps, 1000 + stream);
    const next = pickPieces(pieces, stream);
    return ({ columns, rows, hues }) => {
      move();
      const { word } = next();
      x.set(orbits.x);
      y.set(orbits.y);
      hue.set(orbits.hue);
      for (let k = word.length - 1; k >= 0; k--) {
        word[k].apply(x, y, batchSize);
        const { color } = word[k];
        for (let i = 0; i < batchSize; i++) hue[i] = 0.5 * (hue[i] + color);
      }
      for (let i = 0; i < batchSize; i++) {
        columns[i] = x[i] * across + columnOffset;
        rows[i] = rowOffset - y[i] * across;
        hues[i] = hue[i];
      }
      return batchSize / share;
    };
  };
}

export function flameExposure(preset) {
  const { size, floor, white, growth } = flames[preset], area = size * size;
  return { floor: floor / area, white: white / area, growth, cell: 3 / 900 };
}
