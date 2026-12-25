import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDomeFollower, createDomes } from '../src/rendering/raster/julia-domes.js';
import { findTrap } from '../src/rendering/raster/point-orbits.js';

const out = new Float64Array(4);
const size = () => Math.hypot(out[0], out[1]);
// Sets with cycles of the periods 1 to 5, next to 0 and away from it.
const sets = [[-1, 0], [-0.12256117, 0.74486177], [-1.75487767, 0], [0.1, 0.1], [0.2, 0.3], [-0.9, 0.1], [0.27, 0.52], [-0.5, 0.55], [-0.5, 0.4]];

test('the inside of the unit circle maps to itself', () => {
  const describe = createDomes(0, 0, findTrap(0, 0));
  for (const [x, y] of [[0.3, 0.1], [-0.5, 0.7], [0.02, -0.9], [0, 0]]) {
    assert(describe(out, 0, x, y, 1e-3, 0));
    assert(Math.abs(size() - Math.hypot(x, y)) < 1e-6);
    assert(x === 0 || Math.abs(Math.hypot(out[2], out[3]) - 1e-3) < 1e-6);
  }
  assert(!describe(out, 0, 1.1, 0.2, 1e-3, 0));
});

// The function to the disk is the only one without distortion that is 0 at the center and has
// the size 1 all along the boundary. That it is one follows from its derivative.
test('components of Julia sets map to the unit disk without distortion', () => {
  for (const [cx, cy] of sets) {
    const describe = createDomes(cx, cy, findTrap(cx, cy)), name = `${cx} + ${cy}i`;
    assert(describe(out, 0, 0, 0, 1e-3, 0) && size() < 0.005, `${name}: ${size()} at 0`);
    for (let ray = 0; ray < 24; ray++) {
      const x = Math.cos(ray * Math.PI / 12), y = Math.sin(ray * Math.PI / 12);
      // The size grows along the ray without a leap until next to the boundary.
      let end = 0;
      for (let last = 0; last < 0.97; last = size(), end += 1e-4) {
        assert(describe(out, 0, end * x, end * y, 1, 0) && Math.abs(size() - last) < 0.03, `${name}: a leap from ${last}`);
      }
      for (const part of [0.2, 0.5, 0.8]) {
        const h = 1e-3 * end, [px, py] = [part * end * x, part * end * y];
        for (const [right, up] of [[h, 0], [0, h]]) {
          describe(out, 0, px, py, right, up);
          const [a, b, dx, dy] = out;
          describe(out, 0, px + right, py + up, right, up);
          assert(Math.abs(size() - Math.hypot(a, b) - (a * dx + b * dy) / Math.hypot(a, b)) < 0.02 * Math.hypot(dx, dy), `${name}: another slope`);
          assert(out[0] * a + out[1] * b > 0, `${name}: a leap`);
        }
      }
    }
  }
});

test('deep pictures of a Julia set find the same places as shallow ones', () => {
  // A picture of 200 by 200 pixels at 2^20, by its own coordinates and by the orbit of a
  // point beside it.
  const [cx, cy] = sets[1], level = 20, step = 1 / 200, center = [-0.2763932, 0.4797], beside = [3, -2];
  const re = [center[0] - beside[0] * 2 ** -level], im = [center[1] - beside[1] * 2 ** -level];
  while (re.length < 200) {
    const [x, y] = [re.at(-1), im.at(-1)];
    re.push(x * x - y * y + cx);
    im.push(2 * x * y + cy);
  }
  const plane = { cx, cy, level, step, left: beside[0] - 0.5, top: beside[1] + 0.5 }, unit = 2 ** -level;
  const shallow = { cx, cy, step: step * unit, left: center[0] - 0.5 * unit, top: center[1] + 0.5 * unit };
  const trap = findTrap(cx, cy), describe = createDomeFollower(shallow, trap);
  const describeDeep = createDomeFollower(plane, trap, { re, im, length: re.length }, 5);
  for (const [column, row] of [[0, 0], [120, 30], [199, 199]]) {
    const other = new Float64Array(4);
    assert(describe(out, 0, column, row) && describeDeep(other, 0, column, row));
    assert(Math.abs(size() - Math.hypot(other[0], other[1])) < 1e-6);
    assert(Math.abs(Math.hypot(out[2], out[3]) / Math.hypot(other[2], other[3]) - 1) < 1e-4);
  }
});
