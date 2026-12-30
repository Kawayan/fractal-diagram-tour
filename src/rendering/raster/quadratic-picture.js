import { fromViewFixedAt, viewUnit } from '../../view/classic-view.js';
import { createDeepFollower } from './deep-orbits.js';
import { createDomeFollower } from './julia-domes.js';
import { createSkips } from './orbit-skips.js';
import { bailoutFor, createShallowFollower, describeCardioid, describePeriodTwo, escaped, findTrap, roughest, undecided } from './point-orbits.js';
import { createKernelFollower } from './quadratic-kernel.js';
import { createOrbit } from './reference-orbit.js';
import { shallowViewport } from './viewport.js';

// From this level on, points are followed by their distance to a reference orbit. Doubles
// alone would still do for some levels more, but the reference lets orbits skip steps.
const deepLevel = 18;
// Binary digits beyond the zoom level. An orbit serves until fewer than `leastGuard` are
// left, so zooming into one place needs a new orbit only every hundred levels.
const guard = 144, leastGuard = 44;
// The reference may be this many view heights away from the picture.
const farthestReference = 2 ** 10;

const firstLimit = 1 << 10, largestLimit = 1 << 18;
const gridColumns = 28, gridRows = 16;

function toFixed({ x, y, level }, precision) {
  const shift = BigInt(precision) - level;
  return [x, y].map((value) => (shift >= 0n ? value << shift : value >> -shift) / viewUnit);
}

const toDouble = (value, precision) => Number(value >> BigInt(precision - 60)) / 2 ** 60;

// The orbits of the latest deep picture.
let kept;

function findOrbits(name, options, view, scale) {
  const level = Number(view.level), julia = name === 'julia';
  const key = julia ? `${name} ${options.x} ${options.y} ${options.level}` : name;
  if (kept?.key === key && kept.precision - level >= leastGuard && kept.precision - level < 600) {
    const [x, y] = toFixed(view, kept.precision);
    const reach = BigInt(Math.round(scale * farthestReference)) << BigInt(kept.precision - level);
    const near = (a, b) => a - b < reach && b - a < reach;
    if (near(x, kept.x) && near(y, kept.y)) return kept;
  }
  const precision = level + guard;
  const [x, y] = toFixed(view, precision);
  const [cx, cy] = julia ? toFixed(options, precision) : [x, y];
  const bailout = bailoutFor(toDouble(cx, precision), toDouble(cy, precision));
  const critical = createOrbit(0n, 0n, cx, cy, precision, bailout);
  const main = julia ? createOrbit(x, y, cx, cy, precision, bailout) : critical;
  return kept = { key, precision, x, y, main, critical, bailout };
}

// Turns a function that follows one point into one for a batch of points.
const inBatches = (followPoint) => (columns, rows, start, end, fates, values) => {
  for (let index = start, at = 0; index < end; index++, at++) {
    fates[at] = followPoint(columns[index], rows[index], values, 4 * at);
  }
};

// Returns two functions. followUpTo(limit) makes one that follows the points of the picture, or
// nothing once pause() says that the picture is no longer wanted. describeInside(out, at, column,
// row) tells where a point inside a Julia set lies in its component. (cx, cy) is the parameter
// of a Julia set, and trap its attracting cycle.
function chooseFollower({ name, view, scale, width, height, options }, { julia, cx, cy, trap }, kernel, pause) {
  const level = Number(view.level);
  if (level < deepLevel) {
    const { left, top, step } = shallowViewport(view, scale, width, height);
    const plane = { julia, cx, cy, left, top, step }, rules = { roughest, trap };
    return {
      followUpTo: async (limit) => kernel
        ? createKernelFollower(kernel, plane, limit, rules)
        : inBatches(createShallowFollower(plane, limit, trap)),
      describeInside: trap && createDomeFollower(plane, trap),
    };
  }
  const { precision, x, y, main, critical, bailout } = findOrbits(name, options, view, scale);
  const [centerX, centerY] = toFixed(view, precision), unit = 2 ** (precision - level);
  const step = scale / height;
  const left = Number(centerX - x) / unit - (width - 1) / 2 * step, top = Number(centerY - y) / unit + (height - 1) / 2 * step;
  const reach = Math.hypot(Math.max(Math.abs(left), Math.abs(left + width * step)), Math.max(Math.abs(top), Math.abs(top - height * step)));
  const largestC = julia ? 0 : reach * 2 ** -Math.min(level, 1060);
  const plane = { julia, level, step, left, top, cx: julia ? cx : toDouble(x, precision), cy: julia ? cy : toDouble(y, precision) };
  const followUpTo = async (limit) => {
    for (const orbit of new Set([main, critical])) if (!(await orbit.extend(limit + 2, pause))) return;
    if (kernel) {
      return createKernelFollower(kernel, plane, limit, { orbits: [main, critical], largestC, roughest, trap });
    }
    for (const orbit of new Set([main, critical])) {
      if (orbit.skippedLength === orbit.length && orbit.largestC === largestC) continue;
      orbit.skips = createSkips(orbit, largestC);
      orbit.skippedLength = orbit.length;
      orbit.largestC = largestC;
    }
    return inBatches(createDeepFollower(plane, main, critical, limit, bailout, trap));
  };
  // The orbits have no steps before the first call of followUpTo().
  let describe;
  const describeInside = trap && ((out, at, column, row) => {
    describe ??= createDomeFollower(plane, trap, main, reach) ?? (() => false);
    return describe(out, at, column, row);
  });
  return { followUpTo, describeInside };
}

// Discs of radius 1/4 around 0 and -1 lie in the main cardioid and the
// period-two bulb, respectively. For the cardioid, |λ| = 1 implies
// |c| = |λ(2 - λ)| / 4 >= 1/4. Subtract the center before rounding.
function interiorPicture({ view, scale, width, height }) {
  const unit = viewUnit << view.level;
  const cardioid = view.x > -(unit >> 1n);
  const x = fromViewFixedAt(cardioid ? view.x : view.x + unit, view.level);
  const y = fromViewFixedAt(view.y, view.level);
  const step = scale / height * 2 ** -Number(view.level);
  // Include the edges of the outermost pixels and leave the boundary to
  // the ordinary deep follower when the distance rounds to the radius.
  const farthest = Math.hypot(Math.abs(x) + width * step / 2, Math.abs(y) + height * step / 2);
  if (farthest >= 0.25 - Number.EPSILON) return;
  const describe = cardioid ? describeCardioid : describePeriodTwo;
  const follow = inBatches((column, row, out, at) => describe(out, at,
    x + (column - (width - 1) / 2) * step, y - (row - (height - 1) / 2) * step, step));
  return { limit: 0, follow, settles: false };
}

// Prepares a picture. Returns { limit, follow, describeInside, settles }, or nothing once
// pause() says that the picture is no longer wanted. See createKernelFollower() for follow(), and
// chooseFollower() for describeInside(), which there is for some Julia sets only. `settles`
// tells that points which are undecided at the limit most likely belong to the inside.
//
// The iteration limit comes from a coarse grid of points: it doubles until no point of the
// grid is left undecided, or no more of them get decided by doubling it.
export async function preparePicture(job, pause, kernel) {
  const { name, options, width, height } = job, julia = name === 'julia';
  if (!julia && job.view.level >= deepLevel) {
    const disc = interiorPicture(job);
    if (disc) return disc;
  }
  const [cx, cy] = julia ? toFixed(options, 64).map((value) => toDouble(value, 64)) : [0, 0];
  const trap = julia ? findTrap(cx, cy) : undefined;
  const { followUpTo, describeInside } = chooseFollower(job, { julia, cx, cy, trap }, kernel, pause);
  const total = gridColumns * gridRows;
  const columns = Float64Array.from({ length: total }, (_, index) => (index % gridColumns + 0.5) / gridColumns * width - 0.5);
  const rows = Float64Array.from({ length: total }, (_, index) => (Math.floor(index / gridColumns) + 0.5) / gridRows * height - 0.5);
  const fates = new Uint8Array(total), values = new Float64Array(4 * total);
  let limit = firstLimit, open = total, follow, quiet = 0, anyEscaped = false;
  for (;;) {
    follow = await followUpTo(limit);
    if (!follow) return;
    let left = 0;
    for (let from = 0; from < open; from += gridColumns) {
      const to = Math.min(open, from + gridColumns);
      follow(columns, rows, from, to, fates, values);
      for (let index = from; index < to; index++) {
        anyEscaped ||= fates[index - from] === escaped;
        if (fates[index - from] !== undecided) continue;
        columns[left] = columns[index];
        rows[left++] = rows[index];
      }
      if (!(await pause())) return;
    }
    quiet = left < open || !anyEscaped ? 0 : quiet + 1;
    open = left;
    if (!open || quiet === 2 || limit >= largestLimit) break;
    limit *= 2;
  }
  // Points between those of the grid may need more steps.
  if (limit < largestLimit) follow = await followUpTo(limit *= 8);
  return follow && { limit, follow, describeInside, settles: trap === null };
}
