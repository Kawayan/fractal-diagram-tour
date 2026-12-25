// An attracting cycle always catches a critical point, whose orbit therefore passes close to
// it: when the period n of the cycle is over, the orbit is nearer to the critical point than
// ever before. So each such return is worth one test, long before the orbit has settled.
//
// Near the critical point the map bends the plane like z ↦ z^degree. That and the derivative
// of the orbit by the parameter tell whether a component of the set can be this near: its
// center is about z / z′ away. Both numbers are squared here.
export const mayBeCaught = (size, growth) => size * growth < 4;

// Most orbits escape before long, and testing all their returns would take longer than
// following them. So an orbit is followed for a stretch of steps, then the returns on it are
// tested, and then the next stretch makes the orbit twice as long. The loop over a stretch
// calls no functions, which would keep the engine from holding its numbers in registers.
//
// Returns the length of the first stretch. Deep views show orbits that take longer to escape:
// `step` is the distance between two pixels.
export const patience = (step) => Math.max(16, Math.round(-48 - 8 * Math.log2(step)));

// Tests the returns of a stretch with a function made by createCycleFinder(). `returns` holds the
// period and the point for each, from the index `start` up to `end`.
export function findAmong(find, returns, start, end, a, b, point) {
  for (let i = start; i < end; i += 3) if (find(returns[i], returns[i + 1], returns[i + 2], a, b, point)) return true;
  return false;
}

// Components next to a cusp are larger than mayBeCaught() expects. So the first three numbers in
// `returns` are always the closest return of the orbit so far, which is tested in any case
// before the orbit is given up. Returns the index where findAmong() starts.
export const firstReturn = (end, limit) => end === limit ? 0 : 3;

// Returns find(period, x, y, a, b, point) for the map with the parameter a + ib and the
// critical point 0. It looks for the attracting cycle of this period that caught the
// critical orbit at (x, y), and returns whether there is one. It describes the cycle in
// `point`, see `inside` in orbit-point.js.
//
// follow(turn, period, a, b) moves an orbit by `period` steps. The entries of `turn` are
//   0–1    the point
//   2–5    its derivative by the parameter, a real matrix, row by row
//   6–9    its derivative by the starting point, too
//   10–11  the gradient by the parameter of log |multiplier|, summed over the steps
export function createCycleFinder(follow) {
  const turn = new Float64Array(12);

  // Whether the orbit from (x, y) is back after so many steps, at least about.
  function closes(period, x, y, a, b) {
    turn.fill(0);
    turn[0] = x;
    turn[1] = y;
    follow(turn, period, a, b);
    return (turn[0] - x) ** 2 + (turn[1] - y) ** 2 < 1e-3 * (x * x + y * y);
  }

  return function find(period, x, y, a, b, point) {
    let xa = 0, xb = 0, ya = 0, yb = 0, previousXx = Infinity, previousYx = 0;
    // Where the map bends like z ↦ z², the cycle passes at most twice as far from 0 as the orbit.
    const reach = 16 * (x * x + y * y);
    for (let attempt = 0; attempt < 12; attempt++) {
      turn[0] = x;
      turn[1] = y;
      turn[2] = xa;
      turn[3] = xb;
      turn[4] = ya;
      turn[5] = yb;
      turn[6] = turn[9] = 1;
      turn[7] = turn[8] = turn[10] = turn[11] = 0;
      follow(turn, period, a, b);
      const xx = turn[6], xy = turn[7], yx = turn[8], yy = turn[9];
      // All steps are similarities, some of them with a reflection. So this is the factor in every direction,
      // and the first column tells how much the matrix has changed.
      const multiplier = Math.sqrt(Math.abs(xx * yy - xy * yx));
      const determinant = (1 - xx) * (1 - yy) - xy * yx;
      const change = Math.hypot(xx - previousXx, yx - previousYx), gapX = turn[0] - x, gapY = turn[1] - y;
      // Next to the boundary, where the multiplier is almost 1, it takes more digits to tell the sides apart.
      if (change < 0.01 * Math.sqrt(Math.abs(determinant)) && change < 0.1 * Math.abs(1 - multiplier)
        && gapX * gapX + gapY * gapY < 1e-4 * (x * x + y * y) + 1e-30) {
        if (multiplier >= 1) return false;
        point[0] = multiplier;
        point[1] = turn[10];
        point[2] = turn[11];
        point[3] = x;
        point[4] = y;
        // Where the first pass of the orbit was no good start for Newton's method, a later one
        // finds the cycle, run through several times.
        for (let part = 1; part <= period / 2; part++) if (period % part === 0 && closes(part, x, y, a, b)) return find(part, x, y, a, b, point);
        return true;
      }
      previousXx = xx;
      previousYx = yx;
      // Newton's method for a point that returns to itself doubles the correct digits each time.
      const moveX = ((1 - yy) * gapX + xy * gapY) / determinant, moveY = (yx * gapX + (1 - xx) * gapY) / determinant;
      x += moveX;
      y += moveY;
      if (!(x * x + y * y <= reach)) return false;
      // The cycle moves along with the parameter in a way that keeps it closed.
      const alongXa = turn[2] - xx * xa - xy * ya, alongYa = turn[4] - yx * xa - yy * ya;
      const alongXb = turn[3] - xx * xb - xy * yb, alongYb = turn[5] - yx * xb - yy * yb;
      xa = ((1 - yy) * alongXa + xy * alongYa) / determinant;
      ya = (yx * alongXa + (1 - xx) * alongYa) / determinant;
      xb = ((1 - yy) * alongXb + xy * alongYb) / determinant;
      yb = (yx * alongXb + (1 - xx) * alongYb) / determinant;
    }
    return false;
  };
}

// Writes the result of follow() for a map with complex derivatives: the matrix of p + iq has
// the rows (p, −q) and (q, p).
export function setTurn(turn, x, y, dx, dy, mx, my, alongA, alongB) {
  turn[0] = x;
  turn[1] = y;
  turn[2] = turn[5] = dx;
  turn[3] = -dy;
  turn[4] = dy;
  turn[6] = turn[9] = mx;
  turn[7] = -my;
  turn[8] = my;
  turn[10] = alongA;
  turn[11] = alongB;
}
