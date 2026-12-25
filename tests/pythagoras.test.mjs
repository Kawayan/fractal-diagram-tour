import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, zoomTarget } from '../src/diagrams/diagram-catalog.js';
import { pythagorasSquares } from '../src/diagrams/pythagoras.js';
import { toViewFixed } from '../src/view/classic-view.js';

const width = 900, height = 800;
const frameAt = (x, y, unit, angle) => ({
  options: { angle }, unit,
  project: (worldX, worldY) => [width / 2 + (worldX - x) * unit, height / 2 - (worldY - y) * unit],
  visible: (left, top, right, bottom) => right >= 0 && left <= width && bottom >= 0 && top <= height,
});

// The tree again, square by square: `edge` is the lower edge of a square as a complex number,
// and the triangle on its top turns the left leg by the angle and shortens it by its cosine.
function allSquares({ options, project, unit }, least) {
  const theta = options.angle * Math.PI / 180, squares = [];
  const grow = (x, y, edgeX, edgeY) => {
    const size = Math.hypot(edgeX, edgeY) * unit;
    if (size < least) return;
    const [left, bottom] = project(x, y);
    squares.push({ x: left, y: bottom, size, angle: Math.atan2(edgeY, edgeX) });
    const topX = x - edgeY, topY = y + edgeX;
    const legX = Math.cos(theta) * (edgeX * Math.cos(theta) - edgeY * Math.sin(theta));
    const legY = Math.cos(theta) * (edgeX * Math.sin(theta) + edgeY * Math.cos(theta));
    grow(topX, topY, legX, legY);
    grow(topX + legX, topY + legY, edgeX - legX, edgeY - legY);
  };
  grow(-0.23, -1.05, 0.46, 0);
  return squares;
}
const listed = (frame, least) => pythagorasSquares(frame, least).flatMap(({ size, angle, corners }) =>
  Array.from({ length: corners.length / 2 }, (_, index) => ({ x: corners[2 * index], y: corners[2 * index + 1], size, angle })));
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.size - b.size, Math.sin((a.angle - b.angle) / 2)) < 1e-6;

test('the squares are those that grow from the trunk by right triangles', () => {
  for (const angle of [25, 36, 45, 61]) {
    const frame = frameAt(0, 0, 100, angle), expected = allSquares(frame, 1.5);
    const actual = listed(frame, 1.5);
    assert.equal(actual.length, expected.length);
    // Rounding must not separate the two versions of a square, so each is looked up around its place.
    const places = new Map();
    for (const square of expected) {
      const place = `${Math.round(square.x)}:${Math.round(square.y)}`;
      places.set(place, [...places.get(place) ?? [], square]);
    }
    const steps = [-1, 0, 1];
    for (const square of actual) {
      const around = steps.flatMap((dx) => steps.flatMap((dy) => places.get(`${Math.round(square.x) + dx}:${Math.round(square.y) + dy}`) ?? []));
      assert(around.some((other) => near(square, other)), `${angle}: ${JSON.stringify(square)}`);
    }
  }
});

test('all squares of a generation cover the area of the trunk together', () => {
  for (const angle of [30, 45]) {
    const kinds = pythagorasSquares(frameAt(0, 0, 100, angle), 0.4);
    const [cos, sin] = [Math.cos, Math.sin].map((value) => value(angle * Math.PI / 180));
    for (const generation of [1, 3, 6]) {
      let area = 0;
      const sizes = new Set(Array.from({ length: generation + 1 }, (_, lefts) => (46 * cos ** lefts * sin ** (generation - lefts)).toFixed(6)));
      for (const { size, corners } of kinds) if (sizes.has(size.toFixed(6))) area += size * size * corners.length / 2;
      assert(Math.abs(area - 46 * 46) < 1e-6 * 46 * 46, `${angle}, ${generation}: ${area}`);
    }
  }
});

test('a view into the tree keeps every square on screen', () => {
  const frame = frameAt(0.05, 0.4, 3000, 36), kept = listed(frame, 24);
  assert(kept.length < 2000);
  const seen = allSquares(frame, 24).filter(({ x, y, size, angle }) => {
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([along, up]) => [
      x + size * (along * Math.cos(angle) - up * Math.sin(angle)), y - size * (along * Math.sin(angle) + up * Math.cos(angle)),
    ]);
    return corners.some(([left, top]) => left > 0 && left < width && top > 0 && top < height);
  });
  assert(seen.length > 100);
  for (const square of seen) assert(kept.some((other) => near(square, other)));
});

test('the zoom target and the first highlights are points that branches wind around', () => {
  const windsAround = (angle, turns, place) => {
    const theta = angle * Math.PI / 180;
    let x = -0.23, y = -1.05, edgeX = 0.46, edgeY = 0;
    for (let step = 0; step < 400; step++) {
      const topX = x - edgeY, topY = y + edgeX;
      const legX = Math.cos(theta) * (edgeX * Math.cos(theta) - edgeY * Math.sin(theta));
      const legY = Math.cos(theta) * (edgeX * Math.sin(theta) + edgeY * Math.cos(theta));
      if ((turns[step] ?? turns.at(-1)) === 'left') [x, y, edgeX, edgeY] = [topX, topY, legX, legY];
      else [x, y, edgeX, edgeY] = [topX + legX, topY + legY, edgeX - legX, edgeY - legY];
    }
    assert(Math.hypot(x - place[0], y - place[1]) < 1e-9, `${angle}, ${turns}: ${x}, ${y} instead of ${place}`);
  };
  const { highlights: [longest, inner] } = diagrams.pythagoras;
  const at = ({ x, y }, angle) => [x({ angle }), y({ angle })];
  for (const angle of [25, 36, 45]) {
    windsAround(angle, ['left'], at(longest, angle));
    windsAround(angle, ['right', 'left'], at(inner, angle));
  }
  for (const angle of [50, 65]) {
    windsAround(angle, ['right'], at(longest, angle));
    windsAround(angle, ['left', 'right'], at(inner, angle));
  }
  for (const angle of [25, 36, 45, 50, 65]) assert.deepEqual(zoomTarget('pythagoras', { angle }), at(longest, angle).map(toViewFixed));
});
