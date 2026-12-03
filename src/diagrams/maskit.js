// The Maskit slice (Mumford, Series and Wright, "Indra's Pearls", chapter 9). For each
// complex μ, the generators a(z) = μ + 1/z and b(z) = z + 2 make a group; the slice is the
// set of μ for which that group is discrete and free, and its limit set is a connected
// curve. The slice lies above a fractal boundary and repeats with period 2 in Re μ.
//
// Each fraction p/q names a word W_{p/q} in a and b. The boundary passes through the cusps
// where W_{p/q} becomes parabolic, tr W_{p/q}(μ) = 2, in the order of p/q. Traces follow
// the Farey tree: the mediant of two neighbors has tr(UV) = tr U tr V − tr(U⁻¹V).

const sub = ([a, b], [c, d]) => [a - c, b - d];
const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
// A trace and its derivative in μ, so that Newton's method can find the cusps.
const dualMul = ([u, du], [v, dv]) => {
  const left = mul(du, v), right = mul(u, dv);
  return [mul(u, v), [left[0] + right[0], left[1] + right[1]]];
};
const dualSub = ([u, du], [v, dv]) => [sub(u, v), sub(du, dv)];

// The view is centered on this height so the boundary sits in the middle of the canvas.
export const maskitCenter = 1.75;

// tr W_{p/q} for 0 <= p/q <= 1, found by descending the Farey tree from 0/1 and 1/0.
export function maskitTrace(mu, p, q) {
  // tr a = −iμ, tr b = 2 and tr(a b⁻¹) = −iμ + 2i.
  const traceA = [mu[1], -mu[0]];
  let left = [traceA, [0, -1]];
  let right = [[2, 0], [0, 0]];
  let across = [[traceA[0], traceA[1] + 2], [0, -1]];
  if (p === 0) return left;
  let [a, b, c, d] = [0, 1, 1, 0];
  for (;;) {
    const middle = dualSub(dualMul(left, right), across);
    const mp = a + c, mq = b + d;
    if (mp * q === p * mq) return middle;
    if (p * mq < mp * q) {
      across = right;
      right = middle;
      [c, d] = [mp, mq];
    } else {
      across = left;
      left = middle;
      [a, b] = [mp, mq];
    }
  }
}

export function maskitCusp(p, q, guess) {
  let mu = guess;
  for (let step = 0; step < 60; step++) {
    const [trace, derivative] = maskitTrace(mu, p, q);
    const error = sub(trace, [2, 0]);
    const norm = derivative[0] ** 2 + derivative[1] ** 2;
    const move = [(error[0] * derivative[0] + error[1] * derivative[1]) / norm,
      (error[1] * derivative[0] - error[0] * derivative[1]) / norm];
    mu = sub(mu, move);
    if (Math.hypot(move[0], move[1]) < 1e-13) break;
  }
  return mu;
}

// Cusps by fraction, computed on demand. Each new cusp starts Newton's method between the
// cusps of its two Farey parents, which keeps it on the right root of the trace polynomial.
const cusps = new Map([['0/1', [0, 2]], ['1/1', [-2, 2]]]);

function cuspBetween(a, b, c, d) {
  const key = `${a + c}/${b + d}`;
  let mu = cusps.get(key);
  if (!mu) {
    const left = cusps.get(`${a}/${b}`), right = cusps.get(`${c}/${d}`);
    mu = maskitCusp(a + c, b + d, [(left[0] + right[0]) / 2, Math.max(left[1], right[1])]);
    cusps.set(key, mu);
  }
  return mu;
}

// Visits the boundary of one period, from μ = 2i (p/q = 0) to μ = −2 + 2i (p/q = 1),
// refining a Farey interval until refine(left, right) declines or q reaches maxDenominator.
export function traceMaskitBoundary(point, refine, maxDenominator = 4000) {
  function visit(a, b, c, d) {
    const left = cusps.get(`${a}/${b}`), right = cusps.get(`${c}/${d}`);
    if (b + d > maxDenominator || !refine(left, right)) {
      point(right);
      return;
    }
    cuspBetween(a, b, c, d);
    visit(a, b, a + c, b + d);
    visit(a + c, b + d, c, d);
  }
  point(cusps.get('0/1'));
  visit(0, 1, 1, 1);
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

export function drawMaskit(context, project, factor, palette, visible, preview) {
  const [, low, mid, high] = palette;
  const { width, height } = context.canvas;
  const toScreen = ([x, y], shift) => project(x + shift, y - maskitCenter);
  // Periods that reach the canvas; each covers 2 units of Re μ to the left of its shift.
  const [screenLeft] = project(0, 0);
  const unit = factor;
  const firstShift = 2 * Math.floor(-screenLeft / unit / 2);
  const lastShift = 2 * Math.ceil((width - screenLeft) / unit / 2) + 2;
  const tolerance = preview ? 3 : 1.2;
  const boundary = new Path2D();
  let started = false;
  let first, last;
  for (let shift = lastShift; shift >= firstShift; shift -= 2) {
    traceMaskitBoundary((mu) => {
      const [x, y] = toScreen(mu, shift);
      if (!started) {
        boundary.moveTo(x, y);
        first = [x, y];
        started = true;
      } else boundary.lineTo(x, y);
      last = [x, y];
    }, (left, right) => {
      const [x0, y0] = toScreen(left, shift), [x1, y1] = toScreen(right, shift);
      const size = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      // The boundary between two cusps stays within a few chord lengths of them.
      const margin = 3 * size + 4;
      if (!visible(Math.min(x0, x1) - margin, Math.min(y0, y1) - margin, Math.max(x0, x1) + margin, Math.max(y0, y1) + margin)) return false;
      return size > tolerance;
    }, preview ? 900 : 4000);
  }
  // Fill the slice above the boundary, then stroke the boundary over it.
  const slice = new Path2D(boundary);
  slice.lineTo(last[0], -height);
  slice.lineTo(first[0], -height);
  slice.closePath();
  const fill = context.createLinearGradient(0, height, 0, 0);
  fill.addColorStop(0, mid);
  fill.addColorStop(1, low);
  context.globalAlpha = 0.5;
  context.fillStyle = fill;
  context.fill(slice);
  context.globalAlpha = 1;
  context.lineWidth = 1.4;
  context.lineJoin = 'round';
  context.strokeStyle = high;
  context.stroke(boundary);
}
