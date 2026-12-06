// Three-dimensional flows drawn as one trajectory. Each flow gives its derivative, a
// starting point, the integration step, how many steps to discard before the orbit
// settles, how long a span of time to show, and how to frame it: the point at the
// center of the view, the scale to view units, and which coordinates run right, up
// and into the screen.

export function rungeKuttaStep(derivative, point, dt) {
  const offset = (slope, time) => point.map((value, i) => value + time * slope[i]);
  const k1 = derivative(point);
  const k2 = derivative(offset(k1, dt / 2));
  const k3 = derivative(offset(k2, dt / 2));
  const k4 = derivative(offset(k3, dt));
  return point.map((value, i) => value + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export function lorenzDerivative([x, y, z]) {
  return [10 * (y - x), x * (28 - z) - y, x * y - (8 / 3) * z];
}

export const rosslerParameters = { a: 0.2, b: 0.2, c: 5.7 };
export function rosslerDerivative([x, y, z], { a, b, c } = rosslerParameters) {
  return [-y - z, x + a * y, b + z * (x - c)];
}

export const thomasParameters = { b: 0.208186 };
export function thomasDerivative([x, y, z], { b } = thomasParameters) {
  return [Math.sin(y) - b * x, Math.sin(z) - b * y, Math.sin(x) - b * z];
}

export const aizawaParameters = { a: 0.95, b: 0.7, c: 0.6, d: 3.5, e: 0.25, f: 0.1 };
export function aizawaDerivative([x, y, z], { a, b, c, d, e, f } = aizawaParameters) {
  return [
    (z - b) * x - d * y,
    d * x + (z - b) * y,
    c + a * z - z ** 3 / 3 - (x * x + y * y) * (1 + e * z) + f * z * x ** 3,
  ];
}

export const flows = {
  lorenz: {
    derivative: lorenzDerivative, start: [1, 1, 1], step: 0.01, transient: 1000, duration: 120,
    center: [0, 0, 26], scale: 1 / 20, axes: [0, 2, 1],
  },
  rossler: {
    derivative: rosslerDerivative, start: [1, 1, 0], step: 0.02, transient: 2000, duration: 300,
    center: [1.2, -1.5, 8], scale: 1 / 11, axes: [0, 2, 1],
  },
  thomas: {
    derivative: thomasDerivative, start: [1.1, 1.1, -0.01], step: 0.05, transient: 2000, duration: 1000,
    center: [1.355, 1.355, 1.355], scale: 1 / 2.2, axes: [0, 2, 1],
  },
  aizawa: {
    derivative: aizawaDerivative, start: [0.1, 0, 0], step: 0.01, transient: 3000, duration: 200,
    center: [0, 0, 0.74], scale: 1 / 1.2, axes: [0, 2, 1],
  },
};

const trajectories = new Map();

// The settled trajectory as x, y, z triples, one per integration step, computed once.
export function flowTrajectory(name) {
  if (trajectories.has(name)) return trajectories.get(name);
  const { derivative, start, step, transient, duration } = flows[name];
  let point = start;
  for (let i = 0; i < transient; i++) point = rungeKuttaStep(derivative, point, step);
  const steps = Math.round(duration / step);
  const vertices = new Float32Array(3 * (steps + 1));
  vertices.set(point);
  for (let i = 1; i <= steps; i++) {
    point = rungeKuttaStep(derivative, point, step);
    vertices.set(point, 3 * i);
  }
  trajectories.set(name, vertices);
  return vertices;
}
