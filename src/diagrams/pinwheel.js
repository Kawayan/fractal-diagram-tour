import { createMosaic } from './mosaic.js';
import { createSubstitution, levelsInView } from './substitution-tiling.js';

const none = [0, 0, 1], whole = [1, 0, 1], half = [1, 0, 2];
const fifth = [1, 0, 5], twoFifths = [2, 0, 5], threeFifths = [3, 0, 5], fourFifths = [4, 0, 5], tenth = [1, 0, 10];

// Right triangles with legs 1 and 2, given by the right angle, the end of the short leg
// and the end of the long one. The edge of a tile is its short leg.
export const pinwheelTiling = createSubstitution({
  radicand: 5, factor: Math.sqrt(5), edge: Math.sqrt(5), reach: 0.22,
  tilts: [[0, 0, 0]],
  children: [[
    [0, 0, [[none, twoFifths, threeFifths], [half, none, half], [none, none, whole]]],
    [0, 0, [[none, fourFifths, fifth], [none, whole, none], [whole, none, none]]],
    [0, 0, [[half, twoFifths, tenth], [whole, none, none], [half, none, half]]],
    [0, 0, [[none, twoFifths, threeFifths], [half, none, half], [none, fourFifths, fifth]]],
    [0, 0, [[half, twoFifths, tenth], [none, fourFifths, fifth], [half, none, half]]],
  ]],
  // The third child lies inside its parent, so its ancestors grow in all directions.
  parents: [[0, 0, [[none, whole, none], [[5, 0, 2], [-1, 0, 1], [-1, 0, 2]], [none, [-1, 0, 1], [2, 0, 1]]]]],
  seed: ({ one }) => [[0, 0, [[3n * one / 2n, one], [5n * one / 2n, -one], [-5n * one / 2n, -one]]]],
});

export function drawPinwheel(frame) {
  const { width, height } = frame;
  const levels = levelsInView(pinwheelTiling, frame, 34, 3);
  const mosaic = createMosaic(frame, levels, { nested: true });
  const reach = 0.62 * Math.hypot(width, height) / 2;
  const corners = new Float64Array(6);

  pinwheelTiling.visitTiles(frame, levels, 0, (index, kind, state, ax, ay, bx, by, cx, cy) => {
    const clockwise = (bx - ax) * (cy - ay) > (by - ay) * (cx - ax);
    if (clockwise) corners.set([ax, ay, cx, cy, bx, by]);
    else corners.set([ax, ay, bx, by, cx, cy]);
    mosaic.outline(index, corners);
    if (!mosaic.shows(index)) return;
    // The grain runs along the long leg. Like brushed metal, it shines where it crosses the
    // direction to the lamp above the middle of the canvas.
    const x = (ax + bx + cx) / 3 - width / 2, y = (ay + by + cy) / 3 - height / 2, away = Math.hypot(x, y) + 1e-9;
    const cross = ((cx - ax) * y - (cy - ay) * x) / away / Math.hypot(cx - ax, cy - ay);
    const falloff = 1 / (1 + 0.8 * away * away / reach / reach);
    mosaic.tile(index, corners, 0.12 + 0.84 * falloff * (0.28 + 0.72 * cross * cross), clockwise ? 0 : 1);
    mosaic.grain(index, ax, ay, bx, by, cx, cy);
  });
  mosaic.paint();
}
