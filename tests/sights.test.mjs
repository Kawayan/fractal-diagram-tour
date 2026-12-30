import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sightTarget } from '../src/view/sights.js';
import { findDetail } from '../src/view/detail.js';
import { cameraOf, screenOfPoint, viewOfPoint, zoomLevel } from '../src/view/camera.js';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { magnification } from '../src/ui/magnitude.js';

test('a deep highlight given by its digits is in the center of its view', () => {
  const camera = cameraOf('mandelbrot', 1.5);
  const target = sightTarget({ at: ['-0.743643887037158704752191506114774', '0.131825904205311970493132056385139'], zoom: 90.5 }, undefined, camera);
  assert.equal(target.level, 90n);
  const view = viewOfPoint(target, camera, { level: 90n, phase: 0.5 });
  assert.equal(zoomLevel(view), 90.5);
  assert.deepEqual(screenOfPoint(target, camera, view).map(Math.abs), [0, 0]);
});

test('every highlight of every exhibit has a target within the limits', () => {
  for (const [name, { highlights }] of Object.entries(diagrams)) {
    const camera = cameraOf(name, 1.2), options = initialExhibitOptions(name);
    for (const sight of highlights) {
      const { x, y, level, zoom } = sightTarget(sight, options, camera);
      assert.equal(typeof x, 'bigint', name);
      assert.equal(typeof y, 'bigint', name);
      assert.equal(typeof level, 'bigint', name);
      assert(zoom >= Number(camera.minLevel ?? -100) && zoom <= Number(camera.maxLevel ?? 1e6), `${name}: ${sight.label} at ${zoom}`);
    }
  }
});

test('a highlight that names its magnification has it', () => {
  for (const { startZoom, highlights } of Object.values(diagrams)) {
    for (const { label, zoom } of highlights) {
      const named = label.match(/^([\d万億]+)倍の/)?.[1];
      if (named) assert.equal(magnification(zoom, startZoom).replaceAll(',', ''), `${named}倍`, label);
    }
  }
});

test('detail is found where it is, and nowhere in a flat picture', () => {
  const width = 96, height = 64;
  const picture = (paint) => {
    const bytes = new Uint8ClampedArray(4 * width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) bytes.fill(paint(x, y), 4 * (y * width + x), 4 * (y * width + x) + 3);
    return bytes;
  };
  assert.equal(findDetail(picture(() => 130), width, height), undefined);
  assert.equal(findDetail(picture((x) => 100 + x / 4), width, height), undefined, 'a smooth gradient is no detail');
  const busy = (left, top) => picture((x, y) => x >= left && x < left + 12 && y >= top && y < top + 12 ? 255 * ((x + y) & 1) : 20);
  const [x, y] = findDetail(busy(60, 20), width, height);
  assert(Math.abs(x - (66 - 48) / 64) < 0.06 && Math.abs(y - (32 - 26) / 64) < 0.06, `${x}, ${y}`);
  // Of two such places, the one nearer to the center is chosen.
  const both = findDetail(picture((x, y) => (x < 12 && y < 12) || (x >= 40 && x < 52 && y >= 30 && y < 42) ? 255 * ((x + y) & 1) : 20), width, height);
  assert(Math.hypot(...both) < 0.15, both);
});

test('Julia highlights stay at the same places when picked at extreme depths', () => {
  const camera = cameraOf('julia', 1.2);
  for (const { options } of diagrams.julia.presets) {
    for (const level of [975n, 1100n, 65536n]) {
      const deep = { x: options.x << level, y: options.y << level, level };
      for (const sight of diagrams.julia.highlights) {
        assert.deepEqual(sightTarget(sight, deep, camera), sightTarget(sight, options, camera));
      }
    }
  }
});
