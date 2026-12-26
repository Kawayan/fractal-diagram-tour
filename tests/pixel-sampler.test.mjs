import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderPixels } from '../src/rendering/raster/pixel-sampler.js';

const width = 120, height = 90;
// Light lines on a dark ground, much thinner than a pixel, at all kinds of angles.
const lines = Array.from({ length: 9 }, (_, index) => {
  const angle = 0.07 + 0.35 * index;
  return [Math.cos(angle), Math.sin(angle), 8 * (index - 4)];
});
const halfWidth = 0.15, ground = 0.02, drawn = 0.8;
function lightAt(column, row) {
  const x = column - width / 2, y = row - height / 2;
  return lines.some(([nx, ny, offset]) => Math.abs(nx * x + ny * y - offset) < halfWidth) ? drawn : ground;
}
let largest = 0, points = 0;
function evaluate(columns, rows, start, end, light) {
  largest = Math.max(largest, end - start);
  points += end - start;
  for (let index = start; index < end; index++) light.fill(lightAt(columns[index], rows[index]), 3 * index, 3 * index + 3);
}
const always = () => true;
const toLevel = (light) => 255 * (1.055 * light ** (1 / 2.4) - 0.055);

test('refining finds lines that slip through between the pixel centers', async () => {
  const picture = new Uint8Array(await renderPixels({ width, height, pass: 2 }, evaluate, always));
  assert(points < 6 * width * height, `${points / width / height} samples per pixel`);
  const side = 24;
  let square = 0, missed = 0, onLine = 0;
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      let sum = 0;
      for (let sample = 0; sample < side * side; sample++) {
        sum += lightAt(column + (sample % side + 0.5) / side - 0.5, row + (Math.floor(sample / side) + 0.5) / side - 0.5);
      }
      const expected = toLevel(sum / side ** 2), level = picture[4 * (row * width + column)];
      square += (level - expected) ** 2;
      if (expected > 80) {
        onLine++;
        if (level < 45) missed++;
      }
    }
  }
  assert(onLine > 500);
  assert(missed < 0.05 * onLine, `${missed} of ${onLine} pixels on lines are dark`);
  assert(Math.sqrt(square / width / height) < 8, `error of ${Math.sqrt(square / width / height)} levels`);
});

test('bands, batches and kept rows do not change a picture', async () => {
  const whole = new Uint8Array(await renderPixels({ width, height, pass: 1, picture: 1 }, evaluate, always));
  assert(largest <= 128, 'more points at once than a renderer is ready for');
  const big = new Uint8Array(await renderPixels({ width, height, pass: 1, picture: 2 }, evaluate, always, { batchSize: 5000 }));
  assert.deepEqual(big, whole);
  const rows = [30, 61], cut = (bytes) => bytes.slice(4 * width * rows[0], 4 * width * rows[1]);
  const band = new Uint8Array(await renderPixels({ width, height, rows, pass: 1, picture: 3 }, evaluate, always));
  assert.deepEqual(band, cut(whole));
  // Refined with the rows kept from pass 1, and without them.
  const kept = new Uint8Array(await renderPixels({ width, height, rows, pass: 2, picture: 3 }, evaluate, always));
  const fresh = new Uint8Array(await renderPixels({ width, height, rows, pass: 2, picture: 4 }, evaluate, always));
  assert.deepEqual(kept, fresh);
  assert.equal(await renderPixels({ width, height, pass: 2 }, evaluate, () => false), undefined);
});
