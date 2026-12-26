// Where points inside a Julia set of z² + c lie within their components.
//
// Every component of the inside maps to the unit disk by a function ψ that keeps angles and is
// 0 at its center, just as the multiplier does with a component of the Mandelbrot set. So the
// components of both can be shaded as the same domes.
//
// All components fall one by one onto the component U around 0, so its ψ serves for all of
// them. After p steps, the period of the attracting cycle, U covers itself twice, with z and
// -z in the same place. In terms of ψ, the only such map of the disk is
//
//   B(w) = (w² + v) / (1 + v̄ w²),
//
// but for a rotation, and the multiplier of the cycle determines v. An orbit is followed until
// it is next to the cycle, where ψ is linear, and from there ψ is carried back to its start:
// every return to U gives w up to its sign, and the root on the side of z is the right one.

// Complex numbers as pairs, for what is computed once for a set.
const times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const minus = ([a, b], [c, d]) => [a - c, b - d];
const plus = ([a, b], [c, d]) => [a + c, b + d];
const scaled = ([a, b], factor) => [a * factor, b * factor];
const over = (z, [c, d]) => scaled(times(z, [c, -d]), 1 / (c * c + d * d));
const size = ([a, b]) => Math.hypot(a, b);

// B(w) and its derivative.
function turnDisk(v, w) {
  const square = times(w, w), below = plus([1, 0], times([v[0], -v[1]], square));
  return [over(plus(square, v), below), over(scaled(w, 2 - 2 * size(v) ** 2), times(below, below))];
}

// The v for which w is a fixed point of B.
function turnFixing(w) {
  const square = times(w, w), rest = minus(w, square), cube = times(w, square);
  return scaled(plus(rest, times(cube, [rest[0], -rest[1]])), 1 / (1 - size(cube) ** 2));
}

// The fixed point of B with a given multiplier, by Newton's method. It is 0 for the
// multiplier 0, and followed from there.
function fixedPointOf(multiplier) {
  const at = (x, y) => turnDisk(turnFixing([x, y]), [x, y])[1], h = 1e-6, parts = 32;
  let [x, y] = [0, 0];
  for (let part = 1; part <= parts; part++) {
    for (let round = 0; round < 4; round++) {
      const off = minus(at(x, y), scaled(multiplier, part / parts));
      const [ax, ay] = scaled(minus(at(x + h, y), at(x - h, y)), 0.5 / h);
      const [bx, by] = scaled(minus(at(x, y + h), at(x, y - h)), 0.5 / h);
      const area = ax * by - ay * bx;
      x -= (off[0] * by - off[1] * bx) / area;
      y -= (off[1] * ax - off[0] * ay) / area;
    }
  }
  return [x, y];
}

// Cycles that attract more slowly have components too ragged to tell the sides of 0 apart.
const largestMultiplier = 0.97;
// Closer to the cycle than this part of the size of U, ψ is taken for linear. Next to 0, the
// roots turn an error into its square root.
const linearPart = 1e-5;
const mostSteps = 1 << 14;

// The point of the attracting cycle in U, and ψ' there.
function findCenter(c, cycle, multiplier, v, fixed) {
  const step = (z) => plus(times(z, z), c), period = cycle.length;
  // The orbit of 0 comes to that point after whole turns.
  const turn = (z) => cycle.reduce(step, z);
  let z = [0, 0];
  for (let count = 0; count < 400; count++) z = turn(z);
  const distances = cycle.map((point) => size(minus(point, z))), first = distances.indexOf(Math.min(...distances));
  const points = cycle.map((_, index) => cycle[(first + index) % period]), [center] = points;
  // Where 0 is next to the cycle, both turns are squares near 0: ψ' z² a = (ψ' z)².
  let slope = points.slice(1).reduce((product, point) => times(product, scaled(point, 2)), [1, 0]);
  if (size(multiplier) > 1e-6) {
    // After n turns, the orbits of 0 under both turns are λⁿ times a number from the fixed
    // points, and ψ takes one to the other.
    z = [0, 0];
    let w = [0, 0];
    for (let count = 0; count < 2000; count++) {
      const [from, to] = [minus(z, center), minus(w, fixed)];
      slope = over(to, from);
      if (size(from) < 1e-7 * size(center)) break;
      [z, [w]] = [turn(z), turnDisk(v, w)];
    }
  }
  return { points, slope };
}

// Returns describe(out, at, zx, zy, wx, wy) for the Julia set of c = (cx, cy) whose attracting
// cycle { x, y, period, lx, ly } is given. It writes ψ of the point z = (zx, zy), and its
// change if z changes by w = (wx, wy); a rotation of the disk is free. It returns false for a
// point that does not come to the cycle. For some sets there is no such function. If z is not
// the beginning of the orbit, the points [x, y] `before` it tell where the orbit comes from.
export function createDomes(cx, cy, { x, y, period, lx, ly }, before = []) {
  const multiplier = [lx, ly];
  if (size(multiplier) > largestMultiplier) return;
  const cycle = [[x, y]];
  while (cycle.length < period) cycle.push(plus(times(cycle.at(-1), cycle.at(-1)), [cx, cy]));
  const fixed = fixedPointOf(multiplier), v = turnFixing(fixed);
  const { points, slope } = findCenter([cx, cy], cycle, multiplier, v, fixed);
  const [centerX, centerY] = points[0], [slopeX, slopeY] = slope, [vx, vy] = v;
  const near = (linearPart / size(slope)) ** 2, narrowing = 1 - vx * vx - vy * vy;
  const xs = new Float64Array(mostSteps), ys = new Float64Array(mostSteps);
  before.forEach((point, index) => [xs[index], ys[index]] = point);

  // Whether the orbit was in the component of the cycle point `index` at some step, rather
  // than in its mirror image, given that it is in the next component after that step.
  const isOnSide = (step, index) => xs[step] * points[index][0] + ys[step] * points[index][1] > 0;

  return (out, at, zx, zy, wx, wy) => {
    let steps = before.length;
    while ((zx - centerX) ** 2 + (zy - centerY) ** 2 > near) {
      if (steps === mostSteps || !(zx * zx + zy * zy < 1e3)) return false;
      xs[steps] = zx;
      ys[steps++] = zy;
      const nextWx = 2 * (zx * wx - zy * wy), nextZx = zx * zx - zy * zy + cx;
      wy = 2 * (zx * wy + zy * wx);
      wx = nextWx;
      zy = 2 * zx * zy + cy;
      zx = nextZx;
    }
    let px = fixed[0] + slopeX * (zx - centerX) - slopeY * (zy - centerY);
    let py = fixed[1] + slopeX * (zy - centerY) + slopeY * (zx - centerX);
    let dx = slopeX * wx - slopeY * wy, dy = slopeX * wy + slopeY * wx;
    for (; steps >= period; steps -= period) {
      let index = period - 1;
      while (index > 0 && isOnSide(steps - period + index, index)) index--;
      if (index > 0) break;
      // w² is what B takes to the present ψ.
      const ax = 1 - vx * px - vy * py, ay = vy * px - vx * py, below = ax * ax + ay * ay;
      const bx = px - vx, by = py - vy;
      const squareX = (bx * ax + by * ay) / below, squareY = (by * ax - bx * ay) / below;
      const length = Math.sqrt(squareX * squareX + squareY * squareY);
      px = Math.sqrt(Math.max(0, (length + squareX) / 2));
      py = Math.sqrt(Math.max(0, (length - squareX) / 2)) * (squareY < 0 ? -1 : 1);
      const startX = xs[steps - period], startY = ys[steps - period];
      // ψ turns z in U about as much as at the cycle, which tells the sides of 0 apart.
      if (px * (slopeX * startX - slopeY * startY) + py * (slopeX * startY + slopeY * startX) < 0) [px, py] = [-px, -py];
      // Its derivative is that of ψ times narrowing / (2w (1 - v̄ψ)²).
      const qx = 2 * (ax * ax - ay * ay), qy = 4 * ax * ay;
      const gx = px * qx - py * qy, gy = px * qy + py * qx, part = narrowing / (gx * gx + gy * gy + 1e-300);
      [dx, dy] = [part * (dx * gx + dy * gy), part * (dy * gx - dx * gy)];
    }
    out[at] = px;
    out[at + 1] = py;
    out[at + 2] = dx;
    out[at + 3] = dy;
    return true;
  };
}

// Returns describe(out, at, column, row) for the picture of a Julia set on a plane as for
// createShallowFollower(), or as for createDeepFollower() with `main`, the orbit of a point near
// the picture, whose points are up to `reach` away from it.
export function createDomeFollower({ cx, cy, left, top, step, level }, trap, main, reach) {
  // z = (x, y) + a (offset of the point), after the steps that keep the picture tiny. Up to
  // there, the squares of the offsets are too small for doubles.
  let [x, y] = [0, 0], a = [1, 0];
  const before = [];
  if (main) {
    let exponent = -level;
    for (let steps = 0; steps < Math.min(main.length, mostSteps) - 1; steps++) {
      [x, y] = [main.re[steps], main.im[steps]];
      const grown = Math.log2(size(a) * reach) + exponent;
      if (grown > -26 || x * x + y * y < 1e-6) break;
      before.push([x, y]);
      a = scaled(times(a, [x, y]), 2);
      const shift = Math.floor(Math.log2(size(a)));
      a = scaled(a, 2 ** -shift);
      exponent += shift;
    }
    a = scaled(a, 2 ** exponent);
  }
  const describe = createDomes(cx, cy, trap, before);
  const [ax, ay] = a;
  return describe && ((out, at, column, row) => {
    const px = left + column * step, py = top - row * step;
    return describe(out, at, x + ax * px - ay * py, y + ax * py + ay * px, ax * step, ay * step);
  });
}
