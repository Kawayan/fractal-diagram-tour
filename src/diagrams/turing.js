// Turing patterns from the Gray–Scott reaction–diffusion model. Two substances spread at
// different rates; one feeds on the other (A + 2B → 3B) while A is refilled and B decays.
// Depending on the feed and kill rates, B settles into spots, into a maze of stripes, or
// everywhere except in round holes.
//
// The screen patterns mirror one quarter of a tile into a whole tile. Simulating that
// quarter with no flow across its edges makes the mirrored copies meet without seams.

// The screen pattern index of the first kind; the others follow it.
export const turingPattern = 8;

export const turingKinds = [
  { label: '斑点', feed: 0.0367, kill: 0.0649, density: 0.015 },
  { label: '迷路', feed: 0.0545, kill: 0.062, density: 0.03 },
  { label: '網目', feed: 0.039, kill: 0.058, density: 0.02 },
];

// The features are about 17 cells apart, so the quarter holds nine of them in each direction,
// and 6,000 steps let them fill the tile and settle.
const turingSize = 160;
export const turingSteps = 6000;
const stageSteps = 400;

// A state is { a, b, size, steps }: the amounts of both substances on a grid of size × size
// cells with a border of one more cell on each side, and the age of the pattern. It starts
// with patches of B. A fixed seed keeps the pattern the same in every visit and shared link.
export function seedTuring({ density }, size = turingSize, seed = 1) {
  const width = size + 2;
  const a = new Float32Array(width * width).fill(1);
  const b = new Float32Array(width * width);
  let state = seed;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const clamp = (value) => Math.min(size, Math.max(1, value));
  for (let y = 1; y <= size; y++) {
    for (let x = 1; x <= size; x++) {
      if (random() >= density) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const cell = clamp(y + dy) * width + clamp(x + dx);
          a[cell] = 0.5;
          b[cell] = 0.25;
        }
      }
    }
  }
  return { a, b, size, steps: 0 };
}

// The outermost cells of the grid lie on the mirror lines, so the border repeats the cells
// next to them.
function mirrorEdges(cells, size) {
  const width = size + 2;
  cells.copyWithin(0, 2 * width, 3 * width);
  cells.copyWithin((size + 1) * width, (size - 1) * width, size * width);
  for (let row = 0; row < width * width; row += width) {
    cells[row] = cells[row + 2];
    cells[row + size + 1] = cells[row + size - 1];
  }
}

// One time step. The Laplacian counts the sides of a cell 0.2 and its corners 0.05, so the
// sums over the columns to the left, in the middle and to the right can move along a row.
function react(a, b, nextA, nextB, size, feed, kill) {
  const width = size + 2, decay = kill + feed;
  for (let row = width; row <= size * width; row += width) {
    let index = row + 1;
    let outerA0 = a[index - width - 1] + a[index + width - 1], a0 = a[index - 1];
    let outerA1 = a[index - width] + a[index + width], a1 = a[index];
    let outerB0 = b[index - width - 1] + b[index + width - 1], b0 = b[index - 1];
    let outerB1 = b[index - width] + b[index + width], b1 = b[index];
    for (const end = row + size; index <= end; index++) {
      const outerA2 = a[index - width + 1] + a[index + width + 1], a2 = a[index + 1];
      const outerB2 = b[index - width + 1] + b[index + width + 1], b2 = b[index + 1];
      const reaction = a1 * b1 * b1;
      nextA[index] = 0.2 * (outerA1 + a0 + a2) + 0.05 * (outerA0 + outerA2) - reaction + feed * (1 - a1);
      nextB[index] = b1 + 0.5 * (0.2 * (outerB1 + b0 + b2) + 0.05 * (outerB0 + outerB2) - b1) + reaction - decay * b1;
      outerA0 = outerA1; outerA1 = outerA2; a0 = a1; a1 = a2;
      outerB0 = outerB1; outerB1 = outerB2; b0 = b1; b1 = b2;
    }
  }
}

export function growTuring({ feed, kill }, state, steps) {
  const { size } = state;
  let a = state.a.slice(), b = state.b.slice();
  let nextA = new Float32Array(a.length), nextB = new Float32Array(b.length);
  for (let step = 0; step < steps; step++) {
    mirrorEdges(a, size);
    mirrorEdges(b, size);
    react(a, b, nextA, nextB, size, feed, kill);
    [a, nextA] = [nextA, a];
    [b, nextB] = [nextB, b];
  }
  return { a, b, size, steps: state.steps + steps };
}

const texels = 3; // Per cell of the simulation, for a smooth surface

// The cubic B-spline through a row of samples that mirrors at both ends, at some points per
// sample, and its slope per sample. All arrays are read and written every stride-th entry.
function refine(samples, from, stride, size, value, slope, to, toStride) {
  // The spline whose curve passes through the samples has coefficients that two recursions
  // find, one in each direction.
  const pole = Math.sqrt(3) - 2, last = size - 1;
  const c = new Float64Array(size + 3); // Shifted by one, for the mirrored ends
  let sum = 0, power = 1;
  for (let i = 0; i < Math.min(size, 24); i++, power *= pole) sum += power * samples[from + i * stride];
  c[1] = sum;
  for (let i = 1; i < size; i++) c[i + 1] = samples[from + i * stride] + pole * c[i];
  c[size] = pole / (pole * pole - 1) * (c[size] + pole * c[last]);
  for (let i = last; i > 0; i--) c[i] = pole * (c[i + 1] - c[i]);
  c[0] = c[2];
  c[size + 1] = c[last];
  for (let point = 0; point <= last * texels; point++) {
    const i = Math.min(last - 1, Math.floor(point / texels)), t = point / texels - i, s = 1 - t;
    const c0 = c[i], c1 = c[i + 1], c2 = c[i + 2], c3 = c[i + 3];
    value[to + point * toStride] = s * s * s * c0 + (3 * t * t * t - 6 * t * t + 4) * c1
      + (3 * s * s * s - 6 * s * s + 4) * c2 + t * t * t * c3;
    if (slope) {
      slope[to + point * toStride] = 3 * (-s * s * c0 + (3 * t * t - 4 * t) * c1 + (4 * s - 3 * s * s) * c2 + t * t * c3);
    }
  }
}

// The value of every cell as a part of the highest one around it. So the ridges of the branches are
// at about the same height everywhere, and rising water leaves whole branches for as long as possible.
function relativeHeights(cells, size) {
  const reach = 3, far = 4;
  const mirror = (index) => index < 0 ? -index : index >= size ? 2 * (size - 1) - index : index;
  const weights = Array.from({ length: 2 * far + 1 }, (_, index) => Math.exp(-((index - far) ** 2) / 4));
  const total = weights.reduce((sum, weight) => sum + weight);
  // Runs along the rows and leaves the columns in the place of the rows, so that twice covers both.
  const blur = (from) => {
    const to = new Float64Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let d = -far; d <= far; d++) sum += weights[d + far] * from[y * size + mirror(x + d)];
      to[x * size + y] = sum / total;
    }
    return to;
  };
  const highest = new Float64Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let high = 1e-6;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy <= reach * reach + 1) high = Math.max(high, cells[mirror(y + dy) * size + mirror(x + dx)]);
    }
    highest[y * size + x] = high;
  }
  return blur(blur(highest)).map((high, index) => cells[index] / high);
}

// A smooth surface over the quarter tile, from the mirror lines at 0 to those at 1/2, as a table of
// [height, slope to the right, slope upward, relative height]. The height is the amount of B with its
// highest value at 1, and the slopes are in heights per tile.
export function turingSurface({ b, size }) {
  const fine = (size - 1) * texels + 1;
  let high = 1e-6;
  for (const value of b) high = Math.max(high, value);
  const cells = Float64Array.from({ length: size * size }, (_, index) => {
    const x = index % size;
    return b[((index - x) / size + 1) * (size + 2) + x + 1] / high;
  });
  const relative = relativeHeights(cells, size);
  const data = new Float32Array(4 * fine * fine);
  const [rows, across, relativeRows] = [0, 1, 2].map(() => new Float64Array(size * fine));
  for (let y = 0; y < size; y++) {
    refine(cells, y * size, 1, size, rows, across, y * fine, 1);
    refine(relative, y * size, 1, size, relativeRows, undefined, y * fine, 1);
  }
  const [height, upward, right, part] = [0, 1, 2, 3].map(() => new Float64Array(fine));
  const slopeScale = 2 * (size - 1);
  for (let x = 0; x < fine; x++) {
    refine(rows, x, fine, size, height, upward, 0, 1);
    refine(across, x, fine, size, right, undefined, 0, 1);
    refine(relativeRows, x, fine, size, part, undefined, 0, 1);
    for (let y = 0, index = 4 * x; y < fine; y++, index += 4 * fine) {
      data[index] = height[y];
      data[index + 1] = right[y] * slopeScale;
      data[index + 2] = upward[y] * slopeScale;
      data[index + 3] = part[y];
    }
  }
  return { width: fine, height: fine, data };
}

// The next stage of a kind, after a state from the last stage: { state, surface }.
export function turingTile(kind, state) {
  const settings = turingKinds[kind] ?? turingKinds[0];
  const start = state ?? seedTuring(settings);
  const grown = growTuring(settings, start, Math.min(stageSteps, turingSteps - start.steps));
  return { state: grown, surface: turingSurface(grown) };
}
