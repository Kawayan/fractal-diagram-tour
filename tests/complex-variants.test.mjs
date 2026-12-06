import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { makeColorRamp } from '../src/rendering/raster/mandelbrot.js';
import { toViewFixed } from '../src/view/classic-view.js';

const palette = palettes[0].escape;
const insideColor = makeColorRamp(palette).at(-1);

// Which pixels of a grid centered on (x, y), with the given pixel step, never escape.
async function insideMask(name, x, y, width, height, step) {
  const view = { x: toViewFixed(x), y: toViewFixed(y), level: 0n, phase: 0 };
  const pixels = new Uint32Array(await renderRaster({
    name, view, scale: step * height, palette, width, height, preview: true,
  }, () => true));
  return Array.from(pixels, (color) => color === insideColor);
}

const inside = async (name, x, y) => (await insideMask(name, x, y, 1, 1, 1e-3))[0];

test('the three new variants are complex-plane raster exhibits with two highlights inside the view', () => {
  for (const name of ['celtic', 'buffalo', 'lambda']) {
    const { group, raster, highlights, maxLevel } = diagrams[name];
    assert.equal(group, 'complex');
    assert(raster && maxLevel > 30n);
    assert(highlights.length >= 2);
  }
});

test('every highlight of the new variants lands on or next to the set', async () => {
  for (const name of ['celtic', 'buffalo', 'lambda']) {
    for (const { x, y, zoom } of diagrams[name].highlights) {
      // Some pixel of a small grid around the highlight belongs to the set, and some does not.
      const step = diagrams[name].span / 2 ** zoom / 40;
      const mask = await insideMask(name, x, y, 21, 21, step);
      assert(mask.some(Boolean) && !mask.every(Boolean), `${name} at (${x}, ${y})`);
    }
  }
  // The second highlights of Celtic and Buffalo sit on islands detached from the main body.
  assert(await inside('celtic', -1.4706, 0.6403));
  assert(await inside('buffalo', -0.8871, 1.5307));
  assert(await inside('lambda', 3.8319, 0));
});

test('the Celtic set is mirror symmetric and agrees with the Mandelbrot set on the real axis', async () => {
  const width = 41, height = 31;
  const mask = await insideMask('celtic', -0.8, 0, width, height, 3.4 / height);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      assert.equal(mask[row * width + column], mask[(height - 1 - row) * width + column]);
    }
  }
  for (const x of [-1.9, -1.7549, -1, -0.5, 0, 0.25, 0.3, 0.5]) {
    assert.equal(await inside('celtic', x, 0), await inside('mandelbrot', x, 0), `c = ${x}`);
  }
});

test('the Buffalo fractal fills the upper half plane more than the lower, like the Burning Ship', async () => {
  const width = 41, height = 41;
  const mask = await insideMask('buffalo', -0.8, 0, width, height, 4 / height);
  const upper = mask.slice(0, width * 20).filter(Boolean).length;
  const lower = mask.slice(width * 21).filter(Boolean).length;
  assert(upper > lower * 2, `${upper} above, ${lower} below`);
  // On the real axis the absolute values change nothing, so it matches the Mandelbrot set there.
  for (const x of [-1.9, -1, 0.25, 0.3]) {
    assert.equal(await inside('buffalo', x, 0), await inside('mandelbrot', x, 0), `c = ${x}`);
  }
});

test('the Lambda set is the Mandelbrot set seen through c = λ/2 − λ²/4', async () => {
  // λ and 2 − λ give the same c, so the set is symmetric about λ = 1, and about the real axis.
  const width = 61, height = 25;
  const mask = await insideMask('lambda', 1, 0, width, height, 6 / width);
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
    assert.equal(await inside('lambda', x, y), await inside('mandelbrot', ...c), `λ = ${x} + ${y}i`);
  }
});
