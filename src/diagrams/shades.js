import { cycleRamp, linearCycleRamp, rampSize, rgb, toOklab } from '../rendering/color-ramp.js';

// Colors chosen by lightness on either side of a palette's cyclic gradient. The gradient
// climbs from dark to its lightest tone through one family of hues and falls back through
// another, so two sets of shapes can share a lightness and still be told apart by hue.
// Tones darker than the whole gradient lead on to the ink of the palette.
// rising(l) and falling(l) take an OKLab lightness from 0 to 1 and give a CSS color, or
// one with the opacity given second.
const steps = 256;
const cache = new WeakMap();

// How much of the ink a tone takes that is darker than the darkest one of the gradient.
function inkShare(value, darkest, ink) {
  return Math.max(0, Math.min(1, (darkest - value) / (darkest - toOklab(ink)[0])));
}

function lightnessTable(colors, lightness, from, to, ink) {
  const step = Math.sign(to - from), table = [];
  let at = from;
  for (let index = 0; index <= steps; index++) {
    while (at !== to && lightness[at] < index / steps) at += step;
    const share = inkShare(index / steps, lightness[from], ink);
    table.push(Array.from(colors[at], (value, channel) => Math.round(value + (rgb(ink)[channel] - value) * share)));
  }
  return table;
}

export function shadesOf(palette) {
  let shades = cache.get(palette);
  if (shades) return shades;
  const bytes = new Uint8Array(cycleRamp(palette).buffer);
  // Every eighth color is close enough to its neighbors.
  const colors = Array.from({ length: rampSize / 8 }, (_, index) => bytes.subarray(32 * index, 32 * index + 3));
  const lightness = colors.map(([red, green, blue]) => toOklab(red << 16 | green << 8 | blue)[0]);
  const peak = Math.round(palette.peak * colors.length);
  const css = ([red, green, blue], alpha) =>
    alpha === undefined ? `rgb(${red} ${green} ${blue})` : `rgb(${red} ${green} ${blue} / ${alpha})`;
  const rising = lightnessTable(colors, lightness, 0, peak, palette.ink), falling = lightnessTable(colors, lightness, colors.length - 1, peak, palette.ink);
  const at = (value) => Math.round(steps * Math.max(0, Math.min(1, value)));
  shades = {
    rising: (value, alpha) => css(rising[at(value)], alpha),
    falling: (value, alpha) => css(falling[at(value)], alpha),
    // From the rising hues at 0 to the falling ones at 1.
    blend: (value, amount, alpha) => css(rising[at(value)].map((from, channel) =>
      Math.round(from + (falling[at(value)][channel] - from) * amount)), alpha),
    ink: (alpha) => css(rgb(palette.ink), alpha),
  };
  cache.set(palette, shades);
  return shades;
}

// The same colors for figures computed per pixel: { rising, falling, ink } in linear light,
// three floats per entry, where entry i has the lightness i / lightSteps.
export const lightSteps = 1024;
const linearCache = new WeakMap();

export function linearShadesOf(palette) {
  let shades = linearCache.get(palette);
  if (shades) return shades;
  const ramp = linearCycleRamp(palette);
  const lightness = new Float32Array(rampSize);
  const words = new Uint8Array(cycleRamp(palette).buffer);
  // The steps of the 8-bit colors would show, so only every 32nd is measured.
  for (let index = 0; index < rampSize; index += 32) {
    lightness[index] = toOklab(words[4 * index] << 16 | words[4 * index + 1] << 8 | words[4 * index + 2])[0];
  }
  const peak = 32 * Math.round(palette.peak * rampSize / 32), ink = ramp.subarray(3 * rampSize);
  function table(from, to) {
    const step = 32 * Math.sign(to - from), colors = new Float32Array(3 * (lightSteps + 1));
    let at = from;
    for (let index = 0; index <= lightSteps; index++) {
      const wanted = index / lightSteps;
      while (at + step !== to && lightness[at + step] < wanted) at += step;
      const share = Math.max(0, Math.min(1, (wanted - lightness[at]) / (lightness[at + step] - lightness[at])));
      const position = at + share * step, entry = Math.min(rampSize - 2, Math.floor(position)), rest = position - entry;
      const dark = inkShare(wanted, lightness[from], palette.ink);
      for (let channel = 0; channel < 3; channel++) {
        const color = ramp[3 * entry + channel] * (1 - rest) + ramp[3 * entry + 3 + channel] * rest;
        colors[3 * index + channel] = color * (1 - dark) + ink[channel] * dark;
      }
    }
    return colors;
  }
  shades = { rising: table(0, peak), falling: table(rampSize - 32, peak), ink };
  linearCache.set(palette, shades);
  return shades;
}
