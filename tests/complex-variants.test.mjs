import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { samplerOf } from '../src/rendering/raster/complex-maps.js';
import { inside as captured, outside } from '../src/rendering/raster/orbit-point.js';

const point = new Float64Array(8);
const fateOf = (name, x, y) => samplerOf(name, {}, { step: 1e-4 })(x, y, point);
const inside = (name, x, y) => fateOf(name, x, y) !== outside;

// Which points of a grid centered on (x, y), with the given step, never escape.
const insideMask = (name, x, y, width, height, step) => Array.from({ length: width * height }, (_, index) =>
  inside(name, x + (index % width - (width - 1) / 2) * step, y - (Math.floor(index / width) - (height - 1) / 2) * step));

// Whether c = a + ib is in the Mandelbrot set.
function insideMandelbrot(a, b) {
  let x = 0, y = 0;
  for (let i = 0; i < 5000; i++) [x, y] = [x * x - y * y + a, 2 * x * y + b];
  return Math.hypot(x, y) < 3;
}

test('the three new variants are complex-plane raster exhibits with two highlights inside the view', () => {
  for (const name of ['celtic', 'buffalo', 'lambda']) {
    const { group, raster, highlights, maxLevel } = diagrams[name];
    assert.equal(group, 'complex');
    assert(raster && maxLevel > 30n);
    assert(highlights.length >= 2);
  }
});

test('the small sets in the highlights are where they should be', () => {
  // Celtic and Buffalo have islands detached from the main body.
  assert(inside('celtic', -1.4706, 0.6403));
  assert(inside('buffalo', -0.8871, 1.5307));
  assert.equal(fateOf('lambda', 3.8319, 0), captured);
});

test('the Celtic set is mirror symmetric and agrees with the Mandelbrot set on the real axis', () => {
  const width = 41, height = 31;
  const mask = insideMask('celtic', -0.8, 0, width, height, 3.4 / height);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      assert.equal(mask[row * width + column], mask[(height - 1 - row) * width + column]);
    }
  }
  for (const x of [-1.9, -1.7549, -1, -0.5, 0, 0.25, 0.3, 0.5]) {
    assert.equal(inside('celtic', x, 0), insideMandelbrot(x, 0), `c = ${x}`);
  }
});

test('the Buffalo fractal fills the upper half plane more than the lower, like the Burning Ship', () => {
  const width = 41, height = 41;
  const mask = insideMask('buffalo', -0.8, 0, width, height, 4 / height);
  const upper = mask.slice(0, width * 20).filter(Boolean).length;
  const lower = mask.slice(width * 21).filter(Boolean).length;
  assert(upper > lower * 2, `${upper} above, ${lower} below`);
  // On the real axis the absolute values change nothing, so it matches the Mandelbrot set there.
  for (const x of [-1.9, -1, 0.25, 0.3]) {
    assert.equal(inside('buffalo', x, 0), insideMandelbrot(x, 0), `c = ${x}`);
  }
});

test('the Lambda set is the Mandelbrot set seen through c = λ/2 − λ²/4', () => {
  // λ and 2 − λ give the same c, so the set is symmetric about λ = 1, and about the real axis.
  const width = 61, height = 25;
  const mask = insideMask('lambda', 1, 0, width, height, 6 / width);
  let agree = 0;
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const value = mask[row * width + column];
      if (value === mask[row * width + width - 1 - column] && value === mask[(height - 1 - row) * width + column]) agree++;
    }
  }
  assert(agree > width * height * 0.98, `${agree} of ${width * height}`);
  for (const [x, y] of [[1, 0], [3.2, 0], [-1.2, 0], [0.9, 0.9], [4.1, 0], [-2.1, 0], [1, 1.3]]) {
    const c = [x / 2 - (x * x - y * y) / 4, y / 2 - x * y / 2];
    assert.equal(inside('lambda', x, y), insideMandelbrot(...c), `λ = ${x} + ${y}i`);
  }
});
