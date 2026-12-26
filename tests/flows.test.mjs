import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import {
  aizawaDerivative, createOrbit, flowCurve, flowOf, flows, flowTrajectory, rosslerDerivative, rosslerParameters, rungeKuttaStep,
  thomasDerivative, thomasFrictions,
} from '../src/diagrams/flows.js';

const trajectoryNames = Object.keys(diagrams).filter((name) => diagrams[name].trajectory);

// The trace of the Jacobian by central differences: how fast volumes shrink.
function divergence(derivative, point, h = 1e-6) {
  let sum = 0;
  for (let axis = 0; axis < 3; axis++) {
    const plus = point.slice(), minus = point.slice();
    plus[axis] += h;
    minus[axis] -= h;
    sum += (derivative(plus)[axis] - derivative(minus)[axis]) / (2 * h);
  }
  return sum;
}

test('every trajectory exhibit has a flow, and every flow an exhibit', () => {
  const shown = trajectoryNames.flatMap((name) =>
    Object.keys(diagrams[name].options.friction?.choices ?? { 0: '' }).map((friction) => flowOf(name, { friction: Number(friction) })));
  assert.deepEqual(shown.toSorted(), Object.keys(flows).toSorted());
  assert.deepEqual(Object.values(diagrams.thomas.options.friction.choices), thomasFrictions.map(String));
  for (const name of trajectoryNames) assert(diagrams[name].solid && diagrams[name].options.progress);
});

test('each flow agrees with itself when the integration step is halved', () => {
  for (const [name, { derivative, start, step }] of Object.entries(flows)) {
    const iterate = (dt) => {
      let point = start;
      for (let i = 0; i < Math.round(1 / dt); i++) point = rungeKuttaStep(derivative, point, dt);
      return point;
    };
    const coarse = iterate(step), fine = iterate(step / 2);
    assert(Math.hypot(...coarse.map((value, i) => value - fine[i])) < 1e-4, name);
  }
});

test('each trajectory stays inside the view and in front of the closest camera', () => {
  for (const name of Object.keys(flows)) {
    const { center, scale, duration, step } = flows[name];
    const vertices = flowTrajectory(name);
    assert.equal(vertices.length, 3 * (Math.round(duration / step) + 1));
    let farthest = 0;
    for (let i = 0; i < vertices.length; i += 3) {
      const radius = Math.hypot(...[0, 1, 2].map((axis) => (vertices[i + axis] - center[axis]) * scale));
      farthest = Math.max(farthest, radius);
    }
    // The Lorenz attractor reaches about 1.5 units, and the closest camera sits 1.75 + 4 / 16 away.
    assert(farthest < 1.75, `${name} reaches ${farthest}`);
    assert(farthest > 0.9, `${name} fills only ${farthest} of the view`);
  }
});

test('the Rössler orbit spirals in a plane, rises in the fold, and shrinks volumes on average', () => {
  const vertices = flowTrajectory('rossler');
  let rises = 0, inPlane = 0, divergenceSum = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    const point = [vertices[i], vertices[i + 1], vertices[i + 2]];
    if (point[2] > 10 && (i === 0 || vertices[i - 1] <= 10)) rises++;
    if (point[2] < 1) inPlane++;
    divergenceSum += divergence(rosslerDerivative, point);
  }
  const count = vertices.length / 3;
  assert(inPlane > count * 0.6, 'most of the orbit should lie near the plane z = 0');
  assert(rises > 10, `the orbit should rise into the fold many times: ${rises}`);
  // The divergence is a + x − c; it is negative on average along the attractor.
  const { a, c } = rosslerParameters;
  assert(Math.abs(divergence(rosslerDerivative, [2, 3, 4]) - (a + 2 - c)) < 1e-6);
  assert(divergenceSum / count < -1);
});

test('the Thomas flow treats x, y and z alike and shrinks volumes at the rate 3b', () => {
  const rotate = ([x, y, z]) => [y, z, x];
  for (const point of [[0.3, -1.2, 2.5], [1, 2, 3]]) {
    const turned = thomasDerivative(rotate(point));
    rotate(thomasDerivative(point)).forEach((value, i) => assert(Math.abs(value - turned[i]) < 1e-12));
    assert(Math.abs(divergence(thomasDerivative, point) + 3 * thomasFrictions[0]) < 1e-6);
    assert(Math.abs(divergence(flows.thomas2.derivative, point) + 3 * thomasFrictions[2]) < 1e-6);
  }
  // Over a long time the orbit spends about as long near each of the three axes' extremes.
  const vertices = flowTrajectory('thomas');
  const highs = [0, 0, 0];
  for (let i = 0; i < vertices.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) if (vertices[i + axis] > 3) highs[axis]++;
  }
  assert(Math.min(...highs) > Math.max(...highs) * 0.5, `${highs}`);
});

test('the Aizawa orbit circles the vertical axis and passes through the central tube', () => {
  const vertices = flowTrajectory('aizawa');
  let turns = 0, tube = 0, previous = Math.atan2(vertices[1], vertices[0]);
  for (let i = 3; i < vertices.length; i += 3) {
    const angle = Math.atan2(vertices[i + 1], vertices[i]);
    let change = angle - previous;
    if (change > Math.PI) change -= 2 * Math.PI;
    if (change < -Math.PI) change += 2 * Math.PI;
    turns += change / (2 * Math.PI);
    previous = angle;
    if (Math.hypot(vertices[i], vertices[i + 1]) < 0.15) tube++;
  }
  assert(turns > 50, `the orbit should circle the axis many times: ${turns}`);
  assert(tube > 100, 'the orbit should pass near the axis');
  // The vertical axis is invariant: points on it move only up or down.
  assert(aizawaDerivative([0, 0, 0.5]).slice(0, 2).every((value) => value === 0));
});

test('the trajectory is that of the plain Runge–Kutta steps', () => {
  for (const [name, { derivative, start, step, transient }] of Object.entries(flows)) {
    let point = start;
    for (let i = 0; i < transient; i++) point = rungeKuttaStep(derivative, point, step);
    const vertices = flowTrajectory(name);
    for (let i = 0; i < 500; i++) {
      for (let axis = 0; axis < 3; axis++) assert.equal(vertices[3 * i + axis], Math.fround(point[axis]), `${name} step ${i}`);
      point = rungeKuttaStep(derivative, point, step);
    }
  }
});

test('the smooth curve runs through the whole trajectory in short pieces', () => {
  for (const name of Object.keys(flows)) {
    const { center, scale, axes } = flows[name], vertices = flowTrajectory(name), steps = vertices.length / 3 - 1;
    const { points, times, tints } = flowCurve(name);
    assert.equal(points.length, 3 * times.length);
    assert.equal(times[0], 0);
    assert.equal(times.at(-1), 1);
    let vertex = 0, tintSum = 0;
    for (let i = 0; i < times.length; i++) {
      tintSum += tints[i];
      if (i) {
        assert(times[i] > times[i - 1], name);
        const length = Math.hypot(...[0, 1, 2].map((axis) => points[3 * i + axis] - points[3 * i - 3 + axis]));
        assert(length < 0.02, `${name}: a piece of ${length}`);
      }
      if (Math.abs(times[i] * steps - vertex) > 1e-2) continue;
      for (let axis = 0; axis < 3; axis++) {
        const expected = (vertices[3 * vertex + axes[axis]] - center[axes[axis]]) * scale;
        assert(Math.abs(points[3 * i + axis] - expected) < 1e-5, `${name} vertex ${vertex}`);
      }
      vertex++;
    }
    assert.equal(vertex, steps + 1);
    assert(Math.abs(tintSum / times.length - 0.5) < 0.02, `${name}: the tints should be spread evenly`);
  }
});

test('between its steps the curve follows the flow', () => {
  // Half a step with a much finer integration must land on the middle of the Hermite curve.
  for (const [name, { derivative, center, scale, axes, step }] of Object.entries(flows)) {
    const orbit = createOrbit(name), vertices = flowTrajectory(name);
    let farthest = 0;
    for (let i = 0; i < 300; i++) {
      orbit.advance();
      let point = [0, 1, 2].map((axis) => vertices[3 * i + axis]);
      for (let part = 0; part < 4; part++) point = rungeKuttaStep(derivative, point, step / 8);
      const { from, to, leaving, arriving } = orbit;
      const middle = [0, 1, 2].map((axis) => (from[axis] + to[axis]) / 2 + (leaving[axis] - arriving[axis]) / 8);
      farthest = Math.max(farthest, ...middle.map((value, axis) => Math.abs(value - (point[axes[axis]] - center[axes[axis]]) * scale)));
    }
    assert(farthest < 1e-4, `${name}: ${farthest}`);
  }
});
