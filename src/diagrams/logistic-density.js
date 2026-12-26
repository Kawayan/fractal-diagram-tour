import { cycleAtFork, cyclePoints } from './logistic-cycles.js';
import { findCycle } from './logistic-orbits.js';

const letters = [0]; // one factor for every step of the orbits
const bins = 2048, arrivalBins = 256, longestCycle = 256;
// How much of the light is left after each step on the way to a stable cycle.
const fading = 0.65;

// Where the orbits of the logistic map x → r x (1 − x) stay for good, for the factors within
// `spread` of r: either `cycle`, the points of a stable cycle as cyclePoints gives them, or
// `shares`, the share of the time spent below each of many equal steps of x.
export function logisticColumn(r, spread, samples) {
  const found = {};
  let u = 0;
  for (const [steps, near] of [[1200, 3e-3], [12000, 1e-2]]) {
    for (let i = 0; i < steps; i++) u = 1 - r / 2 * (1 - u * u);
    // A window narrower than the spread gives way to the chaos around it.
    if (findCycle(letters, r, r, u, longestCycle, found, near) && Math.abs(found.gradientA) * spread < 1) {
      return { cycle: cyclePoints(r, spread, (1 - u) / 2, found.period) };
    }
  }
  const cycle = cycleAtFork(r, spread, (1 - u) / 2);
  if (cycle) return { cycle };
  return { shares: settle(r, orbitShares(r, spread, samples), 1, 3), peakBins: binsAtPeaks(r) };
}

// The shares of the orbits on their way there, from a uniform start and with weights that
// fade from step to step.
export const logisticArrivals = (r) => ({ shares: settle(r, new Float64Array(arrivalBins + 1), fading, 12), fades: true });

// Carries shares on by some steps of the map. Below x are the orbits that came from below
// its lower preimage or from above its upper one.
const settleBins = new Int32Array(bins + 1), settleParts = new Float64Array(bins + 1);

function settle(r, start, weight, steps) {
  const bins = start.length - 1;
  for (let bin = 0; bin <= bins; bin++) {
    const at = bins * (0.5 - Math.sqrt(Math.max(0, 0.25 - bin / bins / r)));
    settleBins[bin] = Math.floor(at);
    settleParts[bin] = at - settleBins[bin];
  }
  const uniform = weight < 1 ? 2 / bins : 0;
  let shares = start, next = new Float64Array(bins + 1);
  for (let step = 0; step < steps; step++) {
    const total = shares[bins];
    for (let bin = 1; bin <= bins; bin++) {
      const below = settleBins[bin], part = settleParts[bin], above = bins - below;
      next[bin] = weight * (total + uniform * (below + part) + (1 - part) * (shares[below] - shares[above])
        + part * (shares[below + 1] - shares[above - 1]));
    }
    [shares, next] = [next, shares];
  }
  return shares;
}

function orbitShares(r, spread, samples) {
  const shares = new Float64Array(bins + 1), rounds = Math.ceil(samples / 4);
  // The factor wanders within the spread, so what is finer than that blurs as it should.
  let a = 0.31, b = 0.47, c = 0.63, d = 0.79, random = 1;
  const lowest = r - spread, range = (Math.min(4, r + spread) - lowest) / 4294967296;
  for (let i = -100; i < rounds; i++) {
    random = Math.imul(random, 1664525) + 1013904223 | 0;
    const factor = lowest + (random >>> 0) * range;
    a = factor * a * (1 - a);
    b = factor * b * (1 - b);
    c = factor * c * (1 - c);
    d = factor * d * (1 - d);
    if (i < 0) continue;
    shares[1 + Math.floor(a * bins)]++;
    shares[1 + Math.floor(b * bins)]++;
    shares[1 + Math.floor(c * bins)]++;
    shares[1 + Math.floor(d * bins)]++;
  }
  for (let bin = 1; bin <= bins; bin++) shares[bin] = shares[bin - 1] + shares[bin] / (4 * rounds);
  return shares;
}

// Next to the end of a period doubling, neighboring orbits part so slowly that the shares
// would have to be followed back too far for a close view. There the time spent in each of
// `rows` steps of x below `top` is counted. Returns its density, or nothing where the orbits
// part fast or hardly ever visit these rows.
export function logisticRows(r, spread, samples, top, step, rows) {
  if (step * bins > 0.5) return undefined;
  const stretching = meanStretching(r);
  if (stretching > 0.2) return undefined;
  // Where the shares are good enough too, a few visits would only add noise.
  const leastVisits = rows * (stretching < 0.1 ? 1 : 24);
  const visited = new Float32Array(rows), rounds = 32, length = Math.ceil(samples / (4 * rounds));
  const lowest = r - spread, range = Math.min(4, r + spread) - lowest;
  const tremble = range / 16, visit = (x) => {
    const row = (top - x) / step + 0.5;
    if (row < 0 || row >= rows) return;
    visited[row | 0]++;
    visits++;
  };
  let visits = 0, round = 0;
  // Each round follows four orbits with a factor of their own. It trembles a little, or the
  // cycles of windows far narrower than the spread would show as single bright dots.
  while (round < rounds && visits < 30 * rows) {
    const own = lowest + (round * 0.6180339887498949 % 1) * range;
    let a = 0.31, b = 0.47, c = 0.63, d = 0.79, random = round;
    for (let i = -600; i < length; i++) {
      random = Math.imul(random, 1664525) + 1013904223 | 0;
      const factor = Math.min(4, own + random / 2147483648 * tremble);
      a = factor * a * (1 - a);
      b = factor * b * (1 - b);
      c = factor * c * (1 - c);
      d = factor * d * (1 - d);
      if (i < 0) continue;
      visit(a);
      visit(b);
      visit(c);
      visit(d);
    }
    round++;
    if (visits < leastVisits * round / rounds) return undefined;
  }
  const density = new Float32Array(rows), scale = 1 / (4 * round * length * step);
  for (let row = 0; row < rows; row++) {
    const count = visited[row], above = visited[Math.max(0, row - 1)], below = visited[Math.min(rows - 1, row + 1)];
    const further = visited[Math.max(0, row - 2)] + visited[Math.min(rows - 1, row + 2)];
    // Differences within the noise are smoothed, lines and edges stay as they are.
    const mean = (6 * count + 4 * (above + below) + further) / 16;
    density[row] = scale * (Math.abs(count - mean) < 2.5 * Math.sqrt(mean) ? mean : count);
  }
  return density;
}

// The Lyapunov exponent at r.
function meanStretching(r) {
  let x = 0.5, sum = 0;
  for (let i = -500; i < 1500; i++) {
    x = r * x * (1 - x);
    if (i >= 0) sum += Math.log(Math.abs(r * (1 - 2 * x)) + 1e-300);
  }
  return sum / 1500;
}

// Marks the bins next to the first images of the turning point, where the density changes
// by more than the bins can show.
function binsAtPeaks(r) {
  const marks = new Uint8Array(bins + 1);
  let x = 0.5;
  for (let i = 0; i < 8; i++) {
    x = r * x * (1 - x);
    marks.fill(1, Math.max(0, Math.floor(x * bins) - 3), Math.floor(x * bins) + 4);
  }
  return marks;
}

// The share of the time an orbit spends from x to x + width, on average over the factors
// within `spread` of r. It equals the share spent in the two intervals that the map takes
// there, and in the intervals before those. Going back `steps` steps, the noise of the coarse
// shares averages out, while the sharp edges and peaks, the images of the turning point
// x = 1/2, come out exactly.
export function logisticShare(column, r, spread, x, width, steps) {
  ({ shares, peakBins, fades } = column);
  resolution = shares.length - 1;
  inverse = 1 / r;
  range = 2 * spread;
  return shareOf(x, width, 0, steps);
}

// What stays the same in all steps back for one share.
let shares, peakBins, fades, resolution, inverse, range;

// `slope` is the derivative by r of the place of the interval.
function shareOf(x, width, slope, steps) {
  if (x >= 1 || x + width <= 0) return 0;
  const bin = x > 0 ? x * resolution | 0 : 0;
  if (!fades && !(shares[Math.min(resolution, (x + width) * resolution + 1 | 0)] > shares[bin])) return 0;
  // Near a peak the bins are too coarse, so it goes further back until it is away from them.
  if (steps <= 0 && (fades || steps <= -8 || !peakBins[bin])) return shareWithin(x, width);

  // The orbit gets here from 1/2 ± √outside, up to 1/2 ± √inside.
  const outside = 0.25 - x * inverse, inside = 0.25 - (x + width) * inverse, change = (x * inverse - slope) * inverse;
  const smear = Math.abs(change) * range;
  // The coarse shares are averages over the factors already.
  if (!fades && smear > 2 / resolution) return shareWithin(x, width);
  let outer, inner, size;
  if (inside > 2 * smear || smear < 1e-3 * width) {
    if (outside <= 0) return 0;
    outer = Math.sqrt(outside);
    inner = inside > 0 ? Math.sqrt(inside) : 0;
    size = inner ? width * inverse / (outer + inner) : outer;
  } else {
    // An image of the turning point passes the interval, or comes close, as r changes.
    if (outside <= -smear / 2) return 0;
    outer = meanRoot(outside, smear);
    inner = meanRoot(inside, smear);
    size = outer - inner;
    if (!(size > 0)) return 0;
  }
  const turn = change / (2 * outer);
  const share = shareOf(0.5 - outer, size, -turn, steps - 1) + shareOf(0.5 + inner, size, turn, steps - 1);
  return fades ? fading * (2 * size + share) : share;
}

// The mean of the square root (zero for negative numbers) over a range around a number.
function meanRoot(middle, range) {
  const high = middle + range / 2, low = middle - range / 2;
  return high <= 0 ? 0 : (high * Math.sqrt(high) - (low > 0 ? low * Math.sqrt(low) : 0)) / (1.5 * range);
}

function shareWithin(x, width) {
  if (width * resolution > 0.5) return shareBelow(x + width) - shareBelow(x);
  // Interpolates the density between the middles of the bins.
  const at = Math.max(0, Math.min(resolution - 1.001, (x + width / 2) * resolution - 0.5)), bin = at | 0;
  const first = shares[bin + 1] - shares[bin], second = shares[bin + 2] - shares[bin + 1];
  return width * resolution * (first + (at - bin) * (second - first));
}

function shareBelow(x) {
  const at = Math.max(0, Math.min(resolution, x * resolution)), bin = Math.min(resolution - 1, at | 0);
  return shares[bin] + (at - bin) * (shares[bin + 1] - shares[bin]);
}
