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

// Each derivative writes into `slope` when it is given, so that a long integration does not
// allocate an array per evaluation.
export function lorenzDerivative(point, slope = [0, 0, 0]) {
  const x = point[0], y = point[1], z = point[2];
  slope[0] = 10 * (y - x);
  slope[1] = x * (28 - z) - y;
  slope[2] = x * y - (8 / 3) * z;
  return slope;
}

export const rosslerParameters = { a: 0.2, b: 0.2, c: 5.7 };
export function rosslerDerivative(point, slope = [0, 0, 0]) {
  const { a, b, c } = rosslerParameters, x = point[0], y = point[1], z = point[2];
  slope[0] = -y - z;
  slope[1] = x + a * y;
  slope[2] = b + z * (x - c);
  return slope;
}

// Just below the first friction the orbit becomes chaotic. The second one winds more tightly,
// and at the third the attractor has joined with its mirror image.
export const thomasFrictions = [0.208186, 0.198, 0.185];
export function thomasDerivative(point, slope = [0, 0, 0], b = thomasFrictions[0]) {
  const x = point[0], y = point[1], z = point[2];
  slope[0] = Math.sin(y) - b * x;
  slope[1] = Math.sin(z) - b * y;
  slope[2] = Math.sin(x) - b * z;
  return slope;
}

const aizawaParameters = { a: 0.95, b: 0.7, c: 0.6, d: 3.5, e: 0.25, f: 0.1 };
export function aizawaDerivative(point, slope = [0, 0, 0]) {
  const { a, b, c, d, e, f } = aizawaParameters, x = point[0], y = point[1], z = point[2];
  slope[0] = (z - b) * x - d * y;
  slope[1] = d * x + (z - b) * y;
  slope[2] = c + a * z - z ** 3 / 3 - (x * x + y * y) * (1 + e * z) + f * z * x ** 3;
  return slope;
}

const thomasFlow = (b, middle, reach) => ({
  derivative: (point, slope) => thomasDerivative(point, slope, b),
  start: [1.1, 1.1, -0.01], step: 0.05, transient: 2000, duration: 1000,
  center: [middle, middle, middle], scale: 1 / reach, axes: [0, 2, 1],
});

export const flows = {
  lorenz: {
    derivative: lorenzDerivative, start: [1, 1, 1], step: 0.01, transient: 1000, duration: 120,
    center: [0, 0, 26], scale: 1 / 20, axes: [0, 2, 1],
  },
  rossler: {
    derivative: rosslerDerivative, start: [1, 1, 0], step: 0.02, transient: 2000, duration: 300,
    center: [1.2, -1.5, 8], scale: 1 / 11, axes: [0, 2, 1],
  },
  thomas: thomasFlow(thomasFrictions[0], 1.355, 2.2),
  thomas1: thomasFlow(thomasFrictions[1], 1.3, 2.3),
  thomas2: thomasFlow(thomasFrictions[2], 0, 3.2),
  aizawa: {
    derivative: aizawaDerivative, start: [0.1, 0, 0], step: 0.01, transient: 3000, duration: 200,
    center: [0, 0, 0.74], scale: 1 / 1.2, axes: [0, 2, 1],
  },
};

// The name of the flow that an exhibit shows with its options.
export const flowOf = (name, { friction = 0 }) => friction ? `${name}${friction}` : name;

// Integrates a flow step by step, as rungeKuttaStep() does but without allocating, from the
// point where the orbit has settled. `place` is the point reached and `slope` the velocity.
function createWalk(name) {
  const { derivative, start, step, transient } = flows[name];
  const place = Float64Array.from(start), slope = derivative(place, new Float64Array(3));
  const k2 = new Float64Array(3), k3 = new Float64Array(3), k4 = new Float64Array(3), trial = new Float64Array(3);
  function advance() {
    for (let axis = 0; axis < 3; axis++) trial[axis] = place[axis] + step / 2 * slope[axis];
    derivative(trial, k2);
    for (let axis = 0; axis < 3; axis++) trial[axis] = place[axis] + step / 2 * k2[axis];
    derivative(trial, k3);
    for (let axis = 0; axis < 3; axis++) trial[axis] = place[axis] + step * k3[axis];
    derivative(trial, k4);
    for (let axis = 0; axis < 3; axis++) place[axis] += step / 6 * (slope[axis] + 2 * k2[axis] + 2 * k3[axis] + k4[axis]);
    derivative(place, slope);
  }
  for (let i = 0; i < transient; i++) advance();
  return { place, slope, advance };
}

const trajectories = new Map();

// The settled trajectory as x, y, z triples, one per integration step, computed once.
export function flowTrajectory(name) {
  if (trajectories.has(name)) return trajectories.get(name);
  const { step, duration } = flows[name], { place, advance } = createWalk(name);
  const steps = Math.round(duration / step);
  const vertices = new Float32Array(3 * (steps + 1));
  vertices.set(place);
  for (let i = 1; i <= steps; i++) {
    advance();
    vertices.set(place, 3 * i);
  }
  trajectories.set(name, vertices);
  return vertices;
}

// The same orbit in view units (right, up and into the screen from the center of the view),
// going on for ever. After each advance(), `from` and `to` are the ends of the step, and
// `leaving` and `arriving` the velocities there times the step, as a Hermite curve needs them.
export function createOrbit(name) {
  const { step, center, scale, axes } = flows[name], { place, slope, advance } = createWalk(name);
  const from = new Float64Array(3), to = new Float64Array(3), leaving = new Float64Array(3), arriving = new Float64Array(3);
  function arrive() {
    for (let axis = 0; axis < 3; axis++) {
      to[axis] = (place[axes[axis]] - center[axes[axis]]) * scale;
      arriving[axis] = slope[axes[axis]] * scale * step;
    }
  }
  arrive();
  return {
    from, to, leaving, arriving,
    advance() {
      from.set(to);
      leaving.set(arriving);
      advance();
      arrive();
    },
  };
}

const longestPiece = 0.016; // view units
const curves = new Map();

// The trajectory as a smooth curve of short pieces, computed once. For every point it gives the
// share of the time, and the tint: how fast the point moves there compared with the rest of
// the curve, from 0 (slowest) to 1, each tenth of the range as long as any other. `tintOf`
// gives the tint of a velocity (in view units per step).
export function flowCurve(name) {
  if (curves.has(name)) return curves.get(name);
  const { step, duration } = flows[name], steps = Math.round(duration / step), orbit = createOrbit(name);
  const { from, to, leaving, arriving } = orbit;
  let room = 4 * steps, count = 0;
  let points = new Float32Array(3 * room), times = new Float32Array(room), paces = new Float32Array(room);
  const pace = (velocity) => Math.sqrt(velocity[0] ** 2 + velocity[1] ** 2 + velocity[2] ** 2);
  const grown = (array) => { const larger = new Float32Array(2 * array.length); larger.set(array); return larger; };
  points.set(to);
  paces[count++] = pace(arriving);
  for (let i = 0; i < steps; i++) {
    orbit.advance();
    const length = Math.sqrt((to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2 + (to[2] - from[2]) ** 2);
    const parts = Math.max(1, Math.ceil(length / longestPiece)), before = pace(leaving), after = pace(arriving);
    if (count + parts > room) {
      room *= 2;
      [points, times, paces] = [points, times, paces].map(grown);
    }
    for (let part = 1; part <= parts; part++, count++) {
      const t = part / parts, u = 1 - t;
      const a = (1 + 2 * t) * u * u, b = t * u * u, c = t * t * (3 - 2 * t), d = -t * t * u;
      for (let axis = 0; axis < 3; axis++) {
        points[3 * count + axis] = a * from[axis] + b * leaving[axis] + c * to[axis] + d * arriving[axis];
      }
      times[count] = (i + t) / steps;
      paces[count] = before + (after - before) * t;
    }
  }
  paces = paces.subarray(0, count);
  const tintOf = paceRanking(paces);
  const curve = { points: points.subarray(0, 3 * count), times: times.subarray(0, count), tints: paces.map(tintOf), tintOf };
  curves.set(name, curve);
  return curve;
}

// The share of the paces that are below a pace.
function paceRanking(paces) {
  const sorted = paces.filter((_, i) => i % 8 === 0).sort(), knots = 64;
  const limits = Float64Array.from({ length: knots + 1 }, (_, i) => sorted[Math.round(i / knots * (sorted.length - 1))]);
  return (pace) => {
    if (pace <= limits[0]) return 0;
    if (pace >= limits[knots]) return 1;
    let low = 0, high = knots;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (limits[middle] <= pace) low = middle; else high = middle;
    }
    return (low + (pace - limits[low]) / (limits[high] - limits[low] || 1)) / knots;
  };
}
