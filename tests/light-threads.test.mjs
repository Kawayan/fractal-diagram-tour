import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addGlow, addPoint, addThread, blurLight, createLightField, developLight } from '../src/rendering/light-threads.js';
import { palettes } from '../src/rendering/palettes.js';

const thread = (points, { reach = 1.5, light = 1, tint = 0.5 } = {}) =>
  Float32Array.from(points.flatMap(([x, y]) => [x, y, reach, light, tint]));
function sums({ values }) {
  let light = 0, tinted = 0;
  for (let i = 0; i < values.length; i += 2) {
    light += values[i];
    tinted += values[i + 1];
  }
  return [light, tinted];
}
const drawn = (points, options, size = 80) => {
  const field = createLightField(size, size);
  addThread(field, thread(points, options), 0, points.length - 1);
  return field;
};

test('a thread gives the same light per length in every direction', () => {
  // Across the thread the light fades as (1 - d²)², whose integral is 16/15 of the reach.
  for (let step = 0; step < 24; step++) {
    const angle = step / 24 * 2 * Math.PI, length = 50;
    const ends = [-1, 1].map((side) => [40.3 + side * length / 2 * Math.cos(angle), 39.8 + side * length / 2 * Math.sin(angle)]);
    const [light, tinted] = sums(drawn(ends, { reach: 2.4, tint: 0.25 }));
    assert(Math.abs(light / (length * 2.4 * 16 / 15) - 1) < 0.02, `angle ${angle}: ${light}`);
    assert(Math.abs(tinted / light - 0.25) < 1e-5);
  }
});

test('cutting a thread into pieces does not change it', () => {
  const ends = [[10.2, 12.7], [68.9, 41.3]];
  const whole = drawn(ends), parts = 37;
  const cut = drawn(Array.from({ length: parts + 1 }, (_, i) => ends[0].map((value, axis) => value + (ends[1][axis] - value) * i / parts)));
  assert(Math.abs(sums(whole)[0] / sums(cut)[0] - 1) < 1e-3);
  whole.values.forEach((value, index) => assert(Math.abs(value - cut.values[index]) < 0.12, `pixel ${index >> 1}`));
});

test('a bent thread has no gaps at its joints', () => {
  const pieces = 200, radius = 80, reach = 2.5, [x0, y0] = [100.3, 99.8];
  const field = drawn(Array.from({ length: pieces + 1 }, (_, i) => {
    const angle = i / pieces * 2 * Math.PI;
    return [x0 + radius * Math.cos(angle), y0 + radius * Math.sin(angle)];
  }), { reach }, 200);
  for (let y = 0; y < 200; y++) {
    for (let x = 0; x < 200; x++) {
      const apart = Math.abs(Math.hypot(x + 0.5 - x0, y + 0.5 - y0) - radius) / reach, light = Math.max(0, 1 - apart ** 2) ** 2;
      assert(Math.abs(field.values[2 * (y * 200 + x)] - light) < 0.1, `pixel ${x}, ${y}`);
    }
  }
});

test('threads that cross add up, and those outside the picture leave no trace', () => {
  const field = drawn([[10, 40], [70, 40]]);
  const alone = field.values[2 * (40 * 80 + 40)];
  addThread(field, thread([[10, 40], [70, 40]]), 0, 1);
  assert(Math.abs(field.values[2 * (40 * 80 + 40)] - 2 * alone) < 1e-5);
  assert.deepEqual(sums(drawn([[-50, -20], [-3, 90]])), [0, 0]);
  assert(sums(drawn([[-500, 40], [500, 40.5]]))[0] > 0);
});

test('a point keeps its light, and blurring spreads it without loss', () => {
  const field = createLightField(41, 37);
  addPoint(field, 20.3, 18.6, 5, 0.4);
  blurLight(field, 2);
  const [light, tinted] = sums(field);
  assert(Math.abs(light - 5) < 1e-4 && Math.abs(tinted - 2) < 1e-4);
  const at = (x, y) => field.values[2 * (y * 41 + x)];
  assert(at(20, 18) > at(22, 18) && at(22, 18) > at(25, 18) && at(25, 18) > 0);
  assert.equal(at(35, 18), 0);
});

test('a glow is brightest in its middle and ends at its reach', () => {
  const field = createLightField(40, 40);
  addGlow(field, 20.5, 20.5, 8, 3, 1);
  assert(Math.abs(field.values[2 * (20 * 40 + 20)] - 3) < 1e-6);
  assert.equal(field.values[2 * (20 * 40 + 29)], 0);
});

test('more light is never darker, and no light is the background, in every palette', () => {
  const width = 256, field = createLightField(width, 8), halo = createLightField(35, 4);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < width; x++) {
      const light = x ? 0.01 * 1.04 ** x : 0;
      field.values.set([light, light * y / 7], 2 * (y * width + x));
    }
  }
  const image = { data: new Uint8ClampedArray(4 * width * 8) };
  for (const palette of palettes) {
    developLight(image, field, palette, { box: [0, 0, width, 8], halo, haloScale: 8 });
    for (let y = 0; y < 8; y++) {
      const at = (x) => [0, 1, 2].map((channel) => image.data[4 * (y * width + x) + channel]);
      assert.equal(`#${at(0).map((value) => value.toString(16).padStart(2, '0')).join('')}`, palette.geometry[0]);
      for (let x = 9; x < width; x++) at(x).forEach((value, channel) => assert(value >= at(x - 8)[channel] - 1, `${palette.label} ${x} ${y}`));
      assert(Math.min(...at(width - 1)) > 200, `${palette.label} should reach white`);
    }
    developLight(image, field, palette, { box: [0, 0, 100, 8], halo, haloScale: 8 });
    assert.deepEqual([...image.data.subarray(4 * 200, 4 * 200 + 3)], [...image.data.subarray(0, 3)]);
    const strips = { data: new Uint8ClampedArray(image.data.length) };
    for (const rows of [[0, 3], [3, 8]]) developLight(strips, field, palette, { box: [0, 0, 100, 8], rows, halo, haloScale: 8 });
    assert.deepEqual(strips.data, image.data, 'strips should add up to the same picture');
  }
});
