import { flows, flowTrajectory, lorenzDerivative, rungeKuttaStep } from './flows.js';

export { lorenzDerivative };
export const lorenzDuration = flows.lorenz.duration;

export function lorenzStep(point, dt = flows.lorenz.step) {
  return rungeKuttaStep(lorenzDerivative, point, dt);
}

export function lorenzTrajectory() {
  return flowTrajectory('lorenz');
}
