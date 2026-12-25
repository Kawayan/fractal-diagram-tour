import { encodeLevels, encodeSize, linearCycleRamp, rampSize } from '../color-ramp.js';
import { inside, lost, outside, settled as firstRoot } from './orbit-point.js';
import { entry, lightX, lightY, withRareLight } from './shading.js';

// The brightness of a slope that falls in the direction (x, y), a unit vector.
const relief = (x, y, depth) => 1 + depth * (0.73 * (x * lightX + y * lightY) - 0.08);

// A distance to the boundary below this part of a CSS pixel would only turn into noise.
const finest = 0.3;

// The inside of a set: each component of it is a dome of dark glass, seen from above.
// `radius` is 0 at its center and 1 at its edge, in the direction (x, y). Light falls on it
// from the upper left, and some comes back from the ground on the other side.
function paintDome(ramp, light, at, radius, x, y) {
  const height = Math.sqrt(Math.max(0, 1 - radius * radius)), facing = radius * (x * lightX + y * lightY);
  const lit = Math.max(0, 0.59 * facing + 0.72 * height), gloss = Math.max(0, 0.5 * facing + 0.86 * height) ** 40;
  const edge = radius ** 6, amount = 1.35 * lit * lit * (1 - edge), back = 0.5 * Math.max(0, -facing) * edge * height;
  const ink = 3 * rampSize, glow = entry(0.19), shine = entry(0.34);
  for (let channel = 0; channel < 3; channel++) {
    light[at + channel] = ramp[ink + channel] + amount * ramp[glow + channel] + (0.3 * gloss + 1.3 * back) * ramp[shine + channel];
  }
}

// Orbits that never come to rest. The more they swing, the darker they are, so that they
// blend into the dust of late escapes around them.
function paintUnrest(ramp, light, at, swing) {
  const amount = 0.45 * Math.max(0, 1 - swing) ** 1.5, ink = 3 * rampSize, glow = entry(0.2);
  for (let channel = 0; channel < 3; channel++) light[at + channel] = ramp[ink + channel] + amount * ramp[glow + channel];
}

// Both functions below return paint(light, index, fate, point). It writes the color of a
// point that a sampler has described, see orbit-point.js, as RGB in linear light. `step` is
// the distance between two pixels and `height` that from the top to the bottom of the view.

// Colors a map by the distance to its boundary, so that the finest threads stay crisp, and by
// the number of steps, both lit like a relief. The look of a map consists of
//   start    the position on the gradient far away from the boundary, in cycles
//   closer   cycles for half the distance
//   near     the distance up to which this matters. Where a map has reflections, the
//            estimated distance jumps, which would show in the calm sky further out.
//   longer   cycles for twice as many steps
//   settled  another start for orbits that settle instead of escaping
//   chaotic  whether the escape of some orbits is a matter of chance
export function createRimPaint(palette, { step, height, dot = 1, look: { start, closer, near = 1, longer, settled = start, chaotic = false } }) {
  const ramp = linearCycleRamp(withRareLight(palette, 0.35));
  const smallest = finest * dot * step, wide = (chaotic ? 0.02 : 0.06) * height;
  return (light, index, fate, point) => {
    const at = 3 * index, count = point[0];
    const steepness = Math.sqrt(point[1] * point[1] + point[2] * point[2]) + 1e-300;
    const x = point[1] / steepness, y = point[2] / steepness;
    if (fate === lost) return paintUnrest(ramp, light, at, count);
    if (fate === inside) return paintDome(ramp, light, at, count, x, y);
    const distance = 1 / steepness, steps = (count + Math.sqrt(count * count + 4)) / 2;
    const position = (fate === outside ? start : settled) + longer * Math.log2(1 + steps / 4)
      + closer / 2 * Math.log2(1 + (near / Math.max(distance, smallest)) ** 2);
    // Late escapes sink into the dark end of the gradient that is closer.
    const sunk = chaotic ? point[3] : 0, from = entry(position + sunk * (Math.floor(position + 0.2) - position));
    // The relief ends where it could not be seen, and far from the boundary, where it would
    // only make the color dull. Maps with reflections have creases there, too.
    const depth = 0.5 * Math.min(1, distance / step) / (1 + (distance / wide) ** 2);
    const brightness = relief(x, y, depth);
    for (let channel = 0; channel < 3; channel++) light[at + channel] = Math.min(1, ramp[from + channel] * brightness);
  };
}

// The color at a position on the gradient as 0xrrggbb.
function colorAt(ramp, position) {
  const from = entry(position);
  return [0, 1, 2].reduce((color, channel) => color << 8 | Math.round(encodeLevels[Math.round(ramp[from + channel] * encodeSize)]), 0);
}

// Where the hues of the attracting points are on the gradient.
const seats = [0.34, 0.87, 0.50, 0.20, 0.77];

// Colors the basins of `count` attracting points, each in shades of one hue that get lighter
// and darker with the number of steps. A string of pearls marks the boundary between them.
export function createBasinPaint(palette, { step, count }) {
  const whole = linearCycleRamp(palette), light = entry(palette.peak);
  const lightest = colorAt(whole, palette.peak);
  const ramps = seats.slice(0, count).map((seat) => linearCycleRamp({
    ink: palette.ink, cycle: [[0, palette.ink], [0.5, colorAt(whole, seat)], [0.9, lightest], [1, palette.ink]],
  }));
  return (target, index, fate, point) => {
    const at = 3 * index;
    if (fate < firstRoot) return paintUnrest(whole, target, at, 1);
    const steepness = Math.sqrt(point[1] * point[1] + point[2] * point[2]) + 1e-300;
    const x = point[1] / steepness, y = point[2] / steepness, pixels = 1 / (steepness * step);
    const from = entry(0.43 - 0.22 * Math.cos(2 * Math.PI * (Math.max(point[0], -4) - 3) / 12)), ramp = ramps[fate - firstRoot];
    const shade = relief(x, y, 0.4 * Math.min(1, pixels)) * (1 - 0.8 / (1 + (pixels / 4) ** 2));
    const pearl = 1 / (1 + pixels ** 3), gleam = Math.min(1, 0.92 + 0.25 * (x * lightX + y * lightY));
    for (let channel = 0; channel < 3; channel++) {
      const color = Math.min(1, ramp[from + channel] * shade);
      target[at + channel] = color + pearl * (whole[light + channel] * gleam - color);
    }
  };
}
