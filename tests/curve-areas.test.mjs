import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getExhibitPath } from '../src/diagrams/curve-rules.js';
import { visitKochTriangles } from '../src/diagrams/koch-curve.js';
import { createRounder } from '../src/rendering/strands.js';

// The area between a line and the straight way back to its start, positive on the left of the line.
const areaOf = (points) => points.reduce((sum, [x, y], index) => {
  const [endX, endY] = points[(index + 1) % points.length];
  return sum + (x * endY - endX * y) / 2;
}, 0);
const everywhere = [-Infinity, -Infinity, Infinity, Infinity];

test('the triangles of the Koch curve fill the area under it, four times as many in every generation', () => {
  const generation = 5, counts = [];
  let area = 0;
  visitKochTriangles((level, corners) => {
    counts[level] = (counts[level] ?? 0) + 1;
    area += Math.abs(areaOf(corners));
  }, -1, 0, 2, 0, generation, everywhere);
  assert.deepEqual(counts.slice(1), [1, 4, 16, 64, 256]);
  const path = getExhibitPath('kochline', generation), width = path.at(-1)[0] - path[0][0];
  assert(Math.abs(area / 4 - Math.abs(areaOf(path)) / width ** 2) < 1e-12);
});

test('only triangles near the picture are visited', () => {
  const found = [];
  visitKochTriangles((level) => found.push(level), -1, 0, 2, 0, 12, [-1e-3, 0.576, 1e-3, 0.578]);
  assert(found.length > 100 && found.length < 1e4 && found.includes(12), `${found.length}`);
});

test('the Minkowski curve takes as much area above its first line as below', () => {
  for (const generation of [1, 2, 3, 4]) assert(Math.abs(areaOf(getExhibitPath('minkowski', generation))) < 1e-12);
});

test('round corners stay inside of the corners and meet the middle of every segment', () => {
  const corners = [[0, 0], [100, 0], [100, 100], [200, 100], [203, 100], [203, 103]];
  const passed = [];
  const rounder = createRounder((x, y) => passed.push([x, y]), 1);
  for (const [x, y] of corners) rounder.vertex(x, y);
  rounder.end();
  const has = (x, y) => passed.some(([px, py]) => Math.hypot(px - x, py - y) < 1e-9);
  assert(has(0, 0) && has(203, 103));
  for (const [x, y] of [[50, 0], [100, 50], [150, 100], [201.5, 100], [203, 101.5]]) assert(has(x, y), `${x} ${y}`);
  assert(!has(100, 0) && !has(100, 100));
  // A quarter of a circle between two middles.
  for (const [x, y] of passed) if (x > 50 && y < 50) assert(Math.abs(Math.hypot(x - 50, y - 50) - 50) < 0.1);
});
