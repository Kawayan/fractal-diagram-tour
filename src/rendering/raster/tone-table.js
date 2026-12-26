import { encodeLevels, encodeSize, linearCycleRamp, rampSize } from '../color-ramp.js';

// Colors for pictures in which brightness and hue carry two different quantities. The
// gradient of a palette climbs from the darkest to the lightest tone through one set of
// hues and comes back down through another. At every lightness between them the table mixes
// the two sides, so a second quantity can change the hue without changing the brightness.
export const toneCount = 1024;
export const hueCount = 33;

function toLab(red, green, blue) {
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

// The OKLab color of each lightness on one side of the gradient, from the ink to its peak.
// `direction` is 1 for the side before the peak and -1 for the side after it.
function flank(ramp, ink, peak, direction) {
  const at = (index) => toLab(ramp[3 * index], ramp[3 * index + 1], ramp[3 * index + 2]);
  const top = at(peak)[0];
  let index = direction > 0 ? 0 : rampSize - 1;
  let below = ink, above = at(index);
  return Array.from({ length: toneCount }, (_, tone) => {
    const lightness = ink[0] + (top - ink[0]) * tone / (toneCount - 1);
    while (above[0] < lightness && index !== peak) {
      below = above;
      index += direction;
      above = at(index);
    }
    const part = above[0] > below[0] ? Math.min(1, (lightness - below[0]) / (above[0] - below[0])) : 1;
    return [lightness, below[1] + (above[1] - below[1]) * part, below[2] + (above[2] - below[2]) * part];
  });
}

const limited = (channel) => Math.max(0, Math.min(1, channel));

// The colors in linear light from 0 to 1, three floats for each of toneCount tones in
// hueCount rows. Tone 0 is the ink of the palette and the last one its lightest color.
function linearTable(palette) {
  const ramp = linearCycleRamp(palette);
  const peak = Math.round(palette.peak * rampSize);
  const ink = toLab(ramp[3 * rampSize], ramp[3 * rampSize + 1], ramp[3 * rampSize + 2]);
  const rising = flank(ramp, ink, peak, 1), falling = flank(ramp, ink, peak, -1);
  const table = new Float32Array(3 * toneCount * hueCount);
  for (let hue = 0, at = 0; hue < hueCount; hue++) {
    const mix = hue / (hueCount - 1);
    for (let tone = 0; tone < toneCount; tone++, at += 3) {
      const [lightness, fromA, fromB] = rising[tone], [, toA, toB] = falling[tone];
      const a = fromA + (toA - fromA) * mix, b = fromB + (toB - fromB) * mix;
      const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3;
      table[at] = limited(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
      table[at + 1] = limited(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
      table[at + 2] = limited(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
    }
  }
  return table;
}

let latest;
function tables(palette) {
  const key = `${palette.ink}:${palette.cycle.join()}`;
  if (latest?.key !== key) {
    const linear = linearTable(palette);
    latest = { key, linear, encoded: linear.map((channel) => encodeLevels[Math.round(channel * encodeSize)]) };
  }
  return latest;
}

export const linearToneTable = (palette) => tables(palette).linear;
// The same colors as sRGB levels from 0 to 255.
export const toneTable = (palette) => tables(palette).encoded;
