import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { escaped, inside, undecided } from '../src/rendering/raster/point-orbits.js';
import { preparePicture } from '../src/rendering/raster/quadratic-picture.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { shallowViewport } from '../src/rendering/raster/viewport.js';
import { toViewFixed, toViewFixedText } from '../src/view/classic-view.js';
import { followExactly } from './exact-orbit.mjs';

const { instance } = await WebAssembly.instantiate(await readFile(new URL('../native/mandelbrot.wasm', import.meta.url)));
const paths = { 'the Rust kernel': instance.exports, JavaScript: undefined };
const always = async () => true;

function pictureAt(name, x, y, zoom, options, width = 320, height = 200) {
  const level = BigInt(Math.floor(zoom)), phase = zoom - Math.floor(zoom);
  const view = { x: toViewFixedText(x, level), y: toViewFixedText(y, level), level, phase };
  return { name, options, view, scale: diagrams[name].span * 2 ** -phase, width, height, palette: palettes[7] };
}
const parameter = (x, y) => ({ x: toViewFixed(x), y: toViewFixed(y), level: 0n });
const spiral = ['-0.743643887037158704752191506114774', '0.131825904205311970493132056385139'];
const pictures = [
  pictureAt('mandelbrot', '-0.765', '0', 0.4),
  pictureAt('mandelbrot', '-0.7468', '0.1102', 8.3),
  ...[16, 18, 30, 45, 60].map((zoom) => pictureAt('mandelbrot', ...spiral, zoom)),
  ...[17, 40, 300, 1100].map((zoom) => pictureAt('mandelbrot', '0', '1', zoom)),
  // Small copies, whose points take long ways around, and cycles whose periods double without end.
  pictureAt('mandelbrot', ...spiral, 24),
  pictureAt('mandelbrot', '-1.4011552', '0.00001', 11),
  pictureAt('julia', '0', '0', 0.6, initialExhibitOptions('julia')),
  pictureAt('julia', '0', '0', 0.6, parameter(-1, 0)),
  pictureAt('julia', '0.65', '0.35', 20, parameter(-0.8, 0.156)),
  pictureAt('julia', '1', '0', 300, parameter(0, 1)),
];

// Points spread evenly over a picture, between its pixels too.
const count = 24;
const spread = (size, ratio) => Float64Array.from({ length: count }, (_, index) => (0.5 + (index + 1) * ratio) % 1 * size - 0.5);

for (const [path, kernel] of Object.entries(paths)) {
  test(`${path} counts the steps of points like exact arithmetic, down to 2^1100`, async () => {
    for (const job of pictures) {
      const { follow, limit } = await preparePicture(job, always, kernel);
      const columns = spread(job.width, 0.7548776662466927), rows = spread(job.height, 0.5698402909980532);
      const fates = new Uint8Array(count), values = new Float64Array(4 * count);
      follow(columns, rows, 0, count, fates, values);
      const most = Math.min(limit, 12000);
      let checked = 0;
      for (let index = 0; index < count; index++) {
        if (fates[index] !== escaped && fates[index] !== inside) continue;
        const place = `${job.name} at 2^${job.view.level}, (${columns[index]}, ${rows[index]})`;
        const exact = followExactly(job, columns[index], rows[index], most);
        if (fates[index] === inside) {
          assert(!exact, `${place} escapes`);
          continue;
        }
        const [number, right, up] = values.subarray(4 * index);
        if (!exact) {
          assert(number > most, `${place} does not escape after ${number} steps`);
          continue;
        }
        checked++;
        const steepness = Math.hypot(exact.right, exact.up), error = Math.abs(number - exact.count);
        // As if the point lay less than a hundredth of a pixel beside its place.
        assert(error < 0.002 + 0.01 * steepness, `${place}: ${number} instead of ${exact.count}`);
        if (steepness < 3) assert(Math.hypot(right - exact.right, up - exact.up) < 0.002 + 0.02 * steepness, `${place}: another gradient`);
      }
      assert(checked > 3, `${job.name} at 2^${job.view.level}: only ${checked} points escape`);
    }
  });

  test(`${path} finds cycles of long periods`, async () => {
    // The components shrink towards the limit of the periods 1, 2, 4, 8 and so on. A leaf of
    // the kernel that stays undecided there shows as a square of the wrong color.
    for (const zoom of [11, 16]) {
      const job = pictureAt('mandelbrot', '-1.4011552', '0', zoom, undefined, 91, 87), total = job.width * job.height;
      const { follow } = await preparePicture(job, always, kernel);
      const columns = Float64Array.from({ length: total }, (_, index) => index % job.width);
      const rows = Float64Array.from({ length: total }, (_, index) => Math.floor(index / job.width));
      const fates = new Uint8Array(total), values = new Float64Array(4 * total);
      for (let from = 0; from < total; from += 4096) {
        follow(columns, rows, from, Math.min(total, from + 4096), fates.subarray(from), values.subarray(4 * from));
      }
      const left = fates.filter((fate) => fate === undecided).length;
      assert(left < 0.003 * total, `${left} points of ${total} stay undecided at 2^${zoom}`);
    }
  });

  test(`${path} finds the multipliers of the cardioid and the disc beside it`, async () => {
    const views = [['-0.765', 0.4, 480, 300], ['-0.765', 0.4, 390, 600], ['0.2501', 7, 480, 300], ['0.25001', 12, 480, 300]];
    for (const [x, zoom, width, height] of views) {
      const job = pictureAt('mandelbrot', x, '0', zoom, undefined, width, height);
      const { follow } = await preparePicture(job, always, kernel);
      const { left, top, step } = shallowViewport(job.view, job.scale, width, height);
      const total = Math.floor(width * height / 7), fates = new Uint8Array(total), values = new Float64Array(4 * total);
      const columns = Float64Array.from({ length: total }, (_, index) => 7 * index % width);
      const rows = Float64Array.from({ length: total }, (_, index) => Math.floor(7 * index / width));
      follow(columns, rows, 0, total, fates, values);
      let checked = 0;
      for (let index = 0; index < total; index++) {
        const cx = left + columns[index] * step, cy = top - rows[index] * step;
        // λ = 1 - √(1 - 4c) in the cardioid, and 4 (c + 1) in the disc.
        const [a, b] = [1 - 4 * cx, -4 * cy], size = Math.hypot(a, b);
        const cardioid = [1 - Math.sqrt((size + a) / 2), -Math.sign(b) * Math.sqrt((size - a) / 2)], disc = [4 * (cx + 1), 4 * cy];
        const expected = [cardioid, disc].find((value) => Math.hypot(...value) < 0.99);
        if (!expected) continue;
        checked++;
        assert.equal(fates[index], inside);
        const error = Math.hypot(values[4 * index] - expected[0], values[4 * index + 1] - expected[1]);
        assert(error < 0.02, `λ is off by ${error} at ${cx}, ${cy}`);
        // Its change by one pixel shades the domes. Next to the cusp it changes too fast itself.
        if (expected === disc || size < 40 * step) continue;
        const [right, up] = values.subarray(4 * index + 2), [p, q] = [1 - cardioid[0], -cardioid[1]];
        const slope = Math.hypot(right - 2 * step * p / size, up + 2 * step * q / size) * Math.sqrt(size) / (2 * step);
        assert(slope < 0.1, `the slope of λ is off by ${slope} at ${cx}, ${cy}`);
      }
      assert(checked > 500);
    }
  });
}

test('the Rust kernel and JavaScript find the same cycles', async () => {
  // A disc beside the cardioid, of period 27. An orbit also comes back after 54 steps.
  const job = pictureAt('mandelbrot', '-0.7424', '0.1151', 11.4, undefined, 200, 200), total = 40000;
  const columns = Float64Array.from({ length: total }, (_, index) => index % 200);
  const rows = Float64Array.from({ length: total }, (_, index) => Math.floor(index / 200));
  const [native, plain] = await Promise.all(Object.values(paths).map(async (kernel) => {
    const { follow } = await preparePicture(job, always, kernel);
    const fates = new Uint8Array(total), values = new Float64Array(4 * total);
    follow(columns, rows, 0, total, fates, values);
    return { fates, values };
  }));
  let checked = 0, different = 0;
  for (let index = 0; index < total; index++) {
    if (native.fates[index] !== inside || plain.fates[index] !== inside) continue;
    checked++;
    const [a, b] = [native, plain].map(({ values }) => values.subarray(4 * index, 4 * index + 4));
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.005 || Math.hypot(a[2] - b[2], a[3] - b[3]) > 0.1 * Math.hypot(b[2], b[3])) different++;
  }
  assert(checked > 10000 && different < 0.005 * checked, `${different} of ${checked} differ`);
});

test('the Rust kernel and JavaScript render the same pictures', async () => {
  for (const job of [pictures[0], pictures[1], pictures[4], pictures.at(-3)]) {
    const small = { ...job, width: 162, height: 118, pass: 1 };
    let calls = 0;
    const kernel = { ...instance.exports, follow: (points) => (calls++, instance.exports.follow(points)) };
    const fail = (error) => { throw error; };
    const wasm = new Uint8Array(await renderRaster(small, () => true, { kernel, onKernelError: fail }));
    const javascript = new Uint8Array(await renderRaster(small, () => true));
    assert(calls > 0, 'rendering used the kernel');
    assert.equal(wasm.length, small.width * small.height * 4);
    assert.equal(javascript.length, wasm.length);
    // Points much closer to the boundary than a pixel end their way at slightly different steps.
    const differences = wasm.map((value, index) => Math.abs(value - javascript[index]));
    const visible = differences.filter((difference) => difference > 3).length / wasm.length;
    const mean = differences.reduce((sum, difference) => sum + difference, 0) / wasm.length;
    assert(visible < 0.05 && mean < 0.6, `${mean} levels apart at 2^${job.view.level}, ${visible} visibly`);
  }
});

test('JavaScript takes over from a kernel that fails', async () => {
  const errors = [], kernel = { ...instance.exports, follow() { throw new Error('unreachable'); } };
  const job = { ...pictures[0], width: 40, height: 30, pass: 1 };
  const pixels = new Uint8Array(await renderRaster(job, () => true, { kernel, onKernelError: (error) => errors.push(error.message) }));
  assert.deepEqual(errors, ['unreachable']);
  assert.deepEqual(pixels, new Uint8Array(await renderRaster(job, () => true)));
});
