import { describeEscape, lost } from './orbit-point.js';

const bailout = 1e6;
const constant = 0.5667, memory = -0.5;

// The Phoenix map zₙ₊₁ = zₙ² + 0.5667 − 0.5 zₙ₋₁, started at the point of the plane and
// z₋₁ = 0. Orbits that stay follow a closed curve, not a cycle: they never repeat.
export function createPhoenixMap({ step }) {
  // Later escapes only come from parts of the plane that are finer than a pixel.
  const limit = Math.max(300, Math.round(200 - 17 * Math.log2(step)));
  return (startX, startY, point) => {
    let x = startX, y = startY, dx = 1, dy = 0;
    let previousX = 0, previousY = 0, previousDx = 0, previousDy = 0;
    let i = 1;
    for (; i < limit; i++) {
      const xx = x * x, yy = y * y, size = xx + yy;
      if (size > bailout) break;
      const nextDx = 2 * (x * dx - y * dy) + memory * previousDx, nextDy = 2 * (x * dy + y * dx) + memory * previousDy;
      const nextX = xx - yy + constant + memory * previousX, nextY = 2 * x * y + memory * previousY;
      previousDx = dx;
      previousDy = dy;
      previousX = x;
      previousY = y;
      dx = nextDx;
      dy = nextDy;
      x = nextX;
      y = nextY;
    }
    if (i < limit) return describeEscape(point, i, 2, x, y, dx, dy);
    // The mean of |z|² on these curves hardly differs from one to the other.
    point[0] = 0.56;
    return lost;
  };
}
