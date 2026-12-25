import { decodeTable, encodeLevels, encodeSize, linearCycleRamp, rampSize } from './color-ramp.js';

// Colors of a palette in linear light, as [r, g, b] from 0 to 1, where mixing and shading
// behave like real light. For drawings on Canvas 2D that need more than single tones.

export const css = (color) =>
  `rgb(${color.map((value) => Math.round(encodeLevels[Math.round(Math.max(0, Math.min(1, value)) * encodeSize)])).join(' ')})`;
export const mix = (from, to, amount) => from.map((value, channel) => value + (to[channel] - value) * amount);
export const scaled = (color, amount) => color.map((value) => value * amount);
export const white = [1, 1, 1];

const fromHex = (hex) => [1, 3, 5].map((start) => decodeTable[parseInt(hex.slice(start, start + 2), 16)]);

// Lightness from 0 to 1 and colorfulness as the eye sees them (OKLab).
export function perceived([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    lightness: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    chroma: Math.hypot(1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s),
  };
}

// The colors of a palette:
//   at(position)          the cyclic gradient, in cycles
//   rising(lightness)     where the gradient first gets this light on its way up to the peak
//   falling(lightness)    where it gets darker than this again behind the peak
//   peak                  the position of the lightest color
//   background, edge      the backdrop in the middle and at the corners of the picture
function createMixer(palette) {
  const ramp = linearCycleRamp(palette), { peak, geometry } = palette;
  const at = (position) => {
    const entry = 3 * (Math.floor((position - Math.floor(position)) * rampSize) % rampSize);
    return [ramp[entry], ramp[entry + 1], ramp[entry + 2]];
  };
  const lightnessAt = (position) => perceived(at(position)).lightness;
  const step = 1 / 1024;
  return {
    at, peak, background: fromHex(geometry[0]), edge: fromHex(geometry[4]),
    rising(lightness) {
      let position = 0;
      while (position < peak && lightnessAt(position) < lightness) position += step;
      return Math.min(peak, position);
    },
    falling(lightness) {
      let position = peak;
      while (position < 1 - step && lightnessAt(position) > lightness) position += step;
      return position;
    },
  };
}

// Keeps what `build` makes of a palette, since the same few are asked for with every picture.
export function paletteCache(build) {
  const cache = new Map();
  return (palette) => {
    const key = `${palette.ink}:${palette.cycle.join()}`;
    if (!cache.has(key)) cache.set(key, build(createMixer(palette)));
    return cache.get(key);
  };
}
