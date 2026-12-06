// Two-dimensional maps whose orbits are drawn by their density, in map coordinates.
// Each map gives its step, a starting point on the attractor's basin, how many points
// to discard before the orbit settles, and a tint in [0, 1] for the color ramp.

export const henonParameters = { a: 1.4, b: 0.3 };
export function henonStep(x, y, { a, b } = henonParameters) {
  return [1 - a * x * x + y, b * x];
}

export const ikedaParameters = { u: 0.9 };
export function ikedaStep(x, y, { u } = ikedaParameters) {
  const t = 0.4 - 6 / (1 + x * x + y * y);
  const cos = Math.cos(t), sin = Math.sin(t);
  return [1 + u * (x * cos - y * sin), u * (x * sin + y * cos)];
}

export const tinkerbellParameters = { a: 0.9, b: -0.6013, c: 2, d: 0.5 };
export function tinkerbellStep(x, y, { a, b, c, d } = tinkerbellParameters) {
  return [x * x - y * y + a * x + b * y, 2 * x * y + c * x + d * y];
}

export const planarMaps = {
  // The tint follows the side of the parabola-like fold, which separates the bands.
  henon: { step: henonStep, start: [0, 0], burnIn: 64, tint: (x) => (x + 1.3) / 2.6 },
  // The tint follows the distance from the center of the spiral.
  ikeda: { step: ikedaStep, start: [0.1, 0.1], burnIn: 64, tint: (x, y) => Math.min(1, Math.hypot(x - 0.4, y + 0.6) / 1.6) },
  tinkerbell: { step: tinkerbellStep, start: [-0.72, -0.64], burnIn: 64, tint: (x, y) => (y + 1.55) / 2.1 },
};

// Returns a function that advances the orbit one step and gives [x, y, tint].
export function createPlanarOrbit(name) {
  const { step, start, tint } = planarMaps[name];
  let [x, y] = start;
  return () => {
    [x, y] = step(x, y);
    return [x, y, Math.max(0, Math.min(1, tint(x, y)))];
  };
}
