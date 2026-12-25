// Shortcuts along a reference orbit. While a point is close to it, 2^k steps of the distance
// d between the two are one quadratic polynomial, d ↦ A d + B e + C d², where e is the
// distance between the values of c. Its error is far below the distance of two pixels.

// The shortest skip covers 2^firstSkip steps; shorter ones cost as much as they save.
export const firstSkip = 3;
export const skipSize = 7; // A, B and C as pairs of numbers, and the largest |d| allowed.
// A step may use a skip while d is this small against the orbit. The error of a skip grows
// with the square of this ratio, since the terms of second order are exact.
const closeness = 2 ** -14;
// Longer skips could leave the range of doubles.
const steepest = 2 ** 480;

// Level k holds the skips over 2^k steps that start at the indices 1 + j 2^k. The step from
// index 0 is never skipped, because it squares a distance of any size. largestC is the
// largest |e| in the picture.
export function createSkips({ re, im, length }, largestC) {
  const steps = length - 2;
  const starts = [], counts = [];
  let size = 0;
  for (let k = firstSkip; steps >> k > 0; k++) {
    starts[k] = size;
    counts[k] = steps >> k;
    size += counts[k] * skipSize;
  }
  const table = new Float64Array(size);
  let largest = 0;
  // The map d ↦ (a, b, c) of the steps so far, valid up to |d| = reach.
  let ax, ay, bx, by, cx, cy, reach;
  // Appends the map (a2, b2, c2, reach2).
  function append(a2x, a2y, b2x, b2y, c2x, c2y, reach2) {
    const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
    reach = Math.min(reach, Math.max(0, (reach2 - b * largestC) / a));
    // The terms with d·e and e² are left out: e is far smaller than d, or the skip is refused.
    if (Math.hypot(c2x, c2y) * b * largestC > 2 ** -26 * Math.hypot(a2x, a2y)) reach = 0;
    const aax = ax * ax - ay * ay, aay = 2 * ax * ay;
    const nextCx = a2x * cx - a2y * cy + c2x * aax - c2y * aay;
    cy = a2x * cy + a2y * cx + c2x * aay + c2y * aax;
    cx = nextCx;
    const nextBx = a2x * bx - a2y * by + b2x;
    by = a2x * by + a2y * bx + b2y;
    bx = nextBx;
    const nextAx = a2x * ax - a2y * ay;
    ay = a2x * ay + a2y * ax;
    ax = nextAx;
    if (!(Math.hypot(ax, ay) + Math.hypot(bx, by) < steepest)) reach = 0;
  }
  function store(at) {
    table.set([ax, ay, bx, by, cx, cy, reach], at);
    if (reach > largest) largest = reach;
  }
  for (let j = 0; j < counts[firstSkip]; j++) {
    const first = 1 + (j << firstSkip);
    [ax, ay, bx, by, cx, cy] = [2 * re[first], 2 * im[first], 1, 0, 1, 0];
    reach = closeness * Math.hypot(ax, ay);
    for (let index = first + 1; index < first + (1 << firstSkip); index++) {
      const x = 2 * re[index], y = 2 * im[index];
      append(x, y, 1, 0, 1, 0, closeness * Math.hypot(x, y));
    }
    store(starts[firstSkip] + j * skipSize);
  }
  for (let k = firstSkip + 1; k < starts.length; k++) {
    for (let j = 0; j < counts[k]; j++) {
      const from = starts[k - 1] + 2 * j * skipSize, to = from + skipSize;
      [ax, ay, bx, by, cx, cy, reach] = table.subarray(from, to);
      if (reach > 0) append(table[to], table[to + 1], table[to + 2], table[to + 3], table[to + 4], table[to + 5], table[to + 6]);
      if (!(reach > 0)) reach = 0;
      store(starts[k] + j * skipSize);
    }
  }
  return { table, starts, counts, levels: starts.length, largest };
}
