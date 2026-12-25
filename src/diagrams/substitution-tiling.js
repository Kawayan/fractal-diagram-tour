import { viewUnit } from '../view/classic-view.js';
import { worldSpan } from './diagram-catalog.js';
import { smooth } from './smooth.js';

// The ages at which the lines and the colors of a level come in, and the age that the next
// level has at zoom level 0.
const lineAge = 0.42, fillAge = 0.64, openingAge = 0.2;

// Tilings that repeat themselves: every tile splits into smaller tiles of the same kinds.
// Applied downward this gives detail at any magnification, and applied upward it covers
// the plane, so the picture has neither a border nor a finest level.
//
// A tile is a triangle (a, b, c) or, for the kinds listed as parallelograms, the shape
// a, b, b + c − a, c. It has a state of 0 or 1. A step is [kind, turn, weights]: it leads
// from a tile to one of another kind, whose corners are combinations of the corners
// (a, b, c). Turn is 1 where the state changes. The weights have the form
// [p, q, r] = (p + q√d) / r, so they are known to any precision.
//   radicand  d
//   factor    how much smaller the children of a tile are
//   edge      the edge of a tile at level 0, in world units
//   tilts     for each kind, the slope of its surface in state 0 as a combination of its
//             corners divided by the edge. State 1 slopes the other way.
//   children  the steps from a tile of each kind to its children
//   parents   the steps from a tile at level 0 to its ancestors at levels −1, −2, ...,
//             repeating from the start after the last one
//   seed      the tiles at level 0 as [kind, state, corners], from { one, root }: the fixed-
//             point number 1 and the square root of a fixed-point number
//   reach     the ancestors n levels up cover the disk of radius reach × factor^n
//             around the origin
export function createSubstitution({ radicand, factor, edge, parallelograms = [], tilts, children, parents, seed, reach }) {
  const number = ([p, q, r]) => (p + q * Math.sqrt(radicand)) / r;
  const slanted = children.map((_, kind) => parallelograms.includes(kind));
  const steps = children.map((list) => list.map(([kind, turn, weights]) =>
    ({ kind, turn, weights: Float64Array.from(weights.flat().map(number)) })));
  const exact = new Map();

  // The steps in fixed point with the given number of fraction bits, and the ancestors of
  // the seed so far.
  function precise(bits) {
    if (exact.has(bits)) return exact.get(bits);
    const shift = BigInt(bits), one = 1n << shift;
    const root = (value) => squareRoot(value << shift);
    const surd = root(BigInt(radicand) << shift);
    const fixed = ([kind, turn, weights]) => [kind, turn, weights.map((row) =>
      row.map(([p, q, r]) => ((BigInt(p) << shift) + BigInt(q) * surd) / BigInt(r)))];
    const level = {
      shift, children: children.map((list) => list.map(fixed)), parents: parents.map(fixed),
      ancestors: [seed({ one, root, surd })],
    };
    // Neighboring zoom levels share a precision, so only a few are ever in use.
    if (exact.size > 3) exact.delete(exact.keys().next().value);
    exact.set(bits, level);
    return level;
  }

  const follow = ([kind, turn, weights], [, state, corners], shift) => [kind, state ^ turn, weights.map((row) =>
    [0, 1].map((axis) => row[0] * corners[0][axis] + row[1] * corners[1][axis] + row[2] * corners[2][axis] >> shift))];

  // Trails tell this many generations.
  const ancestry = 4;

  // Calls visit(index, kind, state, ax, ay, bx, by, cx, cy, slopeX, slopeY, trail) for the
  // tiles of the given levels that come within `margin` edges of the canvas, with their
  // corners in pixels. The slope is the sum of the slopes of the tile and its ancestors,
  // times the relief of their level. The trail has four bits for the tile (its kind, then
  // its place among the children of its parent), and more significant ones for its ancestors.
  function visitTiles({ view, unit, width, height }, levels, margin, visit) {
    const bits = 64 * Math.ceil((Math.max(0, Number(view.level)) + 72) / 64);
    const { shift, children: rules, parents: climbs, ancestors } = precise(bits);
    const center = [view.x, view.y].map((value) => view.level > 0n
      ? (value << shift) / (viewUnit << view.level) : (value << shift - view.level) / viewUnit);
    // Pixels per unit in the last place.
    const fine = unit * 2 ** -bits;
    const toPixels = (corner, axis) => axis
      ? height / 2 - Number(corner[1] - center[1]) * fine
      : width / 2 + Number(corner[0] - center[0]) * fine;
    const first = levels[0].level, last = levels.length - 1;
    const borders = levels.map((level) => margin * level.edge);
    const outside = (border, ax, ay, bx, by, cx, cy, dx, dy) => Math.max(ax, bx, cx, dx) < -border || Math.min(ax, bx, cx, dx) > width + border
        || Math.max(ay, by, cy, dy) < -border || Math.min(ay, by, cy, dy) > height + border;
    const reliefs = levels.map((level) => level.relief / level.edge);

    function descend(index, kind, state, ax, ay, bx, by, cx, cy, slopeX, slopeY, trail) {
      const skewed = slanted[kind];
      if (outside(borders[index < 0 ? 0 : index], ax, ay, bx, by, cx, cy, skewed ? bx + cx - ax : ax, skewed ? by + cy - ay : ay)) return;
      if (index >= 0) {
        const tilt = tilts[kind], relief = state ? -reliefs[index] : reliefs[index];
        slopeX += relief * (tilt[0] * ax + tilt[1] * bx + tilt[2] * cx);
        slopeY -= relief * (tilt[0] * ay + tilt[1] * by + tilt[2] * cy);
        visit(index, kind, state, ax, ay, bx, by, cx, cy, slopeX, slopeY, trail);
        if (index === last) return;
      }
      const list = steps[kind];
      for (let child = 0; child < list.length; child++) {
        const { kind: next, turn, weights: w } = list[child];
        descend(index + 1, next, state ^ turn,
          w[0] * ax + w[1] * bx + w[2] * cx, w[0] * ay + w[1] * by + w[2] * cy,
          w[3] * ax + w[4] * bx + w[5] * cx, w[3] * ay + w[4] * by + w[5] * cy,
          w[6] * ax + w[7] * bx + w[8] * cx, w[6] * ay + w[7] * by + w[8] * cy,
          slopeX, slopeY, (trail << 4 | next << 3 | child) & 0xffff);
      }
    }

    // Tiles much larger than the canvas are split in fixed point. The rest are small
    // enough for doubles to place their corners within a small fraction of a pixel.
    function descendExactly(index, tile, trail) {
      const [kind, state, corners] = tile;
      const [a, b, c] = corners;
      const ax = toPixels(a, 0), ay = toPixels(a, 1), bx = toPixels(b, 0), by = toPixels(b, 1), cx = toPixels(c, 0), cy = toPixels(c, 1);
      if (index >= 0 || levels[0].edge * factor ** -index < 2 ** 24) {
        descend(index, kind, state, ax, ay, bx, by, cx, cy, 0, 0, trail);
        return;
      }
      // The fourth corner may lie in the view while the others are too far away for doubles.
      const d = slanted[kind] ? [0, 1].map((axis) => b[axis] + c[axis] - a[axis]) : a;
      if (outside(borders[0], ax, ay, bx, by, cx, cy, toPixels(d, 0), toPixels(d, 1))) return;
      for (const [child, step] of rules[kind].entries()) {
        descendExactly(index + 1, follow(step, tile, shift), (trail << 4 | step[0] << 3 | child) & 0xffff);
      }
    }

    const distance = Math.hypot(Number(center[0]), Number(center[1])) * 2 ** -bits + Math.hypot(width, height) / 2 / unit;
    const climb = Math.max(0, ancestry - first, Math.ceil(Math.log(distance / reach) / Math.log(factor)));
    while (ancestors.length <= climb) {
      const step = climbs[(ancestors.length - 1) % climbs.length];
      ancestors.push(ancestors.at(-1).map((tile) => follow(step, tile, shift)));
    }
    for (const tile of ancestors[climb]) descendExactly(-climb - first, tile, 0);
  }

  return { factor, edge, visitTiles };
}

// The whole part of the square root of a BigInt.
export function squareRoot(value) {
  if (value < 2n) return value;
  let root = 1n << BigInt(value.toString(2).length + 1 >> 1);
  for (;;) {
    const next = root + value / root >> 1n;
    if (next >= root) return root;
    root = next;
  }
}

// The levels of a tiling to draw. A level is complete once the edges of its tiles have about
// the given size in CSS pixels. Before that it comes in over its parents: first its lines, then
// its colors and relief. A level's age is 1 when it is complete, 2 when its children are, and
// so on. Its relief then fades, so that the ancestors of the tiles stay visible as larger forms.
//   generations  how many levels to list before the last one
//   fading       the relief a level keeps at each step in age
export function levelsInView({ factor, edge }, { name, unit, width, height, dot }, size, generations, fading = 0) {
  const steps = (ratio) => Math.log(ratio) / Math.log(factor);
  // The size gives way a little so that every canvas shows the same step between two levels
  // at the same zoom level, and only complete tiles at the start.
  const opening = height / worldSpan(name, width / height);
  const depth = steps(unit / opening) + Math.round(steps(edge * opening / size / dot) - openingAge) + openingAge;
  const last = Math.ceil(depth - lineAge);
  return Array.from({ length: generations + 1 }, (_, index) => {
    const level = last - generations + index, age = depth - level + 1;
    const fill = smooth((age - fillAge) / (1 - fillAge)), oldest = Math.max(0, Math.min(1, generations + 1 + lineAge - age));
    return {
      level, age, edge: edge * unit * factor ** -level,
      lines: smooth((age - lineAge) / 0.33), fill, relief: age < 1 ? fill : fading ** (age - 1) * oldest,
    };
  });
}
