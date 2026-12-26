import { exhibitRandom } from './random.js';

const damping = 0.008, limiting = 0.05;

// The figures of the map by their coefficient μ: the middle and the size of the figure in map
// units, and where and how large it is drawn in the world. The three with the scale 0.1 are
// those of the earlier versions, so that shared links show the same part of them.
const placed = (mu, label, middle, size, target) => ({
  mu, label, middle, size, target, scale: 2.5 / Math.max(...size), place: [0.173, -0.218],
});
const original = (mu, label, middle, size, target) => ({
  mu, label, middle, size, target, scale: 0.1, place: [0.1 * middle[0], 0.1 * middle[1]],
});
export const gumowskiMiraForms = [
  placed(-0.27, '七枚の翼', [1.4, 0.19], [16.7, 16.4], [0.33402818878471285, 0.9115092194172612]),
  original(-0.48, '三枚の羽根', [1.73, -2.18], [25.5, 21.9], [0.2715679086723779, -0.8129039178440602]),
  placed(0.25, '五つの目', [1.2, 0.06], [13.2, 11.8], [0.6891061272733228, 0.32239473804736196]),
  placed(-0.07, '四枚の翅', [1.69, 0.19], [15.9, 15.6], [0.4833885229727807, -0.5334308529365873]),
  placed(0.61, '七つの貝', [1.72, 0.2], [15.7, 12.6], [-0.47, 0.4]),
  placed(-0.55, '三つの扇', [3.73, -0.83], [26.1, 22.9], [0.1604334921044045, -0.031183159468707533]),
  original(-0.4, '重なる葉', [1.25, -0.27], [16.8, 16.2], [-0.12911676921685933, -0.4389678092667622]),
  original(-0.18, '伸びる角', [1.53, -0.13], [18.1, 17.7], [-0.4576077867874633, 0.4197633957532959]),
];
export const gumowskiMiraParameters = gumowskiMiraForms.map(({ mu }) => mu);

export function gumowskiMiraStep(x, y, mu) {
  const bend = 2 * (1 - mu), square = x * x;
  const nextX = y + damping * (1 - limiting * y * y) * y + mu * x + bend * square / (1 + square);
  const nextSquare = nextX * nextX;
  return [nextX, -x + mu * nextX + bend * nextSquare / (1 + nextSquare)];
}

// For some μ all orbits end in a few points. The figure is what they draw on their way, so
// every orbit is followed from a random place near the middle for a limited time only.
const firstStep = 200, lastStep = 3000;

// Returns a function that moves `count` orbits one step ahead and gives their coordinates.
export function gumowskiMiraOrbits(mu, count, seed) {
  const random = exhibitRandom(seed), bend = 2 * (1 - mu);
  const x = new Float64Array(count), y = new Float64Array(count), orbits = { x, y };
  let steps = lastStep;
  function advance() {
    for (let i = 0; i < count; i++) {
      const oldX = x[i], oldY = y[i], square = oldX * oldX;
      const nextX = oldY + damping * (1 - limiting * oldY * oldY) * oldY + mu * oldX + bend * square / (1 + square);
      const nextSquare = nextX * nextX;
      x[i] = nextX;
      y[i] = -oldX + mu * nextX + bend * nextSquare / (1 + nextSquare);
    }
    steps++;
  }
  return () => {
    if (steps >= lastStep) {
      for (let i = 0; i < count; i++) {
        x[i] = 2 * random() - 1;
        y[i] = 2 * random() - 1;
      }
      for (steps = 0; steps < firstStep;) advance();
    }
    advance();
    return orbits;
  };
}

// The step back as renderPullBack() needs it: the earlier point, its derivatives and the
// logarithm of the change of area.
export function gumowskiMiraInverse(mu) {
  const bend = 2 * (1 - mu);
  return (x, y, to) => {
    const square = x * x, share = 1 / (1 + square);
    const oldX = mu * x + bend * square * share - y, slope = mu + 2 * bend * x * share * share;
    const oldSquare = oldX * oldX, oldShare = 1 / (1 + oldSquare);
    const oldSlope = mu + 2 * bend * oldX * oldShare * oldShare;
    // y + damping * (1 - limiting * y²) * y has to be `sum`. One step of Newton's method after
    // two good guesses solves that far below the size of a pixel.
    const sum = x - mu * oldX - bend * oldSquare * oldShare;
    let oldY = sum - damping * (1 - limiting * sum * sum) * sum;
    oldY = sum - damping * (1 - limiting * oldY * oldY) * oldY;
    oldY -= (oldY + damping * (1 - limiting * oldY * oldY) * oldY - sum) / (1 + damping * (1 - 3 * limiting * oldY * oldY));
    const growth = damping * (1 - 3 * limiting * oldY * oldY), area = 1 / (1 + growth);
    to[0] = oldX;
    to[1] = oldY;
    to[2] = slope;
    to[3] = -1;
    to[4] = (1 - oldSlope * slope) * area;
    to[5] = oldSlope * area;
    // The first terms of the logarithm are enough for changes this small.
    to[6] = growth * (growth * (0.5 - growth / 3) - 1);
  };
}
