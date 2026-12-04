export const lorenzDuration = 120;
const stepSize = 0.01;
const transientSteps = 1000;
let trajectory;

export function lorenzDerivative([x, y, z]) {
  return [10 * (y - x), x * (28 - z) - y, x * y - (8 / 3) * z];
}

export function lorenzStep(point, dt = stepSize) {
  const offset = (slope, time) => point.map((value, i) => value + time * slope[i]);
  const k1 = lorenzDerivative(point);
  const k2 = lorenzDerivative(offset(k1, dt / 2));
  const k3 = lorenzDerivative(offset(k2, dt / 2));
  const k4 = lorenzDerivative(offset(k3, dt));
  return point.map((value, i) => value + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export function lorenzTrajectory() {
  if (trajectory) return trajectory;
  let point = [1, 1, 1];
  for (let i = 0; i < transientSteps; i++) point = lorenzStep(point);
  const steps = Math.round(lorenzDuration / stepSize);
  const vertices = new Float32Array(3 * (steps + 1));
  vertices.set(point);
  for (let i = 1; i <= steps; i++) {
    point = lorenzStep(point);
    vertices.set(point, 3 * i);
  }
  trajectory = vertices;
  return vertices;
}
