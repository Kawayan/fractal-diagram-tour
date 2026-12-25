// Lookup tables made from the gradient stops of a palette. Colors are interpolated in
// OKLab, where equal steps look equally large, so gradients keep an even brightness and
// do not turn gray or muddy between two hues.

export const rgb = (color) => [color >> 16 & 255, color >> 8 & 255, color & 255];

const toLinear = (value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const fromLinear = (value) => value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;

export function toOklab(color) {
  const [r, g, b] = rgb(color).map((channel) => toLinear(channel / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

// The linear-light RGB of an OKLab color, clipped to the sRGB gamut.
function oklabToLinear([lightness, a, b]) {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map((channel) => Math.max(0, Math.min(1, channel)));
}

// The CSS color of an OKLab color.
export const fromOklab = (lab) => `#${oklabToLinear(lab)
  .map((channel) => Math.round(255 * fromLinear(channel)).toString(16).padStart(2, '0')).join('')}`;

// Monotone cubic (Fritsch–Butland) slopes: the curve through the stops never overshoots
// one, so the darkest and lightest tones stay those of the palette.
function stopSlopes(stops, cyclic) {
  const last = stops.length - 1;
  return stops.map(([position, lab], index) => {
    if (!cyclic && (index === 0 || index === last)) return [0, 0, 0];
    const [previousPosition, previous] = index ? stops[index - 1] : [stops[last - 1][0] - 1, stops[last - 1][1]];
    const [nextPosition, next] = index < last ? stops[index + 1] : [stops[1][0] + 1, stops[1][1]];
    const before = position - previousPosition, after = nextPosition - position;
    return lab.map((value, channel) => {
      const rise = (value - previous[channel]) / before, fall = (next[channel] - value) / after;
      if (rise * fall <= 0) return 0;
      return 3 * (before + after) / ((2 * after + before) / rise + (after + 2 * before) / fall);
    });
  });
}

function sampleGradient(colorStops, size, cyclic, write) {
  const stops = colorStops.map(([position, color]) => [position, toOklab(color)]);
  const slopes = stopSlopes(stops, cyclic);
  let segment = 0;
  for (let index = 0; index < size; index++) {
    // A cyclic table stops one step before the repeated color; a plain one includes both ends.
    const position = index / (cyclic ? size : size - 1);
    while (segment < stops.length - 2 && position >= stops[segment + 1][0]) segment++;
    const [start, from] = stops[segment], [end, to] = stops[segment + 1];
    const width = end - start;
    const t = (position - start) / width, t2 = t * t, t3 = t2 * t;
    write(index, oklabToLinear(from.map((value, channel) =>
      (2 * t3 - 3 * t2 + 1) * value + (3 * t2 - 2 * t3) * to[channel]
      + width * ((t3 - 2 * t2 + t) * slopes[segment][channel] + (t3 - t2) * slopes[segment + 1][channel]))));
  }
}

// The dark-to-light part of the cyclic gradient, stretched over [0, 1]. It starts at the ink.
function lightStops({ cycle, peak, ink }) {
  const stops = cycle.filter(([position]) => position <= peak).map(([position, color]) => [position / peak, color]);
  return [[0, ink], [stops[1][0] / 3, stops[0][1]], ...stops.slice(1)];
}

const encode = (channel) => Math.round(255 * fromLinear(channel));

function wordTable(stops, size, cyclic, extra) {
  const words = new Uint32Array(size + extra.length);
  // ImageData expects RGBA bytes, irrespective of the platform's byte order.
  const bytes = new Uint8Array(words.buffer);
  sampleGradient(stops, size, cyclic, (index, color) => bytes.set([...color.map(encode), 255], 4 * index));
  extra.forEach((color, index) => bytes.set([...rgb(color), 255], 4 * (size + index)));
  return words;
}

// The tables of the palette in use are asked for again with every job, so keep the latest.
const cache = new Map();
function cached(kind, palette, build) {
  const key = `${kind}:${palette.ink}:${palette.cycle.join()}`;
  let table = cache.get(key);
  if (!table) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value);
    cache.set(key, table = build());
  }
  return table;
}

export const rampSize = 4096;

// The cyclic gradient as RGBA words. The entry after the last one is the ink.
export const cycleRamp = (palette) => cached('cycle', palette, () => wordTable(palette.cycle, rampSize, true, [palette.ink]));

// The ramp from the ink to the lightest tone as RGBA words, for densities in [0, 1].
export const lightRamp = (palette) => cached('light', palette, () => wordTable(lightStops(palette), rampSize, false, []));

// The cyclic gradient in linear light, three floats per entry, for averaging samples and
// shading. The entry after the last one is the ink.
export const linearCycleRamp = (palette) => cached('linear', palette, () => {
  const table = new Float32Array(3 * (rampSize + 1));
  sampleGradient(palette.cycle, rampSize, true, (index, color) => table.set(color, 3 * index));
  table.set(rgb(palette.ink).map((channel) => toLinear(channel / 255)), 3 * rampSize);
  return table;
});

const cssTable = (words) => {
  const bytes = new Uint8Array(words.buffer);
  return Array.from({ length: 256 }, (_, index) => {
    const start = 4 * Math.round(index / 255 * (rampSize - 1));
    return `rgb(${bytes[start]} ${bytes[start + 1]} ${bytes[start + 2]})`;
  });
};

// The same gradients as functions that give a CSS color, for drawings on Canvas 2D: toneOf()
// takes a brightness in [0, 1] from the ink to the lightest tone, and hueOf() a position on
// the cyclic gradient in cycles.
export function toneOf(palette) {
  const table = cached('tones', palette, () => cssTable(lightRamp(palette)));
  return (brightness) => table[Math.max(0, Math.min(255, Math.round(255 * brightness)))];
}

export function hueOf(palette) {
  const table = cached('hues', palette, () => cssTable(cycleRamp(palette)));
  return (position) => table[Math.floor((position - Math.floor(position)) * 256)];
}

// Linear light in [0, 1], scaled to an index of this table, gives the sRGB level from 0 to
// 255. It is not rounded, so that dithering can hide the steps between dark levels.
export const encodeSize = 4096;
export const encodeLevels = Float32Array.from({ length: encodeSize + 1 }, (_, index) => 255 * fromLinear(index / encodeSize));

// The linear light of each sRGB byte.
export const decodeTable = Float32Array.from({ length: 256 }, (_, byte) => toLinear(byte / 255));
