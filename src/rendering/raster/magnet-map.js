import { createCycleFinder, findAmong, firstReturn, mayBeCaught, patience, setTurn } from './cycle.js';
import { basinReach, inside, iterationLimit, lost, outside, settled } from './orbit-point.js';

const bailout = 1e8;

// Magnet I, z ↦ ((z² + c − 1) / (2z + c − 2))² from 0: the renormalization of the Potts model
// on a hierarchical lattice. Iterated is the square root w of z, for which the map is
//   w ↦ (w⁴ + c − 1) / (2w² + c − 2)
// and 0 a critical point. Orbits escape, settle at the fixed point 1, or follow a cycle.
export function createMagnetMap({ step }) {
  const limit = 3 * iterationLimit(step), soon = patience(step), returns = new Float64Array(3 * limit + 3);

  const findAnyCycle = createCycleFinder((turn, period, a, b) => {
    let x = turn[0], y = turn[1], dx = turn[2], dy = turn[4], mx = turn[6], my = turn[8], alongA = 0, alongB = 0;
    for (let i = 0; i < period; i++) {
      const zx = x * x - y * y, zy = 2 * x * y;
      const topX = zx * zx - zy * zy + a - 1, topY = 2 * zx * zy + b, lowX = 2 * zx + a - 2, lowY = 2 * zy + b;
      const norm = lowX * lowX + lowY * lowY;
      const nextX = (topX * lowX + topY * lowY) / norm, nextY = (topY * lowX - topX * lowY) / norm;
      // The multiplier is a product of factors 4 w (z − w′) / low, where w′ is the next point.
      const gapX = zx - nextX, gapY = zy - nextY;
      const fx = 4 * (x * gapX - y * gapY), fy = 4 * (x * gapY + y * gapX);
      const kx = (fx * lowX + fy * lowY) / norm, ky = (fy * lowX - fx * lowY) / norm;
      const cx = ((1 - nextX) * lowX - nextY * lowY) / norm, cy = (-nextY * lowX - (1 - nextX) * lowY) / norm;
      const nextDx = kx * dx - ky * dy + cx, nextDy = kx * dy + ky * dx + cy;
      const zdx = 2 * (x * dx - y * dy), zdy = 2 * (x * dy + y * dx);
      const size = x * x + y * y + 1e-300, gap = gapX * gapX + gapY * gapY + 1e-300;
      const ux = zdx - nextDx, uy = zdy - nextDy, vx = 2 * zdx + 1, vy = 2 * zdy;
      alongA += (x * dx + y * dy) / size + (gapX * ux + gapY * uy) / gap - (lowX * vx + lowY * vy) / norm;
      alongB += (y * dx - x * dy) / size + (gapY * ux - gapX * uy) / gap - (lowY * vx - lowX * vy) / norm;
      const nextMx = kx * mx - ky * my;
      my = kx * my + ky * mx;
      mx = nextMx;
      dx = nextDx;
      dy = nextDy;
      x = nextX;
      y = nextY;
    }
    setTurn(turn, x, y, dx, dy, mx, my, alongA, alongB);
  });

  // The fixed point 1 is not a cycle of the set. Its basin reaches about |c| / 4 far.
  const findCycle = (period, x, y, a, b, point) => findAnyCycle(period, x, y, a, b, point)
    && Math.hypot(point[3] - 1, point[4]) > Math.hypot(a, b) / 8;

  return (a, b, point) => {
    // From 0 the first step is about w₁ + A w², where |A / ∂w₁/∂c|² is this number. It is 1 for w² + c.
    const bend = 4 * ((a - 1) * (a - 1) + b * b);
    let x = 0, y = 0, dx = 0, dy = 0, nearest = Infinity, i = 0;
    for (let end = soon; ; end = Math.min(2 * end, limit)) {
      let kept = 3;
      for (; i < end; i++) {
        const size = x * x + y * y;
        if (i && size < nearest) {
          nearest = size;
          returns[0] = i;
          returns[1] = x;
          returns[2] = y;
          if (mayBeCaught(size, bend * (dx * dx + dy * dy))) {
            returns[kept++] = i;
            returns[kept++] = x;
            returns[kept++] = y;
          }
        } else if (size > bailout) {
          // Far out a step is w ↦ w²/2, so w/2 is squared.
          const logarithm = Math.log(size) / 2 - Math.LN2, factor = 1 / (logarithm * size);
          point[0] = i + 1 - Math.log2(logarithm / Math.LN2);
          point[1] = factor * (x * dx + y * dy);
          point[2] = factor * (y * dx - x * dy);
          return outside;
        }
        const ex = x - 1, error = ex * ex + y * y;
        if (error < 1e-9) {
          // Near 1 an error e becomes 4/c · e².
          const plane = a * a + b * b, exact = Math.max(1e-300, error);
          const potential = Math.log(plane) / 2 - 2 * Math.LN2 - Math.log(exact) / 2, factor = -1 / basinReach(potential, i);
          point[0] = i - Math.log2(potential);
          point[1] = factor * ((ex * dx + y * dy) / exact - a / plane);
          point[2] = factor * ((y * dx - ex * dy) / exact - b / plane);
          return settled;
        }
        const zx = x * x - y * y, zy = 2 * x * y;
        const topX = zx * zx - zy * zy + a - 1, topY = 2 * zx * zy + b, lowX = 2 * zx + a - 2, lowY = 2 * zy + b;
        const norm = lowX * lowX + lowY * lowY;
        if (norm === 0) break;
        const nextX = (topX * lowX + topY * lowY) / norm, nextY = (topY * lowX - topX * lowY) / norm;
        const gapX = zx - nextX, gapY = zy - nextY;
        const fx = 4 * (x * gapX - y * gapY), fy = 4 * (x * gapY + y * gapX);
        const ux = fx * dx - fy * dy + 1 - nextX, uy = fx * dy + fy * dx - nextY;
        dx = (ux * lowX + uy * lowY) / norm;
        dy = (uy * lowX - ux * lowY) / norm;
        x = nextX;
        y = nextY;
      }
      if (findAmong(findCycle, returns, firstReturn(end, limit), kept, a, b, point)) return inside;
      if (end === limit) break;
    }
    point[0] = 1;
    return lost;
  };
}
