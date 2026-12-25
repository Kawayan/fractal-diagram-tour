import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { takagiSums } from '../src/diagrams/takagi.js';
import { fromViewFixed, viewUnit } from '../src/view/classic-view.js';

globalThis.Path2D = class {
  points = [];
  moveTo(x, y) { this.points.push([x, y]); }
  lineTo(x, y) { this.points.push([x, y]); }
};

function frameAt(x, y, zoom, width = 800, height = 600) {
  const level = BigInt(Math.floor(zoom)), phase = zoom % 1, factor = 700 * 2 ** phase;
  const view = { level, phase, x: x << level, y: y << level };
  return {
    view, width, height, factor, yScale: 1,
    projectFixed: (x, y) => [width / 2 + fromViewFixed(x) * factor, height / 2 - fromViewFixed(y) * factor],
  };
}
const wave = (x) => Math.abs(x - Math.round(x));
const sumOf = (x, terms) => Array.from({ length: terms }, (_, n) => wave(2 ** n * x) / 2 ** n).reduce((sum, value) => sum + value, 0);

test('the layers of the Takagi curve are the sums of triangular waves', () => {
  const terms = 7;
  const { first, sums, faces } = takagiSums(frameAt(0n, 0n, 0), { terms, margin: 100, finest: 1 });
  assert.equal(first, 0);
  assert.equal(sums.length, terms + 1);
  sums.forEach((points, count) => {
    assert.equal(points.length, 2 * (2 ** count + 1));
    for (let index = 0; index < points.length; index += 2) {
      const x = index / 2 / 2 ** count;
      assert(Math.abs(points[index] - (400 + (x - 1 / 2) * 700)) < 1e-9);
      assert(Math.abs(points[index + 1] - (300 - (sumOf(x, count) - 1 / 3) * 700)) < 1e-9, `${count} terms at ${x}`);
    }
    // Slopes are whole numbers: the zeros in the binary address of a piece less the ones.
    for (const [slope, { points: corners }] of faces[count]) for (let index = 0; index < corners.length; index += 4) {
      const [[x1, y1], [x2, y2]] = corners.slice(index, index + 2);
      assert(Math.abs((y1 - y2) / (x2 - x1) - slope) < 1e-9);
      const address = Math.round((x1 - 50) / 700 * 2 ** count).toString(2).padStart(count, '0');
      assert.equal(slope, [...address].reduce((sum, digit) => sum + (digit === '0' ? 1 : -1), 0));
    }
  });
});

test('a further term grows out of the last sum', () => {
  const heights = [0.001, 0.5, 1].map((growth) => takagiSums(frameAt(0n, 0n, 0), { terms: 3, growth, margin: 100, finest: 1 }).sums.at(-1)[3]);
  const [before] = [takagiSums(frameAt(0n, 0n, 0), { terms: 3, margin: 100, finest: 1 }).sums.at(-1)];
  const middle = (before[1] + before[3]) / 2;
  heights.forEach((y, index) => assert(Math.abs(y - (middle - [0.001, 0.5, 1][index] * 700 / 16)) < 1e-9));
});

test('the summit looks the same at 2^12 and at 2^3000 and never passes 2/3', () => {
  const [first, second] = [12.1, 3000.1].map((zoom) =>
    takagiSums(frameAt(-viewUnit / 6n, viewUnit / 3n, zoom), { terms: Math.floor(zoom) + 9, margin: 100, finest: 2 }).sums.at(-1));
  assert(first.length > 200);
  assert.equal(first.length, second.length);
  first.forEach((value, index) => assert(Math.abs(value - second[index]) < 1e-3));
  const highest = Math.min(...first.filter((_, index) => index % 2));
  // The summit is in the middle of the picture. The terms that are left out would add less than a pixel.
  assert(highest > 300 - 1e-3 && highest < 302, `${highest}`);
});

test('the automatic zoom stays on the curve at any depth', () => {
  const { focus } = diagrams.takagi;
  assert(Math.abs(fromViewFixed(focus[0]) + 0.3) < 1e-14 && Math.abs(fromViewFixed(focus[1]) - 0.2) < 1e-14);
  for (const zoom of [5, 30, 47.5, 60, 3000]) {
    const curve = takagiSums(frameAt(...focus, zoom), { terms: Math.floor(zoom) + 12, margin: 100, finest: 0.5 }).sums.at(-1);
    let nearest = Infinity;
    for (let index = 0; index < curve.length; index += 2) nearest = Math.min(nearest, Math.hypot(curve[index] - 400, curve[index + 1] - 300));
    assert(nearest < 3, `${zoom}: ${nearest}`);
  }
});
