import { rampSize } from '../color-ramp.js';

// What the renderers that shade every pixel share. Colors are RGB in linear light.

// The light comes from the upper left, in the picture (a unit vector)
export const lightX = Math.cos(Math.PI * 0.75), lightY = Math.sin(Math.PI * 0.75);
// and in space, with the direction halfway between it and the eye, for highlights.
export const lightDirection = [-0.5019, 0.6223, 0.6006];
export const halfDirection = [-0.2805, 0.3478, 0.8946];

// Where the three channels of a position on a cyclic gradient start, which is given in cycles.
export const entry = (position) => 3 * Math.floor((position - Math.floor(position)) * rampSize);

// A palette with less room for its lightest tones, which would fill whole skies otherwise.
export function withRareLight({ cycle, peak, ink }, strength = 0.35) {
  const pull = (position) => strength / (2 * Math.PI) * Math.sin(2 * Math.PI * (position - peak));
  const move = (position) => position - pull(position) + pull(0);
  return { ink, peak: move(peak), cycle: cycle.map(([position, color]) => [move(position), color]) };
}

// Returns add(light, at, position, amount), which adds the color at a position on the
// gradient, from 0 to 1, to the three values from light[at] on.
export const createAdder = (ramp) => (light, at, position, amount) => {
  const from = 3 * Math.floor(position * rampSize);
  light[at] += amount * ramp[from];
  light[at + 1] += amount * ramp[from + 1];
  light[at + 2] += amount * ramp[from + 2];
};
