import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraOf, panView, screenOfPoint, viewAt, viewOfPoint, zoomLevel, zoomView } from '../src/view/camera.js';
import { diagrams, initialClassicView } from '../src/diagrams/diagram-catalog.js';
import { viewUnit } from '../src/view/classic-view.js';

const near = (actual, expected, tolerance) => assert(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);
// The center of the opening view, at zoom level 0.
const initial = (name) => ({ ...initialClassicView(name), level: 0n, phase: 0 });

test('zooming keeps the point under the pointer in place', () => {
  for (const name of ['mandelbrot', 'koch', 'triangle', 'bloom']) {
    const camera = cameraOf(name, 1.6);
    let view = initial(name);
    // The point 0.3 to the right of and 0.2 above the center, exactly.
    const point = panView(view, camera, 0.3, 0.2);
    for (const levels of [0.37, 2.5, 3.25, -1.2, 1.7]) {
      view = zoomView(view, camera, levels, 0.3, 0.2);
      const [x, y] = screenOfPoint(point, camera, view);
      near(x, 0.3, 1e-9);
      near(y, 0.2, 1e-9);
    }
    near(zoomLevel(view), 6.62, 1e-12);
  }
});

test('zooming in and out again returns to the same view at any depth', () => {
  const camera = cameraOf('mandelbrot', 16 / 9);
  let view = initial('mandelbrot');
  for (let step = 0; step < 2000; step++) view = zoomView(view, camera, 1, 0.21, -0.13);
  assert.equal(view.level, 2000n);
  for (let step = 0; step < 2000; step++) view = zoomView(view, camera, -1, 0.21, -0.13);
  const start = initial('mandelbrot');
  near(Number(view.x - start.x) / Number(viewUnit), 0, 1e-12);
  near(Number(view.y - start.y) / Number(viewUnit), 0, 1e-12);
});

test('zooming stops at the limits of an exhibit and stays there', () => {
  const camera = cameraOf('dragon', 1.5);
  const deepest = zoomView(initialClassicView('dragon'), camera, 100);
  assert.equal(deepest.level, diagrams.dragon.maxLevel);
  assert.equal(deepest.phase, 0);
  assert.deepEqual(zoomView(deepest, camera, 0.4, 0.3, 0.3), deepest);
  const widest = zoomView(deepest, camera, -100);
  assert.equal(zoomLevel(widest), -4);
  assert.deepEqual(zoomView(widest, camera, -0.4, 0.3, 0.3), widest);
  near(zoomLevel(zoomView(widest, camera, 0.4)), -3.6, 1e-12);
});

test('a phase never reaches one, even when rounding would bring it there', () => {
  const camera = cameraOf('mandelbrot', 1.5);
  for (const residue of [-1e-17, -1e-16, -3e-17]) {
    const view = zoomView({ ...initialClassicView('mandelbrot'), phase: 0 }, camera, residue);
    assert(view.phase >= 0 && view.phase < 1, `${view.phase}`);
    near(zoomLevel(view), 0, 1e-12);
  }
  let view = initialClassicView('mandelbrot');
  for (const levels of [0.1, 0.2, 0.3, -0.3, -0.2, -0.1, 1.1, -1.1, 0.7, -0.7]) {
    view = zoomView(view, camera, levels);
    assert(view.phase >= 0 && view.phase < 1);
  }
});

test('a view can hold a world point at a place of the screen', () => {
  const camera = cameraOf('koch', 0.5);
  const view = viewAt(0.1, 0.2, 5.25, camera);
  const point = { x: viewUnit / 3n, y: viewUnit / 2n, level: 0n };
  const held = viewOfPoint(point, camera, view, -0.2, 0.1);
  const [x, y] = screenOfPoint(point, camera, held);
  near(x, -0.2, 1e-9);
  near(y, 0.1, 1e-9);
});
