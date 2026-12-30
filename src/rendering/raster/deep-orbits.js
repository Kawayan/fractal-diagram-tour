import { firstSkip, skipSize } from './orbit-skips.js';
import { boundedSize, dense, describeCycle, describeEscape, escaped, firstTest, inside, isAttracting, isPromising, mayBeCaught, possiblePeriods, roughest, shortestCycle, undecided } from './point-orbits.js';
import { powerOfTwo } from './reference-orbit.js';

// Follows points at any depth by their distance to a reference orbit: with z = Z + d and
// c = C + e, a step is d ↦ 2 Z d + d² + e, which doubles compute with their full precision
// however small d is. Where a point comes closer to 0 than to the reference, it continues
// at the beginning of the orbit of 0 (after Zhuoran), so that no digits are lost there.

// Distances below 2^tiny are kept as d 2^s with an exponent s of their own.
const tiny = -400;
const tinySize = 2 ** tiny;
// Of the close returns of the reference, those from here on: none.
const noMore = 1 << 30;

// Returns a function (column, row, out, at) like createShallowFollower().
//   plane     { julia, level, step, left, top }, in units of 2^-level from the reference
//   main      the orbit of the reference with its skips
//   critical  the orbit of 0, the same one for the Mandelbrot set
export function createDeepFollower({ julia, level, step, left, top }, main, critical, limit, bailout, trap) {
  const depth = -level, deepest = level > 600;

  // The state of the orbit being followed. v is the derivative of z, on the same scale as d:
  // by the column of the pixel, or by the starting point when a cycle is tested.
  let orbit, index, steps, dx, dy, vx, vy, s, scale, grown, ex, ey, h;
  let ox, oy, spacing; // The offset of c from the reference and its change per pixel, or 0.
  let nearest;
  let record; // The next close return of the reference to 0, while the point still follows it.
  const returns = [];
  // Steps at which orbits were tested for a cycle in vain while they could hardly be told
  // from the reference. Others like them would only repeat the test.
  const inVain = new Set();

  function setScale(exponent) {
    s = exponent;
    scale = powerOfTwo(s);
    grown = powerOfTwo(-s);
    const unit = powerOfTwo(depth - s);
    ex = ox * unit;
    ey = oy * unit;
    h = spacing * unit;
  }

  // Brings d and v near 1, or back to plain doubles once they are large enough.
  function rescale() {
    const exponent = Math.floor(Math.log2(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(vx), Math.abs(vy))));
    if (!Number.isFinite(exponent)) return;
    const next = s + exponent > tiny ? 0 : s + exponent, factor = powerOfTwo(s - next);
    dx *= factor;
    dy *= factor;
    vx *= factor;
    vy *= factor;
    setScale(next);
  }

  // One step near 0, where the squares of such small distances would vanish.
  function stepNearZero() {
    let [zx, zy, exponent] = orbit.small.get(index) ?? [0, 0, -Infinity];
    const factor = powerOfTwo(Math.min(1000, exponent - s));
    const x = zx * factor + dx, y = zy * factor + dy;
    if (x * x + y * y < dx * dx + dy * dy) {
      [dx, dy, zx, zy, exponent] = [x, y, 0, 0, -Infinity];
      orbit = critical;
      index = 0;
      record = noMore;
    }
    // Newton's method holds c fixed (spacing = 0), but c still differs
    // from the reference by (ox, oy). Only Julia orbits have no offset.
    const linear = exponent + s + 1, square = 2 * s, next = Math.max(linear, square, julia ? -Infinity : depth);
    const p = powerOfTwo(linear - next), q = powerOfTwo(square - next), r = julia ? 0 : powerOfTwo(depth - next);
    const nextVx = p * (zx * vx - zy * vy) + 2 * q * (dx * vx - dy * vy) + r * spacing;
    vy = p * (zx * vy + zy * vx) + 2 * q * (dx * vy + dy * vx);
    vx = nextVx;
    const nextDx = p * (zx * dx - zy * dy) + q * (dx * dx - dy * dy) + r * ox;
    dy = p * (zx * dy + zy * dx) + 2 * q * dx * dy + r * oy;
    dx = nextDx;
    index++;
    steps++;
    setScale(next);
    rescale();
  }

  // Follows the orbit until it has made a number of steps, or returns how it ends before.
  function advance(until, out, at) {
    for (;;) {
      // Numbers that functions share are slow to change, so the loop works on its own ones
      // until something rare has to be done.
      const { re, im, skips, records } = orbit, { table, starts, counts, levels } = skips;
      const end = orbit.escaped ? orbit.length - 1 : -1, plain = s === 0, unit = scale, larger = grown, reach = skips.largest * grown;
      const addX = ex, addY = ey, addW = h;
      let x = dx, y = dy, wx = vx, wy = vy, place = index, count = steps, closest = nearest, next = record;
      let zx, zy, fate, turn = false, tinyStep = false;
      for (;;) {
        zx = re[place] + unit * x;
        zy = im[place] + unit * y;
        const size = zx * zx + zy * zy;
        if (size > bailout) {
          fate = escaped;
          break;
        }
        if (size < closest) {
          closest = size;
          returns.push(count);
        }
        if (count >= until) {
          fate = undecided;
          break;
        }
        if (trap && (zx - trap.x) * (zx - trap.x) + (zy - trap.y) * (zy - trap.y) < trap.radius) {
          fate = inside;
          break;
        }
        const distance2 = x * x + y * y;
        if (plain) {
          if (size < boundedSize && wx * wx + wy * wy > roughest) {
            fate = dense;
            break;
          }
          if (place === end || size < distance2) {
            turn = true;
            break;
          }
        } else if (Math.abs(re[place]) + Math.abs(im[place]) < tinySize) {
          tinyStep = true;
          break;
        }

        const distance = Math.sqrt(distance2), before = place - 1;
        let entry = -1, length = 0;
        if (place && (before & (1 << firstSkip) - 1) === 0 && distance < reach) {
          for (let k = firstSkip; k < levels && (before & (1 << k) - 1) === 0; k++) {
            const nth = before >> k;
            if (nth >= counts[k] || count + (1 << k) > until) break;
            const candidate = starts[k] + nth * skipSize;
            if (!(distance < table[candidate + 6] * larger)) break;
            entry = candidate;
            length = 1 << k;
          }
        }
        if (entry >= 0) {
          const ax = table[entry], ay = table[entry + 1], bx = table[entry + 2], by = table[entry + 3];
          const cx = table[entry + 4] * unit, cy = table[entry + 5] * unit;
          const fx = ax + cx * x - cy * y, fy = ay + cx * y + cy * x;
          const tx = fx + cx * x - cy * y, ty = fy + cx * y + cy * x;
          const nextWx = tx * wx - ty * wy + bx * addW;
          wy = tx * wy + ty * wx + by * addW;
          wx = nextWx;
          const nextX = fx * x - fy * y + bx * addX - by * addY;
          y = fx * y + fy * x + bx * addY + by * addX;
          x = nextX;
          place += length;
          count += length;
          // The closest returns of the reference in this stretch are those of the point.
          for (; next < records.length && records[next] < place; next++) {
            const jumped = records[next], reached = re[jumped] * re[jumped] + im[jumped] * im[jumped];
            if (reached >= closest) continue;
            closest = reached;
            returns.push(jumped);
          }
        } else {
          const nextWx = 2 * (zx * wx - zy * wy) + addW;
          wy = 2 * (zx * wy + zy * wx);
          wx = nextWx;
          const tx = re[place] + zx, ty = im[place] + zy;
          const nextX = tx * x - ty * y + addX;
          y = tx * y + ty * x + addY;
          x = nextX;
          place++;
          count++;
        }
        if (deepest) {
          const largest = Math.max(Math.abs(x), Math.abs(y), Math.abs(wx), Math.abs(wy));
          if (plain ? largest < tinySize : largest > 1e60 || largest < 1e-60) break;
        }
      }
      [dx, dy, vx, vy, index, steps, nearest, record] = [x, y, wx, wy, place, count, closest, next];
      if (fate !== undefined) {
        if (fate === escaped) describeEscape(out, at, steps, zx, zy, scale * vx, scale * vy);
        if (fate === dense) out[at] = steps;
        return fate;
      }
      if (tinyStep) {
        stepNearZero();
        continue;
      }
      if (turn) {
        [dx, dy, orbit, index, record] = [zx, zy, critical, 0, noMore];
      }
      if (deepest) rescale();
    }
  }

  // The present point itself, instead of its distance, as [x, y, exponent].
  function presentPoint() {
    const [zx, zy, exponent] = orbit.small.get(index) ?? [orbit.re[index], orbit.im[index], 0];
    if (zx === 0 && zy === 0) return [dx, dy, s];
    const common = Math.max(exponent, s), p = powerOfTwo(exponent - common), q = powerOfTwo(s - common);
    return [p * zx + q * dx, p * zy + q * dy, common];
  }

  // Newton's method for a cycle of the present c, as in findCycle(), started at the point
  // (x, y) 2^unit.
  function solveCycle({ x, y, unit }, period, out, at, largest = 4) {
    let lx = Infinity, ly = 0;
    for (let round = 0; round < 16; round++) {
      // d starts at (x, y) 2^unit, and v at 2^unit, so that v / 2^unit is the derivative.
      orbit = critical;
      index = steps = nearest = 0;
      record = noMore;
      [dx, dy, vx, vy] = [x, y, 1, 0];
      spacing = 0;
      setScale(unit);
      if (s > tiny) rescale();
      if (advance(period, out, at) !== undecided) return;
      const [zx, zy, exponent] = presentPoint();
      const factor = powerOfTwo(s - unit), ax = vx * factor, ay = vy * factor;
      if (!isPromising(ax, ay, lx, ly, largest)) return;
      if (Math.abs(ax - lx) + Math.abs(ay - ly) < 1e-6) return { x, y, unit, period, lx: ax, ly: ay };
      [lx, ly] = [ax, ay];
      const hx = ax - 1, size = hx * hx + ay * ay, shrink = powerOfTwo(exponent - unit);
      const gx = zx * shrink - x, gy = zy * shrink - y;
      x -= (gx * hx + gy * ay) / size;
      y -= (gy * hx - gx * ay) / size;
    }
  }

  // Whether a cycle attracts the orbit. If so, its multiplier is written.
  function isCaught(out, at) {
    const [x, y, unit] = presentPoint(), candidates = possiblePeriods(returns);
    const alike = orbit === main && index === steps && Math.hypot(dx, dy) < 2 ** -10 * Math.hypot(x, y) * powerOfTwo(unit - s);
    if (alike && inVain.has(steps)) return false;
    const state = [orbit, index, steps, dx, dy, vx, vy, s, spacing, nearest, record, returns.length];
    let caught = false;
    for (const period of candidates) {
      const found = solveCycle({ x, y, unit }, period, out, at, 1);
      if (!isAttracting(found)) continue;
      const cycle = shortestCycle(found, (from, shorter) => solveCycle(from, shorter, out, at));
      ox += step;
      describeCycle(out, at, cycle, solveCycle(cycle, cycle.period, [], 0));
      caught = true;
      break;
    }
    returns.length = state.pop();
    [orbit, index, steps, dx, dy, vx, vy, s, spacing, nearest, record] = state;
    setScale(s);
    if (alike && !caught) inVain.add(steps);
    return caught;
  }

  return (column, row, out, at) => {
    ox = left + column * step;
    oy = top - row * step;
    spacing = step;
    orbit = main;
    index = steps = julia ? 0 : 1;
    setScale(deepest ? depth : 0);
    [dx, dy, vx, vy] = [ex, ey, h, 0];
    nearest = Infinity;
    record = 0;
    returns.length = 0;
    if (julia) {
      // Only the starting point differs from the reference, not c.
      ox = oy = spacing = 0;
      setScale(s);
      return advance(limit, out, at);
    }
    // Newton's method costs as much as many steps, so an orbit has to look caught twice in a row.
    let test = firstTest, mark = 0, markScale = 0, suspicions = 0;
    while (steps < limit) {
      const fate = advance(Math.min(limit, Math.max(test, steps)), out, at);
      if (fate !== undecided) return fate;
      if (steps >= limit) break;
      const last = returns.at(-1), rest = steps % last;
      if (rest) {
        const next = advance(Math.min(limit, steps + last - rest), out, at);
        if (next !== undecided) return next;
      }
      test = 2 * steps;
      if (steps % last) continue;
      const growth = Math.hypot(vx, vy);
      suspicions = mayBeCaught(mark * powerOfTwo(markScale - s), growth) ? suspicions + 1 : 0;
      [mark, markScale] = [growth, s];
      if (suspicions > 1 && isCaught(out, at)) return inside;
    }
    return undecided;
  };
}
