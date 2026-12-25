import { createCycleFinder, findAmong, firstReturn, mayBeCaught, patience, setTurn } from './cycle.js';
import { basinReach, inside, iterationLimit, lost, settled } from './orbit-point.js';

// Newton's method for zᵈ = 1, started at the point of the plane:
//   z ↦ ((d − 1) z + z^(1 − d)) / d
export function createNewtonMap(degree, { step }) {
  const limit = 3 * iterationLimit(step), keep = (degree - 1) / degree, sector = 2 * Math.PI / degree;
  // Near a root an error e becomes (d − 1)/2 · e²: Newton's method converges quadratically.
  const curvature = (degree - 1) / 2;
  // The loop runs faster without a branch that picks a power: z^(d − 1) = z² (r₀ + r₁ z + r₂ z²).
  const r0 = degree === 3 ? 1 : 0, r1 = degree === 4 ? 1 : 0, r2 = degree === 5 ? 1 : 0;
  return (startX, startY, point) => {
    let x = startX, y = startY, dx = 1, dy = 0;
    for (let i = 0; i < limit; i++) {
      const xx = x * x, yy = y * y, size = xx + yy;
      const sx = xx - yy, sy = 2 * x * y;
      const rx = r0 + r1 * x + r2 * sx, ry = r1 * y + r2 * sy, px = sx * rx - sy * ry, py = sx * ry + sy * rx;
      // value = zᵈ − 1, inverse = z^(1 − d)
      const valueX = px * x - py * y - 1, valueY = px * y + py * x;
      const norm = px * px + py * py;
      if (valueX * valueX + valueY * valueY < 1e-9) {
        const root = (degree + Math.round(Math.atan2(y, x) / sector)) % degree;
        const ex = x - Math.cos(root * sector), ey = y - Math.sin(root * sector);
        const error = Math.max(1e-300, ex * ex + ey * ey);
        const potential = -Math.log(curvature) - Math.log(error) / 2, factor = -1 / (basinReach(potential, i) * error);
        point[0] = i - Math.log2(potential);
        point[1] = factor * (ex * dx + ey * dy);
        point[2] = factor * (ey * dx - ex * dy);
        return settled + root;
      }
      if (!(norm > 0)) break;
      const inverseX = px / norm, inverseY = -py / norm;
      // The derivative (d − 1)/d · (1 − z^−d), where z^−d = (z^−(d − 1) · conj z) / |z|²
      const kx = keep * (1 - (inverseX * x + inverseY * y) / size), ky = -keep * (inverseY * x - inverseX * y) / size;
      const nextDx = kx * dx - ky * dy;
      dy = kx * dy + ky * dx;
      dx = nextDx;
      x = keep * x + inverseX / degree;
      y = keep * y + inverseY / degree;
    }
    point[0] = 1;
    return lost;
  };
}

// An orbit of Nova has settled at a fixed point when its moves are shorter than this, squared.
const still = 1e-5;
// About how far a basin reaches around its fixed point, squared.
const basinSize = 0.1;

// Nova: Newton's method for z³ = 1 with c added after each step, z ↦ 2z/3 + 1/(3z²) + c, from
// the critical point 1. Most orbits settle at one of the three fixed points.
export function createNovaMap({ step }) {
  const limit = iterationLimit(step), soon = patience(step), returns = new Float64Array(3 * limit + 3);

  // Moves the critical point to 0, as the finder expects it.
  const findAnyCycle = createCycleFinder((turn, period, a, b) => {
    let x = turn[0] + 1, y = turn[1], dx = turn[2], dy = turn[4], mx = turn[6], my = turn[8], alongA = 0, alongB = 0;
    for (let i = 0; i < period; i++) {
      const inverse = 1 / (x * x + y * y), ix = x * inverse, iy = -y * inverse;
      const squareX = ix * ix - iy * iy, squareY = 2 * ix * iy;
      const cubeX = squareX * ix - squareY * iy, cubeY = squareX * iy + squareY * ix;
      const kx = 1 - cubeX, ky = -cubeY, slope = kx * kx + ky * ky + 1e-300;
      // d log(1 − z⁻³) = 3 z⁻⁴ dz / (1 − z⁻³)
      const fx = 3 * (cubeX * ix - cubeY * iy), fy = 3 * (cubeX * iy + cubeY * ix);
      const qx = (fx * kx + fy * ky) / slope, qy = (fy * kx - fx * ky) / slope;
      alongA += qx * dx - qy * dy;
      alongB -= qx * dy + qy * dx;
      const nextDx = 2 / 3 * (kx * dx - ky * dy) + 1, nextMx = 2 / 3 * (kx * mx - ky * my);
      dy = 2 / 3 * (kx * dy + ky * dx);
      dx = nextDx;
      my = 2 / 3 * (kx * my + ky * mx);
      mx = nextMx;
      x = (2 * x + squareX) / 3 + a;
      y = (2 * y + squareY) / 3 + b;
    }
    setTurn(turn, x - 1, y, dx, dy, mx, my, alongA, alongB);
  });

  // Whether the cycle through 1 + x + iy is only a fixed point. Any other cycle that comes
  // close to 1 moves on by about c.
  function rests(x, y, a, b) {
    const realX = x + 1, size = realX * realX + y * y;
    const moveX = ((realX * realX - y * y) / (size * size) - realX) / 3 + a, moveY = (-2 * realX * y / (size * size) - y) / 3 + b;
    return moveX * moveX + moveY * moveY < 0.01 * (a * a + b * b);
  }

  const findCycle = (period, x, y, a, b, point) => findAnyCycle(period, x, y, a, b, point) && !rests(point[3], point[4], a, b);

  return (a, b, point) => {
    let x = 1, y = 0, dx = 0, dy = 0, nearest = Infinity, i = 0;
    // The latest move and its derivative by the parameter.
    let lastX = 1, lastY = 0, lastTurnX = 1, lastTurnY = 0;
    // One over the squared distance to the boundary: how fast the orbit turns away from its
    // course when the parameter changes, compared with the room it has. This is the largest
    // quotient so far, kept as a numerator and a denominator.
    let parting = 0, room = 1;
    for (let end = soon; ; end = Math.min(2 * end, limit)) {
      let kept = 3;
      for (; i < end; i++) {
        const size = x * x + y * y, gap = (x - 1) * (x - 1) + y * y;
        if (i > 1 && gap < nearest) {
          nearest = gap;
          returns[0] = i;
          returns[1] = x - 1;
          returns[2] = y;
          if (mayBeCaught(gap, dx * dx + dy * dy)) {
            returns[kept++] = i;
            returns[kept++] = x - 1;
            returns[kept++] = y;
          }
        }
        if (!(size > 0)) break;
        const inverse = 1 / size, ix = x * inverse, iy = -y * inverse;
        const squareX = ix * ix - iy * iy, squareY = 2 * ix * iy;
        const kx = 2 / 3 * (1 - squareX * ix + squareY * iy), ky = -2 / 3 * (squareX * iy + squareY * ix);
        const nextX = (2 * x + squareX) / 3 + a, nextY = (2 * y + squareY) / 3 + b;
        const nextDx = kx * dx - ky * dy + 1, nextDy = kx * dy + ky * dx;
        const moveX = nextX - x, moveY = nextY - y, turnX = nextDx - dx, turnY = nextDy - dy;
        const moved = moveX * moveX + moveY * moveY + 1e-300, turned = turnX * turnX + turnY * turnY;
        if (turned * room > parting * (moved + basinSize)) {
          parting = turned;
          room = moved + basinSize;
        }
        if (moved < still && kx * kx + ky * ky < 1) {
          // Between two steps the logarithm of the length changes about evenly.
          const last = lastX * lastX + lastY * lastY, part = Math.log(still / last) / Math.log(moved / last);
          point[0] = i + part;
          // Its gradient, between the last two moves.
          const weight = part / moved, lastWeight = (1 - part) / last;
          const slopeA = weight * (moveX * turnX + moveY * turnY) + lastWeight * (lastX * lastTurnX + lastY * lastTurnY);
          const slopeB = weight * (moveY * turnX - moveX * turnY) + lastWeight * (lastY * lastTurnX - lastX * lastTurnY);
          const scale = -Math.sqrt(parting / room / (slopeA * slopeA + slopeB * slopeB + 1e-300));
          point[1] = scale * slopeA;
          point[2] = scale * slopeB;
          return settled;
        }
        lastX = moveX;
        lastY = moveY;
        lastTurnX = turnX;
        lastTurnY = turnY;
        x = nextX;
        y = nextY;
        dx = nextDx;
        dy = nextDy;
      }
      if (findAmong(findCycle, returns, firstReturn(end, limit), kept, a, b, point)) return inside;
      if (end === limit) break;
    }
    point[0] = 1;
    return lost;
  };
}
