import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ammannBeenkerTiling } from '../src/diagrams/ammann-beenker.js';
import { penroseTilings } from '../src/diagrams/penrose.js';
import { pinwheelTiling } from '../src/diagrams/pinwheel.js';
import { squareRoot } from '../src/diagrams/substitution-tiling.js';
import { viewUnit } from '../src/view/classic-view.js';

const phi = (1 + Math.sqrt(5)) / 2;
const [rhombuses, kitesAndDarts] = penroseTilings;
const tilings = { rhombuses, kitesAndDarts, ammannBeenker: ammannBeenkerTiling, pinwheel: pinwheelTiling };

// Tiles with edges of about `size` pixels around a point given in 48-bit fixed point.
function tilesAt(tiling, name, [x, y], zoom, { size = 24, width = 480, height = 360, generations = 0 } = {}) {
  const level = Math.floor(Math.log(tiling.edge * 100 * 2 ** (zoom % 1) / size) / Math.log(tiling.factor));
  const unit = 100 * 2 ** zoom, finest = level + Math.round(Math.floor(zoom) * Math.LN2 / Math.log(tiling.factor));
  const levels = Array.from({ length: generations + 1 }, (_, index) => {
    const at = finest - generations + index;
    return { level: at, edge: tiling.edge * unit * tiling.factor ** -at, relief: 0 };
  });
  const view = { x: x << BigInt(Math.floor(zoom)), y: y << BigInt(Math.floor(zoom)), level: BigInt(Math.floor(zoom)) };
  const tiles = levels.map(() => []);
  tiling.visitTiles({ view, unit, width, height }, levels, 0, (index, kind, state, ax, ay, bx, by, cx, cy) => {
    const corners = [[ax, ay], [bx, by], [cx, cy]];
    if (name === 'ammannBeenker' && kind === 0) corners.splice(2, 0, [bx + cx - ax, by + cy - ay]);
    tiles[index].push({ kind, state, corners });
  });
  return { tiles, levels, width, height };
}

const cross = ([ax, ay], [bx, by], [cx, cy]) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
const holds = ({ corners }, point) => {
  const sides = corners.map((corner, index) => cross(corner, corners[(index + 1) % corners.length], point));
  return sides.every((side) => side > 0) || sides.every((side) => side < 0);
};
const length = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);

// Places near the origin, at any depth, and very far from it.
const places = [
  { center: [0n, 0n], zoom: 0 }, { center: [viewUnit / 3n, -viewUnit / 7n], zoom: 0.6 },
  { center: [viewUnit / 5n, viewUnit / 11n], zoom: 40.3 }, { center: [-(10n ** 9n) * viewUnit, 7n ** 11n * viewUnit], zoom: 0.4 },
  { center: [21n * viewUnit / 2n, 0n], zoom: 95.7 }, { center: [0n, 0n], zoom: 99.7 },
];

test('each tiling covers every point exactly once, at any depth and distance', () => {
  for (const [name, tiling] of Object.entries(tilings)) {
    for (const { center, zoom } of places) {
      const { tiles, width, height } = tilesAt(tiling, name, center, zoom, { generations: 2 });
      for (const list of tiles) {
        for (let index = 0; index < 300; index++) {
          // An irrational lattice, which does not hit the edges.
          const point = [(0.31 + index * 0.7548776662) % 1 * width, (0.17 + index * 0.5698402910) % 1 * height];
          const count = list.filter((tile) => holds(tile, point)).length;
          assert.equal(count, 1, `${name} at zoom ${zoom}: ${count} tiles at ${point}`);
        }
      }
    }
  }
});

test('all tiles of a kind are congruent and smaller than their parents by the stated factor', () => {
  const shapes = { rhombuses: [[1, phi], [1, 1 / phi]], kitesAndDarts: [[1, 1 / phi], [1, 1 / phi]], pinwheel: [[1, 2]] };
  for (const [name, tiling] of Object.entries(tilings)) {
    for (const { center, zoom } of places) {
      const { tiles, levels } = tilesAt(tiling, name, center, zoom, { generations: 1 });
      for (const [index, list] of tiles.entries()) {
        const { edge } = levels[index];
        for (const { kind, corners: [a, b, c, d] } of list) {
          const sides = d ? [length(a, b), length(b, c), length(c, d), length(d, a)] : [length(a, b), length(b, c), length(c, a)];
          const has = (expected) => sides.some((side) => Math.abs(side / edge - expected) < 1e-5);
          if (name === 'ammannBeenker') assert(has(1) && (d ? sides.every((side) => Math.abs(side / edge - 1) < 1e-5) : has(Math.SQRT2)));
          else assert(shapes[name][kind].every(has), `${name} ${kind}: ${sides.map((side) => side / edge)}`);
        }
      }
    }
  }
});

test('Penrose and Ammann–Beenker tiles meet edge to edge', () => {
  for (const name of ['rhombuses', 'kitesAndDarts', 'ammannBeenker']) {
    const { tiles: [list], width, height } = tilesAt(tilings[name], name, [viewUnit / 3n, viewUnit / 7n], 0.2);
    const edges = new Map();
    for (const { corners } of list) {
      for (const [index, a] of corners.entries()) {
        const b = corners[(index + 1) % corners.length], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
        if (x < 0 || y < 0 || x > width || y > height) continue;
        const key = `${Math.round(x)},${Math.round(y)}`;
        edges.set(key, [...edges.get(key) ?? [], length(a, b)]);
      }
    }
    assert(edges.size > 200);
    for (const [key, lengths] of edges) {
      assert.equal(lengths.length, 2, `${name}: ${lengths.length} edges with their middle at ${key}`);
      assert(Math.abs(lengths[0] - lengths[1]) < 1e-6);
    }
  }
});

test('the kinds of tiles occur in the golden and silver ratios', () => {
  const ratioOf = (name, wanted) => {
    const { tiles: [list], width, height } = tilesAt(tilings[name], name, [viewUnit / 3n, viewUnit / 7n], 0, { size: 5, width: 1200, height: 900 });
    const inside = list.filter(({ corners }) => corners.every(([x, y]) => x > 0 && y > 0 && x < width && y < height));
    const count = inside.filter(({ kind }) => kind === wanted).length;
    return count / (inside.length - count);
  };
  assert(Math.abs(ratioOf('rhombuses', 0) - phi) < 0.02, 'thick to thin rhombuses');
  assert(Math.abs(ratioOf('kitesAndDarts', 1) - phi) < 0.02, 'kites to darts');
  // Two half squares make a square, and there are √2 rhombuses for each.
  assert(Math.abs(2 * ratioOf('ammannBeenker', 0) - Math.SQRT2) < 0.02, 'rhombuses to squares');
});

test('the Penrose rhombs have fivefold symmetry around the opening view', () => {
  const { tiles: [list], width, height } = tilesAt(rhombuses, 'rhombuses', [21n * viewUnit / 2n, 0n], 0, { size: 30, width: 1100, height: 1100 });
  const points = new Map();
  for (const { corners } of list) for (const [x, y] of corners) points.set(`${Math.round(x)},${Math.round(y)}`, [x - width / 2, y - height / 2]);
  const vertices = [...points.values()], near = vertices.filter((point) => Math.hypot(...point) < 480);
  assert(near.length > 300);
  const cos = Math.cos(2 * Math.PI / 5), sin = Math.sin(2 * Math.PI / 5);
  for (const [x, y] of near) assert(vertices.some((point) => length(point, [cos * x - sin * y, sin * x + cos * y]) < 1e-6));
});

test('squareRoot finds the whole part of the root', () => {
  for (const value of [0n, 1n, 2n, 3n, 4n, 15n, 16n, 17n, 10n ** 40n - 1n, 10n ** 40n]) {
    const root = squareRoot(value);
    assert(root * root <= value && (root + 1n) ** 2n > value, String(value));
  }
});
