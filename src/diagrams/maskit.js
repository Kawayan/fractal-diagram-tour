// The Maskit slice (Mumford, Series and Wright, "Indra's Pearls", chapter 9). For each
// complex μ, the generators a(z) = μ + 1/z and b(z) = z + 2 make a group; the slice is the
// set of μ for which that group is discrete and free, and its limit set is a connected
// curve. The slice lies above a fractal boundary and repeats with period 2 in Re μ.
//
// Each fraction p/q names a word W_{p/q} in a and b. The boundary passes through the cusps
// where W_{p/q} becomes parabolic, tr W_{p/q}(μ) = 2, in the order of p/q. Traces follow
// the Farey tree: the mediant of two neighbors has tr(UV) = tr U tr V − tr(U⁻¹V).

// A trace and its derivative in μ, as [re, im, re', im'], so that Newton's method can find
// the cusps.
const times = (u, v) => [
  u[0] * v[0] - u[1] * v[1], u[0] * v[1] + u[1] * v[0],
  u[2] * v[0] - u[3] * v[1] + u[0] * v[2] - u[1] * v[3], u[2] * v[1] + u[3] * v[0] + u[0] * v[3] + u[1] * v[2],
];
const minus = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2], u[3] - v[3]];
const scaled = (u, factor) => [u[0] * factor, u[1] * factor, u[2] * factor, u[3] * factor];
const next = (t, first, before) => minus(times(t, first), before);

// The view is centered on this height so the boundary sits in the middle of the canvas.
export const maskitCenter = 1.75;

// Multiplying by the same word count times gives the traces x(n + 1) = t x(n) − x(n − 1).
// Returns x(count) and x(count − 1) for given x(0) and x(−1), in a number of steps that
// grows with the logarithm of the count. Traces of more than 1e40 come out divided by a
// common factor: only their direction and their ratio to the derivative matter.
function repeatTrace(first, before, t, count) {
  if (count < 8) {
    for (let step = 0; step < count; step++) [first, before] = [next(t, first, before), first];
    return [first, before];
  }
  // The same sequence from 0 and 1 on has a formula for doubling its index.
  let low = [0, 0, 0, 0], high = [1, 0, 0, 0];
  for (const digit of count.toString(2)) {
    const square = times(low, low), across = times(low, high);
    const doubled = minus(scaled(across, 2), times(t, square));
    const middle = minus(times(high, high), square);
    [low, high] = digit === '1' ? [middle, next(t, middle, doubled)] : [doubled, middle];
    const size = Math.abs(high[0]) + Math.abs(high[1]) + Math.abs(low[0]) + Math.abs(low[1]);
    if (size > 1e40) [low, high] = [scaled(low, 1e20 / size), scaled(high, 1e20 / size)];
  }
  return [minus(times(high, first), times(low, before)), minus(times(low, first), times(next(t, low, high), before))];
}

// tr W_{p/q} at μ and its derivative for 0 <= p/q <= 1, found by descending the Farey tree
// from 0/1 and 1/0.
export function maskitTrace([x, y], p, q) {
  // tr a = −iμ, tr b = 2 and tr(a b⁻¹) = −iμ + 2i.
  let left = [y, -x, 0, -1], right = [2, 0, 0, 0], across = [y, 2 - x, 0, -1];
  if (p === 0) return left;
  // p/q is the sum of the left fraction, taken `lefts` times, and the right one, taken
  // `rights` times, by numerator and denominator. Both count down to the last mediant.
  let lefts = q, rights = p;
  while (lefts !== rights) {
    if (rights > lefts) {
      const count = Math.floor((rights - 1) / lefts);
      [left, across] = repeatTrace(left, across, right, count);
      rights -= count * lefts;
    } else {
      const count = Math.floor((lefts - 1) / rights);
      [right, across] = repeatTrace(right, across, left, count);
      lefts -= count * rights;
    }
  }
  return next(left, right, across);
}

// The point near the guess where W_{p/q} becomes parabolic.
export function maskitCusp(p, q, guess) {
  let [x, y] = guess;
  for (let step = 0; step < 60; step++) {
    const [re, im, dre, dim] = maskitTrace([x, y], p, q), norm = dre * dre + dim * dim;
    const moveX = ((re - 2) * dre + im * dim) / norm, moveY = (im * dre - (re - 2) * dim) / norm;
    x -= moveX;
    y -= moveY;
    // The error left over is the square of the step, compared with the size of the cusp.
    if ((moveX * moveX + moveY * moveY) * Math.sqrt(norm) < 1e-17) break;
  }
  return [x, y];
}

// Cusps by fraction, computed on demand. Each new cusp starts Newton's method between the
// cusps of its two Farey parents, which keeps it on the right root of the trace polynomial.
// In a long row of mediants with the same fraction, the distance to the cusp of that one
// shrinks like the inverse square of the denominator.
const cusps = new Map();
const firstCusp = [0, 2], lastCusp = [-2, 2];

function cuspBetween(p, q, left, leftQ, right, rightQ) {
  const key = `${p}/${q}`;
  let mu = cusps.get(key);
  if (!mu) {
    if (cusps.size > 60000) cusps.clear();
    const from = leftQ < rightQ ? left : right, to = leftQ < rightQ ? right : left;
    const share = (Math.max(leftQ, rightQ) / q) ** 2;
    const guess = share > 0.5
      ? [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
      : [(left[0] + right[0]) / 2, Math.max(left[1], right[1])];
    mu = maskitCusp(p, q, guess);
    cusps.set(key, mu);
  }
  return mu;
}

// Visits the boundary of one period, from μ = 2i (p/q = 0) to μ = −2 + 2i (p/q = 1),
// refining a Farey interval until refine(left, right, ratio) declines or q reaches
// maxDenominator. The ratio is that of the larger denominator to the smaller one: the
// boundary leaves the line between two cusps by about their distance divided by it.
export function traceMaskitBoundary(point, refine, maxDenominator = Infinity) {
  let left = firstCusp, a = 0, b = 1;
  point(left);
  // The right ends of the intervals that are still to be visited, the nearest one last.
  const ends = [[1, 1, lastCusp]];
  while (ends.length) {
    const [c, d, right] = ends.at(-1);
    if (b + d <= maxDenominator && refine(left, right, b < d ? d / b : b / d)) {
      ends.push([a + c, b + d, cuspBetween(a + c, b + d, left, b, right, d)]);
    } else {
      point(right);
      [a, b, left] = ends.pop();
    }
  }
}

// Whether μ lies above the boundary, judged from a polyline through the cusps up to q = 40.
export function insideMaskitSlice([x, y]) {
  if (y >= 2) return true;
  const shift = 2 * Math.ceil(x / 2);
  const local = x - shift;
  let below = false;
  let previous;
  traceMaskitBoundary((mu) => {
    if (previous && (previous[0] - local) * (mu[0] - local) <= 0 && previous[0] !== mu[0]) {
      const t = (local - previous[0]) / (mu[0] - previous[0]);
      if (y <= previous[1] + t * (mu[1] - previous[1])) below = true;
    }
    previous = mu;
  }, () => true, 40);
  return !below;
}

// The group of μ as traces for Grandma's recipe: tr a = −iμ, tr b = 2 and tr ab = tr a − 2i.
export const maskitTraces = ([x, y]) => ({ ta: [y, -x], tb: [2, 0], sign: -1 });
