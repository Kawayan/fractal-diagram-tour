import { createCycleFinder, findAmong, firstReturn, mayBeCaught, patience, setTurn } from './cycle.js';
import { describeEscape, inside, iterationLimit, lost } from './orbit-point.js';

// Escape radius, squared. It is large so that the number of steps varies smoothly.
const bailout = 1e6;

// The loops below run several times as fast without a branch that picks a power. So the factors
// of z^(degree − 1) = (l z + (1 − l) z²) (r₀ + r₁ z + r₂ z²) are 0 or 1, for degrees from 2 to 5.
const factorsOf = (degree) => ({ l: degree < 5 ? 1 : 0, r0: degree === 2 ? 1 : 0, r1: degree === 3 ? 1 : 0, r2: degree > 3 ? 1 : 0 });

// Finds the cycles of z ↦ z^degree + c. The derivatives are complex numbers here: the matrix of
// p + iq has the rows (p, −q), (q, p).
function createPowerCycleFinder(degree) {
  const { l, r0, r1, r2 } = factorsOf(degree);
  return createCycleFinder((turn, period, a, b) => {
    let x = turn[0], y = turn[1], dx = turn[2], dy = turn[4], mx = turn[6], my = turn[8], alongA = 0, alongB = 0;
    for (let i = 0; i < period; i++) {
      const xx = x * x, yy = y * y, sx = xx - yy, sy = 2 * x * y;
      // The multiplier is a product of factors d z^(d − 1).
      const part = (degree - 1) / (xx + yy + 1e-300);
      alongA += part * (x * dx + y * dy);
      alongB += part * (y * dx - x * dy);
      const lx = l * x + (1 - l) * sx, ly = l * y + (1 - l) * sy, rx = r0 + r1 * x + r2 * sx, ry = r1 * y + r2 * sy;
      const px = lx * rx - ly * ry, py = lx * ry + ly * rx, kx = degree * px, ky = degree * py;
      const nextDx = kx * dx - ky * dy + 1, nextMx = kx * mx - ky * my, nextX = px * x - py * y + a;
      dy = kx * dy + ky * dx;
      dx = nextDx;
      my = kx * my + ky * mx;
      mx = nextMx;
      y = px * y + py * x + b;
      x = nextX;
    }
    setTurn(turn, x, y, dx, dy, mx, my, alongA, alongB);
  });
}

// Few orbits are undecided for long, so patience costs little.
const longest = (step) => 3 * iterationLimit(step);

// Returns sample(a, b, point) for z ↦ z² + c from the critical point 0, with c = a + ib. It does
// the same as the one for all degrees below, but nearly twice as fast.
function createQuadraticMap({ step }) {
  const limit = longest(step), soon = patience(step), returns = new Float64Array(3 * limit + 3);
  const findCycle = createPowerCycleFinder(2);
  return (a, b, point) => {
    let x = a, y = b, dx = 1, dy = 0, nearest = Infinity, i = 1;
    for (let end = soon; ; end = Math.min(2 * end, limit)) {
      let kept = 3;
      for (; i < end; i++) {
        const xx = x * x, yy = y * y, size = xx + yy;
        if (size < nearest) {
          nearest = size;
          returns[0] = i;
          returns[1] = x;
          returns[2] = y;
          if (mayBeCaught(size, dx * dx + dy * dy)) {
            returns[kept++] = i;
            returns[kept++] = x;
            returns[kept++] = y;
          }
        } else if (size > bailout) return describeEscape(point, i, 2, x, y, dx, dy);
        const nextDx = 2 * (x * dx - y * dy) + 1;
        dy = 2 * (x * dy + y * dx);
        dx = nextDx;
        y = 2 * x * y + b;
        x = xx - yy + a;
      }
      if (findAmong(findCycle, returns, firstReturn(end, limit), kept, a, b, point)) return inside;
      if (end === limit) break;
    }
    point[0] = 1;
    return lost;
  };
}

// Returns sample(a, b, point) for z ↦ z^degree + c.
export function createPowerMap(degree, { step }) {
  const limit = longest(step), soon = patience(step), returns = new Float64Array(3 * limit + 3);
  const findCycle = createPowerCycleFinder(degree);
  const { l, r0, r1, r2 } = factorsOf(degree);
  return (a, b, point) => {
    let x = a, y = b, dx = 1, dy = 0, nearest = Infinity, i = 1;
    for (let end = soon; ; end = Math.min(2 * end, limit)) {
      let kept = 3;
      for (; i < end; i++) {
        const xx = x * x, yy = y * y, size = xx + yy;
        const sx = xx - yy, sy = 2 * x * y;
        const lx = l * x + (1 - l) * sx, ly = l * y + (1 - l) * sy, rx = r0 + r1 * x + r2 * sx, ry = r1 * y + r2 * sy;
        const px = lx * rx - ly * ry, py = lx * ry + ly * rx;
        if (size < nearest) {
          nearest = size;
          returns[0] = i;
          returns[1] = x;
          returns[2] = y;
          if (mayBeCaught(px * px + py * py, dx * dx + dy * dy)) {
            returns[kept++] = i;
            returns[kept++] = x;
            returns[kept++] = y;
          }
        } else if (size > bailout) return describeEscape(point, i, degree, x, y, dx, dy);
        const kx = degree * px, ky = degree * py, nextDx = kx * dx - ky * dy + 1;
        dy = kx * dy + ky * dx;
        dx = nextDx;
        const nextX = px * x - py * y + a;
        y = px * y + py * x + b;
        x = nextX;
      }
      if (findAmong(findCycle, returns, firstReturn(end, limit), kept, a, b, point)) return inside;
      if (end === limit) break;
    }
    point[0] = 1;
    return lost;
  };
}

// The Lambda map z ↦ λz(1 − z) from its critical point 1/2. With w = λ(1/2 − z) it is
// w ↦ w² + c with c = λ/2 − λ²/4, so its orbits are those of the Mandelbrot set.
export function createLambdaMap(settings) {
  const sample = createQuadraticMap(settings);
  return (x, y, point) => {
    // On the discs |λ| < 1 and |2 − λ| < 1 a fixed point attracts, with multiplier λ or 2 − λ.
    const side = x > 1 ? x - 2 : x, size = side * side + y * y;
    if (size < 1) {
      point[0] = Math.sqrt(size);
      point[1] = side / (size + 1e-300);
      point[2] = y / (size + 1e-300);
      return inside;
    }
    // dc/dλ = (1 − λ)/2
    const slopeX = (1 - x) / 2, slopeY = -y / 2;
    const fate = sample(x / 2 - (x * x - y * y) / 4, y / 2 - x * y / 2, point);
    const alongX = point[1], alongY = point[2];
    // A gradient turns with the conjugate of the derivative.
    point[1] = alongX * slopeX + alongY * slopeY;
    point[2] = alongY * slopeX - alongX * slopeY;
    return fate;
  };
}
