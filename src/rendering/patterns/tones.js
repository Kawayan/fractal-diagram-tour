import { linearCycleRamp, rampSize } from '../color-ramp.js';

// The colors of the screen patterns, as a table of linear-light RGBA with two rows. Both run from
// black to a near-white: row 0 through the hues of the rising half of a palette's cyclic gradient,
// row 1 through those of the falling half. A column stands for one OKLab lightness, so a pattern
// chooses light and shade and gets the same tonal structure from every palette.
const toneCount = 256; // As in tone() in common.js

const branchSize = 256; // Samples of each half of the gradient.
const glint = 0.88; // From this lightness on, both rows turn toward the same near-white.

const lightnessOf = ([r, g, b]) => 0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  + 0.7936177850 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  - 0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

const tables = new WeakMap();

export function toneTable(palette) {
  if (!tables.has(palette)) tables.set(palette, { width: toneCount, height: 2, data: toneColors(palette) });
  return tables.get(palette);
}

function toneColors(palette) {
  const gradient = linearCycleRamp(palette);
  const colorAt = (position) => {
    const index = 3 * (Math.round(position * rampSize) % rampSize);
    return [gradient[index], gradient[index + 1], gradient[index + 2]];
  };
  const ink = Array.from(gradient.subarray(3 * rampSize, 3 * rampSize + 3));
  const nearWhite = colorAt(palette.peak).map((channel) => 0.35 * channel + 0.65);
  const table = new Float32Array(8 * toneCount);
  for (const [row, end] of [0, 1].entries()) {
    const branch = Array.from({ length: branchSize + 1 }, (_, index) => colorAt(end + (palette.peak - end) * index / branchSize));
    const colors = [[0, 0, 0], ink, ...branch.filter((color) => lightnessOf(color) < glint), nearWhite];
    // Lightness never falls along the way, and reaches 1 at the near-white.
    let last = 0;
    const lightness = colors.map((color, index) => (last = index === colors.length - 1 ? 1 : Math.max(last, lightnessOf(color))));
    let next = 1;
    for (let column = 0; column < toneCount; column++) {
      const target = column / (toneCount - 1);
      while (next < colors.length - 1 && lightness[next] < target) next++;
      const from = colors[next - 1], to = colors[next];
      // Light grows with the cube of lightness.
      const low = lightness[next - 1] ** 3, high = lightness[next] ** 3;
      const share = high > low ? Math.min(1, Math.max(0, (target ** 3 - low) / (high - low))) : 1;
      for (let channel = 0; channel < 3; channel++) {
        table[4 * (row * toneCount + column) + channel] = from[channel] + (to[channel] - from[channel]) * share;
      }
      table[4 * (row * toneCount + column) + 3] = 1;
    }
  }
  return table;
}
