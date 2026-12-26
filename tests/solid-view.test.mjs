import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialClassicView, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { samplePair } from '../src/diagrams/sample-sequence.js';
import { solidShapes } from '../src/diagrams/solid-shapes.js';
import { outlineCenter, solidCamera, solidMagnification } from '../src/view/solid-camera.js';

const solidNames = Object.keys(diagrams).filter((name) => diagrams[name].solid);
const dot = (a, b) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);

test('the camera frames a solid as in older versions up to 2^4', () => {
  for (const [yaw, pitch] of [[0.62, 0.34], [-2.5, 1.2], [0, 0]]) {
    for (const zoom of [0.0625, 0.5, 1, 2.3, 16]) {
      const { eye, distance, lens } = solidCamera(yaw, pitch, zoom);
      const expected = 1.75 + 4 / Math.min(16, Math.max(0.3, zoom));
      assert.equal(lens, 1);
      assert(Math.abs(distance - expected) < 1e-12);
      [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)]
        .forEach((value, axis) => assert(Math.abs(eye[axis] - value * expected) < 1e-12));
    }
  }
});

test('the axes of the camera are perpendicular unit vectors', () => {
  const { forward, right, up } = solidCamera(0.7, -1.1, 3);
  for (const axis of [forward, right, up]) assert(Math.abs(dot(axis, axis) - 1) < 1e-12);
  for (const [a, b] of [[forward, right], [right, up], [up, forward]]) assert(Math.abs(dot(a, b)) < 1e-12);
});

test('every step of the zoom enlarges the surface, and twice as much per level from 2^4 on', () => {
  let previous = solidMagnification(0.5);
  for (let level = -0.75; level <= 10; level += 0.25) {
    const magnification = solidMagnification(2 ** level);
    assert(magnification > previous, `level ${level}`);
    previous = magnification;
  }
  assert(Math.abs(solidMagnification(2 ** 9) / solidMagnification(2 ** 8) - 2) < 1e-9);
});

test('a fitted view has the outline in its middle until the zoom goes in', () => {
  const cube = solidShapes.menger.corners, camera = solidCamera(0.62, 0.42, 1.5), lens = 0.43;
  const [x, y] = outlineCenter(cube, camera, lens, 1.5);
  const sides = cube.map((corner) => {
    const from = corner.map((value, axis) => value - camera.eye[axis]), depth = dot(from, camera.forward) * lens;
    return [dot(from, camera.right) / depth - x, dot(from, camera.up) / depth - y];
  });
  for (const axis of [0, 1]) {
    const values = sides.map((side) => side[axis]);
    assert(Math.abs(Math.min(...values) + Math.max(...values)) < 1e-12);
  }
  assert(Math.abs(y) > 0.05, 'perspective should move the outline of a cube seen from above');
  assert.deepEqual(outlineCenter(cube, solidCamera(0.62, 0.42, 16), lens, 16), [0, 0]);
});

test('older links keep their framing, and new views are fitted', () => {
  for (const name of solidNames) {
    const { legacy } = diagrams[name].options.fitted;
    assert.equal(legacy, 0, name);
    assert.equal(initialExhibitOptions(name).fitted, 1, name);
  }
});

test('the highlights of the solids differ from the opening view and stay within its limits', () => {
  for (const name of solidNames) {
    const { highlights, maxLevel, options } = diagrams[name], { yaw, pitch } = initialExhibitOptions(name);
    const { level, phase } = initialClassicView(name), start = Number(level) + phase;
    assert(highlights.length >= 2 && highlights.length <= 4, name);
    assert.equal(new Set(highlights.map(({ label }) => label)).size, highlights.length, name);
    for (const { label, zoom, aim } of highlights) {
      assert(zoom <= Number(maxLevel), `${name}: ${label}`);
      if (!aim) continue;
      assert(aim.yaw >= options.yaw.min && aim.yaw <= options.yaw.max, `${name}: ${label}`);
      assert(aim.pitch >= options.pitch.min && aim.pitch <= options.pitch.max, `${name}: ${label}`);
      const apart = Math.abs(zoom - start) + Math.abs(aim.yaw - yaw) + Math.abs(aim.pitch - pitch);
      assert(apart > 0.5, `${name}: ${label} repeats the opening view`);
    }
  }
});

test('the light paths of a pixel are spread evenly: every box of a grid holds one', () => {
  for (let set = 0; set < 9; set++) {
    for (const power of [3, 5]) {
      const count = 2 ** power, pairs = Array.from({ length: count }, (_, index) => samplePair(index, set));
      for (let split = 0; split <= power; split++) {
        const columns = 2 ** split, rows = count / columns;
        const boxes = new Set(pairs.map(([x, y]) => `${Math.floor(x * columns)},${Math.floor(y * rows)}`));
        assert.equal(boxes.size, count, `set ${set}, ${columns} × ${rows}`);
      }
    }
  }
});
