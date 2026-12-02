import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planTour } from '../src/view/camera-motion.js';
import { viewUnit } from '../src/view/classic-view.js';

test('a tour zooms out, pans, then zooms in to its exact destination', () => {
  const unit = 2n ** 44n;
  const from = { x: 0n, y: 0n, level: 2n, phase: 0.5 };
  const target = { x: unit / 2n, y: -unit / 4n, zoom: 3.5 };
  const plan = planTour(from, target, 0.625, unit);

  assert.equal(plan.duration, 5515);
  assert.deepEqual(plan.viewAt(-1), from);
  assert.deepEqual(plan.viewAt(0), from);
  assert.deepEqual(plan.viewAt(1575 / 2), { x: 0n, y: 0n, level: 0n, phase: 0.75 });
  assert.deepEqual(plan.viewAt(1575 + 800), { x: unit / 8n, y: -unit / 16n, level: -1n, phase: 0 });
  assert.deepEqual(plan.viewAt(3175 + 1170), { x: unit, y: -unit / 2n, level: 1n, phase: 0.25 });

  const destination = { x: 4n * unit, y: -2n * unit, level: 3n, phase: 0.5 };
  assert.deepEqual(plan.viewAt(plan.duration), destination);
  assert.deepEqual(plan.viewAt(plan.duration + 100), destination);
});

test('a classic tour keeps fixed-point precision above the floating-point zoom range', () => {
  const from = { x: -(viewUnit << 1100n) + 17n, y: (viewUnit << 1098n) - 29n, level: 1100n, phase: 0.5 };
  const target = { x: viewUnit / 3n, y: -viewUnit / 6n, zoom: 12.25 };
  const plan = planTour(from, target, 2, viewUnit);

  assert(Number.isFinite(plan.duration) && plan.duration > 0);
  assert.deepEqual(plan.viewAt(0), from);
  const nearStart = plan.viewAt(1);
  assert.equal(nearStart.level, from.level);
  assert.equal(nearStart.x, from.x);
  assert.equal(nearStart.y, from.y);
  assert(nearStart.phase < from.phase);
  assert.deepEqual(plan.viewAt(plan.duration), { x: target.x << 12n, y: target.y << 12n, level: 12n, phase: 0.25 });
});

test('a tour already at its destination has zero duration', () => {
  const target = { x: viewUnit, y: -viewUnit / 2n, zoom: -0.5 };
  const from = { x: target.x >> 1n, y: target.y >> 1n, level: -1n, phase: 0.5 };
  const plan = planTour(from, target, 1, viewUnit);

  assert.equal(plan.duration, 0);
  assert.deepEqual(plan.viewAt(0), from);
});
