import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planTour } from '../src/view/camera-motion.js';
import { cameraOf, screenOfPoint, zoomLevel } from '../src/view/camera.js';
import { viewUnit } from '../src/view/classic-view.js';

const camera = { height: 2, unit: viewUnit, yScale: 1, minLevel: -4n };
const near = (actual, expected, tolerance) => assert(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);
const samples = (plan, count = 200) => Array.from({ length: count + 1 }, (_, index) => plan.viewAt(plan.duration * index / count));

test('a tour starts at the present view and ends exactly at its destination', () => {
  const from = { x: 0n, y: 0n, level: 2n, phase: 0.5 };
  const target = { x: viewUnit / 2n, y: -viewUnit / 4n, level: 0n, zoom: 3.5 };
  const plan = planTour(from, target, 2, camera);
  const destination = { x: 4n * viewUnit, y: -2n * viewUnit, level: 3n, phase: 0.5 };
  assert.deepEqual(plan.viewAt(-1), from);
  assert.deepEqual(plan.viewAt(0), from);
  assert.deepEqual(plan.viewAt(plan.duration), destination);
  assert.deepEqual(plan.viewAt(plan.duration + 100), destination);
  assert(plan.duration > 1000 && plan.duration < 6000, `${plan.duration} ms`);
});

test('a tour zooms out on the way, goes straight and does not jump', () => {
  const from = { x: 0n, y: 0n, level: 6n, phase: 0 };
  const target = { x: viewUnit, y: viewUnit / 2n, level: 0n, zoom: 8 };
  const plan = planTour(from, target, 2, camera);
  const views = samples(plan);
  const widest = Math.min(...views.map(zoomLevel));
  assert(widest < 2 && widest > -1, `zooms out to ${widest}`);
  for (let index = 1; index < views.length; index++) {
    const [before, after] = [views[index - 1], views[index]];
    // How far the center moves on the screen, and how much the magnification changes.
    const [x, y] = screenOfPoint(after, camera, before);
    assert(Math.hypot(x, y) < 0.06, `moves by ${Math.hypot(x, y)} at step ${index}`);
    assert(Math.abs(zoomLevel(after) - zoomLevel(before)) < 0.12);
    // On the line between both ends.
    const scale = Number(viewUnit) * 2 ** Number(after.level);
    near(Number(after.y) / scale, Number(after.x) / scale / 2, 1e-9);
  }
});

test('a tour between two deep views stays exact at both ends', () => {
  const from = { x: -(viewUnit << 1100n) + 17n, y: (viewUnit << 1098n) - 29n, level: 1100n, phase: 0.5 };
  const target = { x: (viewUnit << 1500n) / 3n, y: -(viewUnit << 1500n) / 6n, level: 1500n, zoom: 1500.25 };
  const plan = planTour(from, target, 2, camera);
  assert(Number.isFinite(plan.duration) && plan.duration > 0);
  assert.deepEqual(plan.viewAt(0), from);
  assert.deepEqual(plan.viewAt(plan.duration), { x: target.x, y: target.y, level: 1500n, phase: 0.25 });
  // Shortly after the start and before the end, the center has moved by a small part of
  // the screen, not to a rounded place.
  const early = plan.viewAt(1), late = plan.viewAt(plan.duration - 1);
  assert(Math.hypot(...screenOfPoint(from, camera, early)) < 0.01);
  assert(Math.hypot(...screenOfPoint(target, camera, late)) < 0.01);
  for (const view of samples(plan)) assert(zoomLevel(view) >= -4 && view.phase >= 0 && view.phase < 1);
});

test('a tour to the same center only zooms', () => {
  const target = { x: viewUnit, y: -viewUnit / 2n, level: 0n, zoom: 20 };
  const from = { x: target.x >> 1n, y: target.y >> 1n, level: -1n, phase: 0.5 };
  const views = samples(planTour(from, target, 2, camera));
  for (let index = 1; index < views.length; index++) {
    assert(zoomLevel(views[index]) >= zoomLevel(views[index - 1]));
    const [x, y] = screenOfPoint(target, camera, views[index]);
    near(x, 0, 1e-6);
    near(y, 0, 1e-6);
  }
});

test('a tour already at its destination has zero duration', () => {
  const target = { x: viewUnit, y: -viewUnit / 2n, level: 0n, zoom: -0.5 };
  const from = { x: target.x >> 1n, y: target.y >> 1n, level: -1n, phase: 0.5 };
  const plan = planTour(from, target, 1, camera);
  assert.equal(plan.duration, 0);
  assert.deepEqual(plan.viewAt(0), from);
});

test('a tour from far outside does not zoom out beyond the limit', () => {
  const far = { x: viewUnit << 40n, y: 0n, level: 0n, phase: 0 };
  const plan = planTour(far, { x: 0n, y: 0n, level: 0n, zoom: 1 }, 2, cameraOf('koch', 1));
  for (const view of samples(plan)) assert(zoomLevel(view) >= -4);
  assert.deepEqual(plan.viewAt(plan.duration), { x: 0n, y: 0n, level: 1n, phase: 0 });
});
