import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { createDeepFollower } from '../src/rendering/raster/deep-orbits.js';
import { createSkips } from '../src/rendering/raster/orbit-skips.js';
import { inside } from '../src/rendering/raster/point-orbits.js';
import { preparePicture } from '../src/rendering/raster/quadratic-picture.js';
import { createOrbit } from '../src/rendering/raster/reference-orbit.js';
import { toViewFixed, viewUnit } from '../src/view/classic-view.js';
import { cycleRamp } from '../src/rendering/color-ramp.js';
import { palettes } from '../src/rendering/palettes.js';

// 2^1100 exceeds the finite range of a double.
const level = 1100n;
const landmarkView = (name) => {
  const [x, y] = diagrams[name].focus;
  return { x: x << level, y: y << level, level, phase: 0 };
};

const drawPixels = async (job) => new Uint32Array(await renderRaster({ name: 'mandelbrot', scale: 3.45, ...job }, () => true));

test('Mandelbrot draws distinct colors at 2^1100', async () => {
  const view = landmarkView('mandelbrot');
  view.x -= toViewFixed(0.42);
  const pixels = await drawPixels({ view, palette: palettes[0], width: 19, height: 19, pass: 1 });
  assert(new Set(pixels).size > 8);
});

test('finished Mandelbrot frames blend boundary pixels and support both gradient palettes', async () => {
  const view = { x: toViewFixed(-0.58), y: 0n, level: 0n, phase: 0 };
  const render = (palette, pass) => drawPixels({ view, palette, width: 96, height: 64, pass });
  const blue = palettes[6];
  const gold = palettes[7];
  const inside = 32 * 96 + 48;
  const [first, final, alternate] = await Promise.all([render(blue, 1), render(blue, 2), render(gold, 2)]);
  assert(first.some((pixel, index) => pixel !== final[index]), 'the final image refines edge pixels');
  assert.notDeepEqual(final, alternate);
  // The interior is glass in the ink of the palette, which hardly any light reaches.
  const channels = (color) => [color & 255, color >> 8 & 255, color >> 16 & 255];
  for (const [image, palette] of [[final, blue], [alternate, gold]]) {
    const ink = channels(cycleRamp(palette).at(-1));
    assert(channels(image[inside]).every((value, channel) => value >= ink[channel] && value < ink[channel] + 90));
  }
  assert(new Set(final).size > 64 && new Set(alternate).size > 64, 'both ramps show tonal detail');
});

test('the JavaScript cycle solver retains the parameter offset on returning to zero', async () => {
  // Exercise the general solver separately from the whole-frame shortcut.
  const precision = 1300, limit = 1024;
  const orbit = createOrbit(0n, 0n, -(1n << BigInt(precision)), 0n, precision, 1e10);
  await orbit.extend(limit + 2, () => true);
  for (const level of [700, 1100]) {
    orbit.skips = createSkips(orbit, 2 ** -Math.min(level, 1060));
    const plane = { julia: false, level, left: 0, top: 0, step: 0.125 };
    const follow = createDeepFollower(plane, orbit, orbit, limit, 1e10);
    const values = new Float64Array(4);
    assert.equal(follow(2, 1, values, 0), inside);
    const slope = 0.5 * 2 ** -level;
    assert.deepEqual(Array.from(values), [2 * slope, slope ? -slope : 0, slope, 0]);
  }
});

test('the period-two disc needs no orbit work and retains its multiplier and slope', async () => {
  for (const level of [18n, 300n, 1100n]) {
    const view = { x: (-viewUnit << level) + viewUnit, y: 0n, level, phase: 0 };
    const job = { name: 'mandelbrot', view, scale: 3, width: 5, height: 3 };
    const { follow, limit } = await preparePicture(job, () => assert.fail('unexpected orbit work'));
    assert.equal(limit, 0);
    const fates = new Uint8Array(2), values = new Float64Array(8);
    follow([0, 2, 3], [0, 1, 0], 1, 3, fates, values);
    const slope = 4 * 2 ** -Number(level);
    assert.deepEqual([...fates], [inside, inside]);
    assert.deepEqual([...values], [slope, 0, slope, 0, 2 * slope, slope, slope, 0]);
  }
});

test('a frame touching the period-two boundary still follows orbits', async () => {
  const view = { x: (toViewFixed(-0.75) << level) - viewUnit, y: 0n, level, phase: 0 };
  const job = { name: 'mandelbrot', view, scale: 3, width: 5, height: 3 };
  assert.equal(await preparePicture(job, () => false), undefined);
});

test('the central cardioid retains tiny complex multipliers without orbit work', async () => {
  for (const level of [18n, 300n, 1100n]) {
    const view = { x: 0n, y: 0n, level, phase: 0 };
    const job = { name: 'mandelbrot', view, scale: 3, width: 5, height: 3 };
    const { follow, limit } = await preparePicture(job, () => assert.fail('unexpected orbit work'));
    assert.equal(limit, 0);
    const fates = new Uint8Array(2), values = new Float64Array(8);
    follow([2, 3], [1, 0], 0, 2, fates, values);
    const step = 2 ** -Number(level);
    assert.deepEqual([...fates], [inside, inside]);
    const [x, y, dx, dy, a, b, u, v] = values;
    assert.deepEqual([x, y, dx, dy], [0, 0, 2 * step, 0]);
    const near = (value) => assert(Math.abs(value - 2 * step) <= 1e-14 * step);
    near(a - (a * a - b * b) / 2);
    near(b - a * b);
    near(u * (1 - a) + v * b);
    assert(Math.abs(v * (1 - a) - u * b) <= 1e-14 * step);
  }
});

test('a frame reaching the cardioid cusp still follows orbits', async () => {
  const view = { x: toViewFixed(0.25) << level, y: 0n, level, phase: 0 };
  assert.equal(await preparePicture({ name: 'mandelbrot', view, scale: 3, width: 5, height: 3 }, () => false), undefined);
});
