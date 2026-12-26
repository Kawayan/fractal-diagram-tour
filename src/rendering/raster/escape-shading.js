import { linearCycleRamp, rampSize } from '../color-ramp.js';
import { entry, lightX, lightY, withRareLight } from './shading.js';

// The position on the cyclic gradient depends on the point alone, not on the view. Halving
// the distance to the boundary moves it on by `closer` cycles: from the edge of a picture to
// its finest detail that is about one cycle, at any depth. The number of steps distinguishes
// places at the same distance, with more weight where the counts of a picture are large and
// differ by a small part only.
const closer = 0.085;
const slower = (count) => 0.1 * Math.log2(1 + count / 4) + 0.035 * (count + 1) ** 0.4;

// Closer to the boundary than this part of a CSS pixel, all points get the same tone, which
// makes places full of detail even instead of noisy.
const finestDot = 0.4;
// The relief is as deep as this near the boundary, and flat from this part of the height of
// the view on, where it would only make the colors dull.
const reliefDepth = 0.5, reliefWidth = 0.06;

// slower() by log2(1 + count / 4), which is cheaper to look up than to compute.
const slowerSteps = 128;
const slowerTable = Float64Array.from({ length: 24 * slowerSteps + 2 }, (_, index) => slower(4 * (2 ** (index / slowerSteps) - 1)));
function lookUpSlower(count) {
  const at = Math.min(24, Math.log2(1 + Math.max(0, count) / 4)) * slowerSteps, index = Math.floor(at);
  return slowerTable[index] + (at - index) * (slowerTable[index + 1] - slowerTable[index]);
}

// Returns the functions that color a picture of the plane of z² + c. They write the color of
// a point into light[3 * index], as RGB in linear light from 0 to 1. `scale` is the height
// of the view, `level` its zoom level, `height` its height in pixels and `dot` the pixels per
// CSS pixel.
//
//   outside(light, index, count, right, up)  escapes after `count` steps, a number whose
//          gradient per pixel is (right, up)
//   crowded(light, index, count)             lies much closer to the boundary than a pixel
//   inside(light, index, x, y, dx, dy)       settles to a cycle with the multiplier x + iy,
//          which changes by dx + i dy from one pixel to the next
export function createEscapePaint(palette, { scale, height, level, dot = 1 }) {
  const ramp = linearCycleRamp(withRareLight(palette));
  // The binary logarithm of the number of pixels in a unit of the plane.
  const magnitude = Number(level) - Math.log2(scale / height);
  const wide = 1 / (reliefWidth * height) ** 2;
  const finest = finestDot * dot;
  const nearest = closer * (magnitude - Math.log2(finest));
  const ink = 3 * rampSize, glow = entry(0.16), shine = entry(0.34);

  return {
    outside(light, index, count, right, up) {
      const steepness = Math.sqrt(right * right + up * up) + 1e-300;
      // About a third of the distance to the boundary, in pixels.
      const pixels = 1 / steepness;
      const closeness = magnitude - Math.log2(pixels > finest ? pixels : finest);
      const near = closeness > 40 ? closeness : Math.log2(1 + 2 ** closeness);
      const from = entry(closer * near + lookUpSlower(count));
      const depth = reliefDepth * (pixels < 1 ? pixels : 1) / (1 + pixels * pixels * wide);
      const brightness = 1 - depth * (0.73 * (right * lightX + up * lightY) * pixels + 0.08);
      light[3 * index] = Math.min(1, ramp[from] * brightness);
      light[3 * index + 1] = Math.min(1, ramp[from + 1] * brightness);
      light[3 * index + 2] = Math.min(1, ramp[from + 2] * brightness);
    },

    crowded(light, index, count) {
      const from = entry(nearest + lookUpSlower(count));
      for (let channel = 0; channel < 3; channel++) light[3 * index + channel] = ramp[from + channel];
    },

    // Every component of the inside is a dome of dark glass, seen from above: the light falls
    // on it, and some comes back from the ground on the other side.
    inside(light, index, x, y, dx, dy) {
      const size = x * x + y * y, height = Math.sqrt(Math.max(0, 1 - size));
      // Uphill towards the center, against the direction in which the multiplier grows.
      const growX = x * dx + y * dy, growY = y * dx - x * dy;
      const facing = Math.sqrt(size / (growX * growX + growY * growY + 1e-300)) * (growX * lightX + growY * lightY);
      const lit = Math.max(0, 0.59 * facing + 0.72 * height), gloss = Math.max(0, 0.5 * facing + 0.86 * height) ** 40;
      const edge = size * size * size, amount = 0.6 * lit * lit * (1 - edge);
      const more = 0.25 * gloss + 0.5 * Math.max(0, -facing) * edge * height;
      for (let channel = 0; channel < 3; channel++) {
        light[3 * index + channel] = ramp[ink + channel] + amount * ramp[glow + channel] + more * ramp[shine + channel];
      }
    },
  };
}
