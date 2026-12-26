import { createMosaic, lampDirection } from './mosaic.js';
import { createSubstitution, levelsInView } from './substitution-tiling.js';

const silver = 1 + Math.SQRT2;
const none = [0, 0, 1], whole = [1, 0, 1];
const small = [-1, 1, 1]; // √2 − 1
const large = [2, -1, 1]; // 2 − √2
const outer = [3, -2, 1], beyond = [-3, 2, 1], minus = [-2, 1, 1];
const halfLarge = [2, -1, 2], halfRoot = [0, 1, 2];

// Rhombuses with an angle of 45° (kind 0), given by the corner of that angle and its two
// neighbors, and halves of squares (1), given by an end of the diagonal, the right angle
// and the other end.
export const ammannBeenkerTiling = createSubstitution({
  radicand: 2, factor: silver, edge: 1, reach: 1, parallelograms: [0],
  tilts: [[0, 0, 0], [0, 0, 0]],
  children: [
    [
      [0, 0, [[outer, small, small], [large, none, small], [large, small, none]]],
      [0, 0, [[beyond, large, large], [minus, large, whole], [minus, whole, large]]],
      [0, 0, [[none, none, whole], [beyond, large, large], [outer, small, small]]],
      [1, 0, [[large, none, small], [outer, small, small], [none, none, whole]]],
      [1, 0, [[minus, large, whole], [beyond, large, large], [none, none, whole]]],
      [1, 0, [[minus, whole, large], [beyond, large, large], [none, whole, none]]],
      [1, 0, [[large, small, none], [outer, small, small], [none, whole, none]]],
    ], [
      [0, 0, [[halfLarge, small, halfLarge], [halfLarge, none, halfRoot], [none, small, large]]],
      [0, 0, [[halfRoot, none, halfLarge], [halfLarge, small, halfLarge], [small, large, none]]],
      [1, 0, [[small, large, none], [halfRoot, none, halfLarge], [whole, none, none]]],
      [1, 0, [[halfLarge, none, halfRoot], [halfLarge, small, halfLarge], [halfRoot, none, halfLarge]]],
      [1, 0, [[none, small, large], [halfLarge, small, halfLarge], [none, whole, none]]],
    ],
  ],
  // The star of eight rhombuses around the origin is the middle of a larger star.
  parents: [[0, 0, [[[1, 2, 1], [0, -1, 1], [0, -1, 1]], [[0, 1, 1], [0, -1, 1], whole], [[0, 1, 1], whole, [0, -1, 1]]]]],
  seed({ one, root }) {
    const half = root(one / 2n);
    const directions = [[one, 0n], [half, half], [0n, one], [-half, half], [-one, 0n], [-half, -half], [0n, -one], [half, -half]];
    return directions.map(([x, y], index) => {
      const [nextX, nextY] = directions[(index + 1) % 8];
      return [0, 0, [[x + nextX, y + nextY], [x, y], [nextX, nextY]]];
    });
  },
});

// The acute corners of rhombuses meet in stars of up to eight. How many rhombuses the larger
// star of a rhombus has follows from the places of its last three ancestors.
const generations = 0xfff;
let stars;

function countStars() {
  const unit = 100, size = 5200, tips = new Map(), rhombuses = [];
  const key = (x, y) => Math.round(x / 4) * 4096 + Math.round(y / 4);
  const levels = [{ level: 1, edge: unit / silver, relief: 0 }];
  // Shifted by an odd distance, no corner lies on the border between two keys.
  const view = { x: 0n, y: 0n, level: 0n };
  ammannBeenkerTiling.visitTiles({ view, unit, width: size, height: size }, levels, 0, (index, kind, state, ax, ay, bx, by, cx, cy, slopeX, slopeY, trail) => {
    if (kind) return;
    const ends = [key(ax, ay), key(bx + cx - ax, by + cy - ay)];
    for (const end of ends) tips.set(end, (tips.get(end) ?? 0) + 1);
    rhombuses.push([trail & generations, ends]);
  });
  const table = new Uint8Array(generations + 1);
  for (const [trail, ends] of rhombuses) table[trail] = Math.max(table[trail], ...ends.map((end) => tips.get(end)));
  return table;
}

export function drawAmmannBeenker(frame) {
  const { width, height } = frame;
  stars ??= countStars();
  const levels = levelsInView(ammannBeenkerTiling, frame, 40, 1);
  const mosaic = createMosaic(frame, levels);
  const reach = 0.62 * Math.hypot(width, height) / 2;
  const corners = new Float64Array(8), half = new Float64Array(6);

  ammannBeenkerTiling.visitTiles(frame, levels, 1, (index, kind, state, ax, ay, bx, by, cx, cy, slopeX, slopeY, trail) => {
    const clockwise = (bx - ax) * (cy - ay) > (by - ay) * (cx - ax);
    // One half stands for the whole square.
    if (kind && clockwise) return;
    const dx = kind ? ax + cx - bx : bx + cx - ax, dy = kind ? ay + cy - by : by + cy - ay;
    if (kind) corners.set([ax, ay, bx, by, cx, cy, dx, dy]);
    else if (clockwise) corners.set([ax, ay, cx, cy, dx, dy, bx, by]);
    else corners.set([ax, ay, bx, by, dx, dy, cx, cy]);
    mosaic.outline(index, corners);
    if (!mosaic.shows(index)) return;
    const x = (corners[0] + corners[4] - width) / 2, y = (corners[1] + corners[5] - height) / 2;
    const falloff = 1 / (1 + 0.7 * (x * x + y * y) / reach / reach);
    const star = kind ? 0 : stars[trail & generations];
    const tone = kind ? 0.1 + 0.3 * falloff : star === 8 ? 0.2 + 0.74 * falloff : 0.16 + (star === 6 ? 0.66 : star === 4 ? 0.54 : 0.44) * falloff;
    // Each rhombus is folded along its long diagonal, and each square along one of its own.
    const [x0, y0, x1, y1, x2, y2, x3, y3] = corners;
    const slant = (x2 - x0) * lampDirection[1] - (y2 - y0) * lampDirection[0];
    const fold = (star === 8 ? 0.07 : 0.035) * slant / Math.hypot(x2 - x0, y2 - y0);
    half.set([x0, y0, x1, y1, x2, y2]);
    mosaic.tile(index, half, tone + fold, kind || star === 8 ? 0 : 1, false);
    half.set([x2, y2, x3, y3, x0, y0]);
    mosaic.tile(index, half, tone - fold, kind || star === 8 ? 0 : 1, false);
  });
  mosaic.paint();
}
