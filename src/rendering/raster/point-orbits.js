// The orbits of single points of the plane under z → z² + c, in plain doubles.

// How an orbit ends:
export const undecided = 0; // It is still bounded at the iteration limit.
export const escaped = 1;
export const inside = 2; // An attracting cycle has caught it.
export const dense = 3; // The point is so close to the boundary that no pixel can show its color.

// Orbits are followed until |z|² exceeds this. The count and its slope are then exact to
// about six digits, since the later steps are almost pure squarings.
export const bailoutFor = (cx, cy) => Math.max(1e10, 1e6 * (cx * cx + cy * cy));

// A bounded orbit whose squared change from pixel to pixel exceeds this belongs to a point
// less than a hundredth of a pixel from the boundary.
export const roughest = 400 ** 2;
export const boundedSize = 16;

// The steps after which an orbit is first tested for a cycle; the tests follow at twice the steps each.
export const firstTest = 64;

// Followers return how the orbit of a point ends, and write from out[at] on:
//   escaped  [count, right, up]: the smooth number of steps and its gradient per pixel
//   inside   [x, y, dx, dy]: the multiplier of the cycle, and its change per pixel. A Julia
//            set has the same cycle everywhere, so nothing is written for it.
//   dense    [count]: the number of steps so far

// Describes an orbit that has left the circle. w is the derivative of z by the column.
export function describeEscape(out, at, steps, zx, zy, wx, wy) {
  const size = zx * zx + zy * zy, logarithm = Math.log(size) / 2;
  const slope = -1 / (Math.LN2 * logarithm * size);
  out[at] = steps + 1 - Math.log2(logarithm / Math.LN2);
  out[at + 1] = slope * (wx * zx + wy * zy);
  out[at + 2] = slope * (wx * zy - wy * zx);
  return escaped;
}

// The periods that an orbit may settle to, from the steps at which it came closer to 0 than
// ever before: those steps of which all later ones are multiples.
export const possiblePeriods = (returns) =>
  returns.filter((period, index) => returns.every((later, place) => place < index || later % period === 0));

// Whether a cycle may attract an orbit whose derivative has changed from one size to another
// while its steps doubled. After n steps towards a cycle with the multiplier λ the derivative
// is proportional to 1 - λⁿ, so it at most doubles, but for some rounding.
export const mayBeCaught = (before, now) => now < 2.1 * before;

// Whether Newton's method may still find a cycle with a multiplier up to `largest`, after its
// latest step has moved the multiplier from (lx, ly) to (ax, ay). The steps shrink fast near
// a cycle, and by half where two cycles nearly meet.
export function isPromising(ax, ay, lx, ly, largest) {
  const size = Math.sqrt(ax * ax + ay * ay);
  return size < 4 && !(size - 2 * Math.sqrt((ax - lx) ** 2 + (ay - ly) ** 2) > largest);
}

// Looks for a cycle of z → z² + c near a point with Newton's method. Returns its point and
// its multiplier (lx, ly), which is not larger than `largest`. Where it is below 1, the orbit
// of 0 falls into the cycle, which proves that c belongs to the inside of the Mandelbrot set.
export function findCycle(cx, cy, startX, startY, period, largest = 4) {
  let x = startX, y = startY, lx = Infinity, ly = 0;
  for (let round = 0; round < 16; round++) {
    let zx = x, zy = y, ax = 1, ay = 0;
    for (let step = 0; step < period; step++) {
      const nextAx = 2 * (zx * ax - zy * ay), nextZx = zx * zx - zy * zy + cx;
      ay = 2 * (zx * ay + zy * ax);
      ax = nextAx;
      zy = 2 * zx * zy + cy;
      zx = nextZx;
    }
    if (!isPromising(ax, ay, lx, ly, largest)) return;
    // The multiplier converges quadratically: the next change is below 1e-12.
    if (Math.abs(ax - lx) + Math.abs(ay - ly) < 1e-6) return { x, y, period, lx: ax, ly: ay };
    [lx, ly] = [ax, ay];
    const hx = ax - 1, size = hx * hx + ay * ay, gx = zx - x, gy = zy - y;
    x -= (gx * hx + gy * ay) / size;
    y -= (gy * hx - gx * ay) / size;
  }
}

export const isAttracting = (cycle) => cycle !== undefined && cycle.lx * cycle.lx + cycle.ly * cycle.ly < 1;

// Goes back from a cycle to the shorter one that it repeats, if there is one: near(cycle,
// period) is Newton's method, starting from its point. A repeated cycle has a power of the
// multiplier.
export function shortestCycle(cycle, near) {
  let rest = cycle.period;
  for (let times = 2; rest > 1; times = times * times > rest ? rest : times + 1) {
    while (rest % times === 0) {
      rest /= times;
      const part = near(cycle, cycle.period / times);
      if (!part) continue;
      let px = part.lx, py = part.ly;
      for (let count = 1; count < times; count++) [px, py] = [px * part.lx - py * part.ly, px * part.ly + py * part.lx];
      if (Math.abs(px - cycle.lx) + Math.abs(py - cycle.ly) < 1e-6) cycle = part;
    }
  }
  return cycle;
}

// Writes the multiplier of an attracting cycle, and its change to that of the next pixel.
export function describeCycle(out, at, cycle, next = cycle) {
  out[at] = cycle.lx;
  out[at + 1] = cycle.ly;
  out[at + 2] = next.lx - cycle.lx;
  out[at + 3] = next.ly - cycle.ly;
  return inside;
}

// The attracting cycle of a Julia set, with a squared radius around its point that the map of
// the cycle carries into itself: whatever comes there stays. Returns undefined for a set
// without an inside, and null if the orbit of 0 neither escapes nor settles to a cycle.
export function findTrap(cx, cy) {
  let x = 0, y = 0, nearest = Infinity, test = firstTest;
  const returns = [];
  for (let steps = 1; steps < 1 << 17; steps++) {
    const next = x * x - y * y + cx;
    y = 2 * x * y + cy;
    x = next;
    const size = x * x + y * y;
    if (size > 1e10) return;
    if (size < nearest) {
      nearest = size;
      returns.push(steps);
    }
    if (steps < test || steps % returns.at(-1)) continue;
    test = 2 * steps;
    for (const period of possiblePeriods(returns)) {
      const cycle = findCycle(cx, cy, x, y, period, 1);
      if (isAttracting(cycle)) return { ...cycle, radius: trapRadius(cx, cy, cycle) };
    }
  }
  return null;
}

function trapRadius(cx, cy, { x, y, period }) {
  // A circle that is carried inside itself bounds a disk that is, too.
  const staysInside = (radius) => {
    for (let place = 0; place < 48; place++) {
      let zx = x + radius * Math.cos(place * Math.PI / 24), zy = y + radius * Math.sin(place * Math.PI / 24);
      for (let step = 0; step < period; step++) [zx, zy] = [zx * zx - zy * zy + cx, 2 * zx * zy + cy];
      if (!(Math.hypot(zx - x, zy - y) < 0.99 * radius)) return false;
    }
    return true;
  };
  let radius = 0.5;
  while (radius > 1e-9 && !staysInside(radius)) radius *= 0.7;
  return radius * radius;
}

// The cycles of periods 1 and 2 that attract the orbit of 0, which are known exactly.
function describeLargest(out, at, px, py, step) {
  const offset = px - 0.25, q = offset * offset + py * py;
  if (q * (q + offset) <= 0.25 * py * py) {
    // λ = 1 - √(1 - 4c), and λ' = 2 / (1 - λ).
    const x = 1 - 4 * px, y = -4 * py, length = Math.hypot(x, y);
    const real = Math.sqrt((length + x) / 2), imaginary = Math.sign(y) * Math.sqrt((length - x) / 2);
    out[at] = 1 - real;
    out[at + 1] = -imaginary;
    out[at + 2] = 2 * step * real / length;
    out[at + 3] = -2 * step * imaginary / length;
    return true;
  }
  if ((px + 1) ** 2 + py * py > 0.0625) return false;
  describePeriodTwo(out, at, px + 1, py, step);
  return true;
}

// λ = 1 - √(1 - 4c), λ' = 2 / (1 - λ). Rationalize the subtraction
// near zero and use 2 Re(√z) Im(√z) = Im(z) near the real axis.
export function describeCardioid(out, at, px, py, step) {
  const x = 1 - 4 * px, y = -4 * py, length = Math.hypot(x, y);
  const real = Math.sqrt((length + x) / 2);
  const imaginary = real ? -2 * py / real : Math.sign(y) * Math.sqrt((length - x) / 2);
  const divisor = 1 + 2 * real + length;
  out[at] = 4 * (px * (1 + real) + py * imaginary) / divisor;
  out[at + 1] = -imaginary;
  out[at + 2] = 2 * step * real / length;
  out[at + 3] = -2 * step * imaginary / length;
  return inside;
}

// λ = 4 (c + 1). The coordinates are relative to the center of the disc.
export function describePeriodTwo(out, at, x, y, step) {
  out[at] = 4 * x;
  out[at + 1] = 4 * y;
  out[at + 2] = 4 * step;
  out[at + 3] = 0;
  return inside;
}

// Returns a function (column, row, out, at) that follows the point at a place of the picture.
//   plane  { julia, cx, cy, left, top, step }: the first sample of the picture and the step
//          from pixel to pixel in world units, and the parameter of a Julia set
//   trap   of a Julia set with an inside, from findTrap()
export function createShallowFollower({ julia, cx, cy, left, top, step }, limit, trap) {
  const bailout = julia ? bailoutFor(cx, cy) : bailoutFor(0, 0);
  const returns = [];
  return (column, row, out, at) => {
    const px = left + column * step, py = top - row * step;
    const ax = julia ? cx : px, ay = julia ? cy : py, h = julia ? 0 : step;
    let x = px, y = py, wx = step, wy = 0, steps = julia ? 0 : 1;
    if (!julia && describeLargest(out, at, px, py, step)) return inside;
    let nearest = Infinity, test = firstTest, mark = 0;
    returns.length = 0;
    for (; steps < limit; steps++) {
      const xx = x * x, yy = y * y, size = xx + yy;
      if (size > bailout) return describeEscape(out, at, steps, x, y, wx, wy);
      if (size < boundedSize && wx * wx + wy * wy > roughest) {
        out[at] = steps;
        return dense;
      }
      if (julia) {
        if (trap && (x - trap.x) ** 2 + (y - trap.y) ** 2 < trap.radius) return inside;
      } else {
        if (size < nearest) {
          nearest = size;
          returns.push(steps);
        }
        if (steps >= test && steps % returns.at(-1) === 0) {
          const growth = Math.hypot(wx, wy), periods = mayBeCaught(mark, growth) ? possiblePeriods(returns) : [];
          mark = growth;
          for (const period of periods) {
            const found = findCycle(ax, ay, x, y, period, 1);
            if (!isAttracting(found)) continue;
            const cycle = shortestCycle(found, (from, shorter) => findCycle(ax, ay, from.x, from.y, shorter));
            return describeCycle(out, at, cycle, findCycle(ax + step, ay, cycle.x, cycle.y, cycle.period));
          }
          test = 2 * steps;
        }
      }
      const nextWx = 2 * (x * wx - y * wy) + h;
      wy = 2 * (x * wy + y * wx);
      wx = nextWx;
      y = 2 * x * y + ay;
      x = xx - yy + ax;
    }
    return undecided;
  };
}
