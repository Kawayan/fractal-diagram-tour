import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import {
  aizawaDerivative, flows, flowTrajectory, rosslerDerivative, rosslerParameters, rungeKuttaStep,
  thomasDerivative, thomasParameters,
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
  assert.deepEqual(trajectoryNames.toSorted(), Object.keys(flows).toSorted());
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
  for (const name of trajectoryNames) {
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
    assert(Math.abs(divergence(thomasDerivative, point) + 3 * thomasParameters.b) < 1e-6);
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
