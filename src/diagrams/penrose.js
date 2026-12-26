import { createMosaic } from './mosaic.js';
import { createSubstitution, levelsInView } from './substitution-tiling.js';

const phi = (1 + Math.sqrt(5)) / 2;
const none = [0, 0, 1], whole = [1, 0, 1];
const golden = [-1, 1, 2]; // 1/φ
const rest = [3, -1, 2]; // 1 − 1/φ
const up = [1, 1, 2]; // φ
const back = [1, -1, 2]; // 1 − φ

// Halves of rhombuses, cut along the diagonal from a to b: thick (kind 0) and thin (1).
// The tiling is the shadow of a roof of equal rhombuses, all of the same slope. State 0
// means that the roof rises from a to b, and state 1 that it falls.
const rhombuses = createSubstitution({
  radicand: 5, factor: phi, edge: 7 / phi, reach: 1.27,
  tilts: [[-(phi ** -2), phi ** -2, 0], [-(phi ** 2), phi ** 2, 0]],
  children: [
    [
      [0, 1, [[rest, golden, none], [whole, none, none], [rest, none, golden]]],
      [0, 0, [[none, whole, none], [none, none, whole], [rest, golden, none]]],
      [1, 1, [[none, none, whole], [rest, none, golden], [rest, golden, none]]],
    ], [
      [0, 1, [[whole, none, none], [none, none, whole], [none, golden, rest]]],
      [1, 1, [[none, whole, none], [none, golden, rest], [whole, none, none]]],
    ],
  ],
  parents: [[0, 1, [[none, whole, none], [up, back, none], [none, back, up]]]],
  seed({ one, root, surd }) {
    const x = 7n * one / 2n, y = 7n * root(5n * one - 2n * surd) / 2n;
    return [y, -y].map((side) => [0, 0, [[-x, 0n], [x, 0n], [0n, side]]]);
  },
});

// The slope of a half tile that rises along its axis from a to c and falls away from the
// axis toward b. In edges of the tile, the axis has this length and b lies this far from
// it, beside the point `foot` of the way from a to c.
function folded({ length, foot, distance }, rise, fall) {
  const b = -fall / distance, c = rise / length - b * foot;
  return [-b - c, b, c];
}
const kite = { length: 1, foot: phi ** -2 / 2, distance: Math.sin(Math.PI / 5) };
const dart = { length: 1 / phi, foot: phi ** 2 / 2, distance: Math.sin(Math.PI / 5) };

// Halves of darts (0) and kites (1), cut along the axis from a to c.
const kitesAndDarts = createSubstitution({
  radicand: 5, factor: phi, edge: 4.4 * phi, reach: 1.5,
  tilts: [folded(dart, 1.1, 0.35), folded(kite, -0.6, 0.2)],
  children: [
    [
      [0, 0, [[none, whole, none], [none, none, whole], [rest, golden, none]]],
      [1, 0, [[none, none, whole], [rest, golden, none], [whole, none, none]]],
    ], [
      [0, 0, [[none, none, whole], [golden, none, rest], [none, rest, golden]]],
      [1, 0, [[golden, none, rest], [whole, none, none], [none, whole, none]]],
      [1, 0, [[golden, none, rest], [none, rest, golden], [none, whole, none]]],
    ],
  ],
  parents: [[1, 0, [[up, [-1, 0, 1], rest], [none, none, whole], [none, up, back]]]],
  seed({ one, root, surd }) {
    const phi = (one + surd) / 2n, y = 11n * root(10n * one + 2n * surd) / 10n;
    const tail = -11n * phi / 10n;
    return [y, -y].map((side) => [1, 0, [[11n * phi / 10n + 22n * one / 10n, side], [-3n * tail, 0n], [tail, 0n]]]);
  },
});

export const penroseTilings = [rhombuses, kitesAndDarts];

export function drawPenrose(frame) {
  const { options, width, height } = frame;
  const tiling = penroseTilings[options.mode];
  const levels = levelsInView(tiling, frame, 40, 5, 0.3);
  const mosaic = createMosaic(frame, levels);
  const lined = levels.length - 3;
  const corners = new Float64Array(options.mode ? 6 : 8);
  // A lamp above the middle of the canvas.
  const reach = 0.62 * Math.hypot(width, height) / 2, lamp = 0.55 * reach;

  tiling.visitTiles(frame, levels, 2, (index, kind, state, ax, ay, bx, by, cx, cy, slopeX, slopeY) => {
    const first = (bx - ax) * (cy - ay) < (by - ay) * (cx - ax);
    if (options.mode) {
      if (first && index >= lined) mosaic.line(index, ax, ay, bx, by, cx, cy);
      corners.set([ax, ay, bx, by, cx, cy]);
    } else {
      // One half stands for the whole rhombus.
      if (!first) return;
      const dx = ax + bx - cx, dy = ay + by - cy;
      if (index >= lined) {
        if (state) mosaic.line(index, ax, ay, dx, dy, bx, by);
        else mosaic.line(index, ax, ay, cx, cy, bx, by);
      }
      corners.set([ax, ay, cx, cy, bx, by, dx, dy]);
    }
    if (!mosaic.shows(index)) return;
    const x = (width - ax - bx) / 2, y = (ay + by - height) / 2, away = x * x + y * y;
    const facing = (lamp - slopeX * x - slopeY * y) / Math.sqrt((1 + slopeX * slopeX + slopeY * slopeY) * (away + lamp * lamp));
    const lit = Math.max(0, facing + 0.35) / 1.35 / (1 + 0.55 * away / reach / reach);
    const tint = options.mode ? 1 - kind : kind;
    mosaic.tile(index, corners, 0.1 + 0.86 * lit ** 0.9 - 0.06 * tint, tint, !options.mode);
  });
  mosaic.paint();
}
