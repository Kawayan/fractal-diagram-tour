import { createCycleFinder, findAmong, mayBeCaught, patience } from './cycle.js';
import { inside, iterationLimit, lost, outside } from './orbit-point.js';

// Escape radius, squared. It is large so that the number of steps varies smoothly.
const bailout = 1e6;

// The quadratic maps with a reflection in each step, all from the critical point 0. A step
// is z ↦ r Re z² + i s Im z² + c, where the signs r and s depend on those of Re z² and Im z²:
//   ship      z ↦ (|Re z| + i |Im z|)² + c
//   tricorn   z ↦ conj(z)² + c
//   celtic    z ↦ |Re z²| + i Im z² + c
//   buffalo   z ↦ |Re z²| + i |Im z²| + c
// The ship and the buffalo are drawn with the imaginary axis pointing down, so that they
// stand upright. Each pair holds the signs for a value ≥ 0 and < 0. Looking them up is
// faster than a branch, which the processor cannot predict.
const signs = {
  ship: { real: [1, 1], imaginary: [-1, 1] },
  tricorn: { real: [1, 1], imaginary: [-1, -1] },
  celtic: { real: [1, -1], imaginary: [1, 1] },
  buffalo: { real: [1, -1], imaginary: [-1, 1] },
};

// Returns sample(a, b, point) for the parameter c = a + ib. The derivative of an orbit point
// by c is a real matrix with the rows (xa, xb) and (ya, yb).
export function createFoldedMap(name, { step }) {
  const real = Float64Array.from(signs[name].real), imaginary = Float64Array.from(signs[name].imaginary);
  const limit = iterationLimit(step), faint = (1e4 / step) ** 2;
  const soon = patience(step), returns = new Float64Array(3 * limit);

  const findCycle = createCycleFinder((turn, period, a, b) => {
    let x = turn[0], y = turn[1], xa = turn[2], xb = turn[3], ya = turn[4], yb = turn[5];
    let xx = turn[6], xy = turn[7], yx = turn[8], yy = turn[9], alongA = 0, alongB = 0;
    for (let i = 0; i < period; i++) {
      // The multiplier is a product of factors 2|z|.
      const size = x * x + y * y + 1e-300;
      alongA += (x * xa + y * ya) / size;
      alongB += (x * xb + y * yb) / size;
      const re = x * x - y * y, im = 2 * x * y;
      const r = 2 * real[+(re < 0)], s = 2 * imaginary[+(im < 0)];
      const nextXa = r * (x * xa - y * ya) + 1, nextXb = r * (x * xb - y * yb);
      ya = s * (x * ya + y * xa);
      yb = s * (x * yb + y * xb) + 1;
      xa = nextXa;
      xb = nextXb;
      const nextXx = r * (x * xx - y * yx), nextXy = r * (x * xy - y * yy);
      yx = s * (x * yx + y * xx);
      yy = s * (x * yy + y * xy);
      xx = nextXx;
      xy = nextXy;
      x = r / 2 * re + a;
      y = s / 2 * im + b;
    }
    turn[0] = x;
    turn[1] = y;
    turn[2] = xa;
    turn[3] = xb;
    turn[4] = ya;
    turn[5] = yb;
    turn[6] = xx;
    turn[7] = xy;
    turn[8] = yx;
    turn[9] = yy;
    turn[10] = alongA;
    turn[11] = alongB;
  });

  // Follows an orbit further that is so sensitive already that its neighbors in the picture
  // will take other ways. The time of its escape is a matter of chance, and no longer makes
  // a difference when it has become three times as long.
  function finish(start, x, y, a, b, point) {
    const end = Math.min(limit, 3 * start);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const xx = x * x, yy = y * y, size = xx + yy;
      sum += size;
      if (size > bailout) {
        point[0] = start;
        point[1] = 1e30;
        point[2] = 0;
        point[3] = Math.log2(i / start) / Math.log2(3);
        return outside;
      }
      const re = xx - yy, im = 2 * x * y;
      x = real[+(re < 0)] * re + a;
      y = imaginary[+(im < 0)] * im + b;
    }
    point[0] = sum / (1.3 * (end - start));
    return lost;
  }

  return (a, b, point) => {
    let x = a, y = b, xa = 1, xb = 0, ya = 0, yb = 1, nearest = Infinity, i = 1, chance = false;
    for (let end = soon; ; end = Math.min(2 * end, limit)) {
      let kept = 0;
      for (; i < end; i++) {
        const xx = x * x, yy = y * y, size = xx + yy;
        if (size < nearest || i % 8 === 0 && size < 4) {
          const growth = xa * xa + xb * xb + ya * ya + yb * yb;
          if (size < nearest) {
            nearest = size;
            if (mayBeCaught(size, growth)) {
              returns[kept++] = i;
              returns[kept++] = x;
              returns[kept++] = y;
            }
          }
          // The boundary is much nearer than the next pixel. How near does not matter then.
          if (growth > faint) {
            chance = true;
            break;
          }
        }
        if (size > bailout) {
          const logarithm = Math.log(size) / 2, factor = 1 / (logarithm * size);
          point[0] = i + 1 - Math.log2(logarithm / Math.LN2);
          point[1] = factor * (x * xa + y * ya);
          point[2] = factor * (x * xb + y * yb);
          point[3] = 0;
          return outside;
        }
        const re = xx - yy, im = 2 * x * y;
        const r = real[+(re < 0)], s = imaginary[+(im < 0)], twiceR = 2 * r, twiceS = 2 * s;
        const nextXa = twiceR * (x * xa - y * ya) + 1, nextXb = twiceR * (x * xb - y * yb);
        ya = twiceS * (x * ya + y * xa);
        yb = twiceS * (x * yb + y * xb) + 1;
        xa = nextXa;
        xb = nextXb;
        x = r * re + a;
        y = s * im + b;
      }
      if (chance) return finish(i, x, y, a, b, point);
      if (findAmong(findCycle, returns, 0, kept, a, b, point)) return inside;
      if (end === limit) break;
    }
    point[0] = 1;
    return lost;
  };
}
