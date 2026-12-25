import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { cantorSteps, findCells } from '../src/diagrams/self-similar.js';
import { fromViewFixed, toViewFixed, viewUnit } from '../src/view/classic-view.js';

// Keeps the outlines it is given, each as a list of points.
class RecordingPath {
  outlines = [];
  moveTo(x, y) { this.outlines.push([[x, y]]); }
  lineTo(x, y) { this.outlines.at(-1).push([x, y]); }
  closePath() {}
  rect(x, y, width, height) {
    this.outlines.push([[x, y], [x + width, y], [x + width, y + height], [x, y + height]]);
  }
  addPath({ outlines }, { e = 0, f = 0 } = {}) {
    for (const outline of outlines) this.outlines.push(outline.map(([x, y]) => [x + e, y + f]));
  }
}
globalThis.Path2D = RecordingPath;

const factors = { koch: 3, triangle: 2, carpet: 3, cantor: 3 };

function frameAt(name, x, y, zoom, width = 600, height = 500) {
  const { yScale } = diagrams[name], level = BigInt(Math.floor(zoom)), phase = zoom % 1;
  const factor = 400 * 2 ** phase;
  const view = { level, phase, x: x << level, y: y << level };
  return {
    name, view, width, height, dot: 1, factor, yScale,
    projectFixed: (x, y) => [width / 2 + fromViewFixed(x) * factor, height / 2 - fromViewFixed(y) * factor * yScale],
    visible: (left, top, right, bottom) => right >= 0 && left <= width && bottom >= 0 && top <= height,
  };
}
const area = (points) => Math.abs(points.reduce((sum, [x, y], index) => {
  const [nextX, nextY] = points[(index + 1) % points.length];
  return sum + x * nextY - y * nextX;
}, 0)) / 2;
const contains = (points, x, y) => points.reduce((inside, [x1, y1], index) => {
  const [x2, y2] = points[(index + 1) % points.length];
  return y1 > y !== y2 > y && x < x1 + (y - y1) / (y2 - y1) * (x2 - x1) ? !inside : inside;
}, false);

test('the cells of a figure lie side by side and leave the share that the mathematics asks for', () => {
  // Without the cells of the first n sizes, this share of the area remains.
  const kept = { koch: (n) => (2 / 3) ** n, triangle: (n) => (3 / 4) ** n, carpet: (n) => (8 / 9) ** n };
  for (const name of Object.keys(kept)) {
    const frame = { ...frameAt(name, 0n, 0n, 0), dot: 0.1 };
    const { coast, levels, gapOf } = findCells(frame);
    const [outline] = coast(0.1, 40).outlines, whole = area(outline);
    for (const [index, { reach, cells }] of levels.slice(0, 3).entries()) {
      const covered = cells.outlines.reduce((sum, cell) => sum + area(cell), 0) / whole / (1 - gapOf(reach) / reach) ** 2;
      const expected = kept[name](index) - kept[name](index + 1);
      // Small Koch curves end after three generations, which leaves up to 2 % of their area out.
      assert(Math.abs(covered / expected - 1) < (name === 'koch' ? 0.02 : 1e-9), `${name} level ${index}: ${covered} instead of ${expected}`);
    }
    const cells = levels.slice(0, 3).flatMap(({ cells }) => cells.outlines);
    let seed = 5, inside = 0;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let count = 0; count < 150; count++) {
      const x = 600 * random(), y = 500 * random();
      const covering = cells.filter((cell) => contains(cell, x, y)).length;
      inside += covering;
      assert(covering <= 1, `${name}: ${covering} cells at ${x}, ${y}`);
      if (covering) assert(contains(outline, x, y), `${name}: a cell outside at ${x}, ${y}`);
    }
    assert(inside > 10, `${name}: only ${inside} points in cells`);
  }
});

test('the steps around the Cantor dust hold exactly the points that are nearer than their reach', () => {
  const distanceToSet = (value, left = -1, size = 2) => {
    if (value < left || size < 1e-6) return Math.abs(left - value);
    if (value > left + size) return value - left - size;
    const third = size / 3;
    return Math.min(distanceToSet(value, left, third), distanceToSet(value, left + 2 * third, third));
  };
  const frame = frameAt('cantor', 0n, 0n, 0, 900, 900);
  const { levels } = findCells(frame);
  let seed = 11;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const points = Array.from({ length: 60 }, () => [900 * random(), 900 * random()]);
  const seen = [0, 0];
  for (const { side, steps } of levels.slice(0, 4)) steps.forEach((step, index) => {
    for (const [x, y] of points) {
      const distance = Math.max(distanceToSet((x - 450) / frame.factor), distanceToSet((450 - y) / frame.factor)) * frame.factor;
      const near = distance < cantorSteps[index] * side;
      assert.equal(step.outlines.some((outline) => contains(outline, x, y)), near, `${x}, ${y}: ${distance} px from the dust`);
      seen[Number(near)]++;
    }
  });
  assert(Math.min(...seen) > 100, `${seen}`);
  // Four times as many squares in every level, and none of them in a middle third.
  levels.slice(0, 5).forEach(({ cells }, level) => assert.equal(cells.outlines.length, 4 ** level));
});

test('figures look the same at 2^12 and at 2^3000', () => {
  for (const [name, factor] of Object.entries(factors)) {
    // After two divisions by the same factor, every figure shows the same picture again.
    const period = 2 * Math.log2(factor), near = 12.3, place = name === 'triangle' ? [-viewUnit / 6n, -viewUnit / 6n] : diagrams[name].focus;
    const [first, second] = [near, near + Math.floor((3000 - near) / period) * period].map((zoom) => {
      const { coast, pieces, levels } = findCells(frameAt(name, ...place, zoom));
      return [coast(4, 40), pieces(4, 40), ...levels.slice(0, 6).map(({ cells }) => cells)]
        .map(({ outlines }) => outlines.flat().toSorted((a, b) => a[0] - b[0] || a[1] - b[1]));
    });
    assert(first.flat().length > 200, name);
    first.forEach((points, index) => {
      assert.equal(points.length, second[index].length, `${name} ${index}`);
      for (const [x, y] of points.slice(0, 60)) {
        const distance = Math.min(...second[index].map(([a, b]) => Math.hypot(a - x, b - y)));
        assert(distance < 1e-3, `${name} ${index}: ${distance}`);
      }
    });
  }
});

test('zoom targets and highlights lie on the edge of a cell', () => {
  for (const name of Object.keys(factors)) {
    const { focus, highlights } = diagrams[name];
    const places = [20, 21, 22, 23, 47, 60, 3000].map((zoom) => [...focus, zoom]);
    for (const { x, y, zoom } of highlights) if (zoom > 20) places.push([toViewFixed(x), toViewFixed(y), zoom]);
    for (const [x, y, zoom] of places) {
      const seen = findCells(frameAt(name, x, y, zoom)).levels.filter(({ cells, reach }) => reach > 4 && cells.outlines.length);
      assert(seen.length > 3, `${name} shows cells of ${seen.length} sizes at 2^${zoom}`);
    }
  }
});
