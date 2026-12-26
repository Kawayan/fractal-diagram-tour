import { smooth } from './smooth.js';

// The substitution 0→01, 1→02, 2→0 turns a letter 0 into a word that grows by the Tribonacci
// constant β. The projection of its prefixes along the growing direction multiplies by the
// complex root α of x³ = x² + x + 1 with every substitution, and its three letters are the
// steps 1, α − 1 and 1/α. Hence the region R of the prefixes before a letter 0, and those
// before the letters 1 and 2, consist of smaller copies of R:
//   R = αR ∪ (α + α²R) ∪ (α + α² + α³R),   R₁ = 1 + αR,   R₂ = 1 + α + α²R.
const beta = 1.839286755214161;
const real = (1 - beta) / 2, imaginary = Math.sqrt(1 / beta - real ** 2);
export const inverseReal = beta * real, inverseImaginary = -beta * imaginary; // 1/α
export const shrink = Math.sqrt(1 / beta), turn = Math.atan2(imaginary, real); // the modulus and argument of α

// The fractal tiles the plane, shifted by the differences of its steps.
export const shifts = [[2 - real, -imaginary], [1 - beta * real, beta * imaginary]];

// Facts about R at the points of a grid, enough to decide nearly every point by one look.
export const gridLeft = -1.15, gridBottom = -0.98;
const gridSize = 512, gridSpan = 2.22;
export const cell = gridSpan / gridSize, density = gridSize / gridSpan;
export const unsure = 3; // for a child or a membership that only a look at the smaller copies can tell

// Points spread evenly over R, R₁ and R₂: one in each copy of R after some subdivisions.
function spreadPoints(depth) {
  let regions = [new Float64Array(2), new Float64Array(2), new Float64Array(2)];
  const move = (points, shift, target, at) => {
    for (let i = 0; i < points.length; i += 2) {
      target[at + i] = points[i] * real - points[i + 1] * imaginary + shift;
      target[at + i + 1] = points[i] * imaginary + points[i + 1] * real;
    }
    return target;
  };
  for (let n = 0; n < depth; n++) {
    const [a, b, c] = regions, all = new Float64Array(a.length + b.length + c.length);
    move(a, 0, all, 0);
    move(b, 0, all, a.length);
    move(c, 0, all, a.length + b.length);
    regions = [all, move(a, 1, new Float64Array(a.length), 0), move(b, 1, new Float64Array(b.length), 0)];
  }
  return regions;
}

// Replaces zeros and large numbers by the squared distance to the nearest zero (Felzenszwalb
// and Huttenlocher): each row, then each column, is the lower envelope of parabolas.
function squaredDistances(values, size) {
  const line = new Float64Array(size), centers = new Int32Array(size), bounds = new Float64Array(size + 1);
  const pass = (start, stride) => {
    for (let q = 0; q < size; q++) line[q] = values[start + q * stride];
    let last = 0;
    centers[0] = 0;
    bounds[0] = -Infinity;
    for (let q = 1; q < size; q++) {
      const crossing = (p) => (line[q] + q * q - line[p] - p * p) / (2 * (q - p));
      let at = crossing(centers[last]);
      while (at <= bounds[last]) at = crossing(centers[--last]);
      centers[++last] = q;
      bounds[last] = at;
    }
    bounds[last + 1] = Infinity;
    for (let q = 0, k = 0; q < size; q++) {
      while (bounds[k + 1] < q) k++;
      values[start + q * stride] = (q - centers[k]) ** 2 + line[centers[k]];
    }
  };
  for (let y = 0; y < size; y++) pass(y * size, 1);
  for (let x = 0; x < size; x++) pass(x, size);
  return values;
}

// How far a grid point lies inside R, negative outside. Cells on the border count as 0, also
// where a neighboring region reaches into R with a spike thinner than a cell.
function measureDepth() {
  const own = new Float64Array(gridSize * gridSize).fill(1e9), others = own.slice();
  const mark = (cells, points, [shiftX, shiftY]) => {
    for (let i = 0; i < points.length; i += 2) {
      const column = (points[i] + shiftX - gridLeft) * density, row = (points[i + 1] + shiftY - gridBottom) * density;
      if (column >= 0 && row >= 0 && column < gridSize && row < gridSize) cells[(row | 0) * gridSize + (column | 0)] = 0;
    }
  };
  const regions = spreadPoints(20);
  for (const [index, points] of regions.entries()) {
    mark(index ? others : own, points, [0, 0]);
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) {
      mark(others, points, [i * shifts[0][0] + j * shifts[1][0], i * shifts[0][1] + j * shifts[1][1]]);
    }
  }
  squaredDistances(own, gridSize);
  squaredDistances(others, gridSize);
  return Float32Array.from(own, (value, i) => (Math.sqrt(others[i]) - Math.sqrt(value)) * cell);
}

// For each cell of the grid, `places` holds the copy (0, 1, 2) that contains all of it, plus 4
// if it lies in R and 12 if it may cross the border. For blocks of two by two cells, `rims`
// packs the slopes of a rounded rim along x and y, as signed fractions of 127, and the depth
// of the groove around R into the lowest 24 bits.
const inside = 4, outside = 0, crossing = 12;
export const rimSize = gridSize / 2;
let depth, places;
export let rims;

// How far a point lies inside R, give or take a cell.
export function depthAt(x, y) {
  const column = Math.floor((x - gridLeft) * density), row = Math.floor((y - gridBottom) * density);
  if (column >= 0 && row >= 0 && column < gridSize && row < gridSize) return depth[row * gridSize + column];
  return -Math.max(gridLeft - x, x - gridLeft - gridSpan, gridBottom - y, y - gridBottom - gridSpan, cell);
}

export function prepareGrids() {
  if (places) return;
  depth = measureDepth();
  const margin = 1.7 * cell; // no less than the way from the center of a cell to a point near it
  places = new Uint8Array(gridSize * gridSize);
  for (let at = 0; at < places.length; at++) {
    const distance = depth[at];
    if (distance < -margin) continue;
    const u = gridLeft + (at % gridSize + 0.5) * cell, v = gridBottom + (Math.floor(at / gridSize) + 0.5) * cell;
    let child = unsure;
    for (let copy = 0; copy < 3; copy++) {
      const x = u * scaleReal[copy] - v * scaleImaginary[copy] + moveX[copy];
      const y = u * scaleImaginary[copy] + v * scaleReal[copy] + moveY[copy];
      if (depthAt(x, y) > margin + 0.71 * cell / shrink ** (copy + 1)) child = copy;
    }
    places[at] = child + (distance > margin ? inside : crossing);
  }
  rims = new Int32Array(rimSize * rimSize);
  for (let row = 1; row < rimSize - 1; row++) {
    for (let column = 1; column < rimSize - 1; column++) {
      const at = 2 * (row * gridSize + column), up = gridSize;
      const distance = Math.max(0, (depth[at] + depth[at + 1] + depth[at + up] + depth[at + up + 1]) / 4);
      const rise = Math.max(0, 1 - distance / 0.2) ** 2 * 127 / (6 * cell);
      const slope = (forward, aside) => Math.max(-127, Math.min(127, Math.round(rise
        * (depth[at + 2 * forward] + depth[at + 2 * forward + aside] - depth[at - forward] - depth[at - forward + aside]))));
      const groove = Math.round(255 * (1 - smooth(distance / 0.125)));
      rims[row * rimSize + column] = slope(1, up) & 255 | (slope(up, 1) & 255) << 8 | groove << 16;
    }
  }
}

export function placeOf(x, y) {
  const column = (x - gridLeft) * density, row = (y - gridBottom) * density;
  return column >= 0 && row >= 0 && column < gridSize && row < gridSize ? places[(row | 0) * gridSize + (column | 0)] : outside;
}

// The maps w → w·scale + move that enlarge the copies 0, 1 and 2 of R to its full size.
export const scaleReal = new Float64Array(3), scaleImaginary = new Float64Array(3);
export const moveX = new Float64Array(3), moveY = new Float64Array(3);
for (let copy = 0, r = 1, i = 0, x = 0, y = 0; copy < 3; copy++) {
  const shifted = copy ? x - 1 : x;
  [r, i] = [r * inverseReal - i * inverseImaginary, r * inverseImaginary + i * inverseReal];
  [x, y] = [shifted * inverseReal - y * inverseImaginary, shifted * inverseImaginary + y * inverseReal];
  [scaleReal[copy], scaleImaginary[copy], moveX[copy], moveY[copy]] = [r, i, x, y];
}

// The copies that lead to the last point found in R: trail[level] of the copy at each level
// up to the level `known`, whose copy surely contains the point.
export const trail = new Uint8Array(256);
export let known = 0;

// Whether the copy of R at some level contains a point, looking at copies down to `deepest`.
export function contains(x, y, level, deepest) {
  const place = placeOf(x, y);
  if (place < crossing || level >= deepest) {
    known = level;
    return place >= inside;
  }
  return copyOf(x, y, level, deepest) !== unsure;
}

// Which of its copies contains a point near its border, or `unsure` for a point outside.
export function copyOf(x, y, level, deepest) {
  for (let copy = 0; copy < 3; copy++) {
    const scaledX = x * scaleReal[copy] - y * scaleImaginary[copy] + moveX[copy];
    const scaledY = x * scaleImaginary[copy] + y * scaleReal[copy] + moveY[copy];
    if (contains(scaledX, scaledY, level + 1 + copy, deepest)) return trail[level] = copy;
  }
  return unsure;
}

// The region (0, 1 or 2) of the letter that follows the prefixes around a point, or −1 outside.
export function rauzyRegion(x, y, deepest = 60) {
  prepareGrids();
  for (let region = 0; region < 3; region++) {
    if (contains(x, y, region, deepest)) return region;
    const shifted = x - 1;
    x = shifted * inverseReal - y * inverseImaginary;
    y = shifted * inverseImaginary + y * inverseReal;
  }
  return -1;
}

