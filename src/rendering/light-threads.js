// Threads of light on a canvas without WebGL. Every pixel adds up how much light the threads
// crossing it give, and of what tint, in linear light; the colors of a palette are applied
// when the sum is shown. Where many threads run close together the sum glows.

import { decodeTable, encodeLevels, encodeSize, rgb, toOklab } from './color-ramp.js';

// Pixels as [light, light × tint] pairs.
export const createLightField = (width, height) => ({ width, height, values: new Float32Array(2 * width * height) });

// How many numbers describe a point of a thread: x, y, reach, light and tint. The reach is the
// distance in pixels at which the thread has faded to nothing.
export const threadStride = 5;

// Adds the thread through points `first` to `last` of `points`. A thread is a chain of straight
// pieces. Flat ones are drawn column by column and steep ones row by row. Where a thread turns
// from one to the other, the ends of the pieces would not fit together and leave a dark notch,
// so pieces near the diagonal are drawn partly in both ways, in shares that change slowly.
export function addThread(field, points, first, last) {
  const { width, height } = field;
  for (let from = first * threadStride, end = last * threadStride; from < end; from += threadStride) {
    const to = from + threadStride;
    const x0 = points[from], y0 = points[from + 1], x1 = points[to], y1 = points[to + 1];
    const reach = (points[from + 2] + points[to + 2]) / 2;
    if (Math.max(x0, x1) < -reach || Math.min(x0, x1) > width + reach
      || Math.max(y0, y1) < -reach || Math.min(y0, y1) > height + reach) continue;
    const light = (points[from + 3] + points[to + 3]) / 2;
    const tint = (points[from + 4] + points[to + 4]) / 2;
    const across = Math.abs(x1 - x0), down = Math.abs(y1 - y0);
    // From 0 where the slope is below 3/4 to 1 where it is above 4/3.
    const steep = (down - 0.75 * across) / (0.25 * (across + down));
    if (steep < 1) addPiece(field, x0, y0, x1, y1, reach, steep > 0 ? light * (1 - steep) : light, tint, false);
    if (steep > 0) addPiece(field, y0, x0, y1, x1, reach, steep < 1 ? light * steep : light, tint, true);
  }
}

// Adds a straight piece from (start, side) to (stop, sideStop), where the first numbers count
// along the columns, or along the rows if it is steep. It covers exactly the columns between its
// ends, in fractions of a pixel, so the joints are neither brighter nor darker than the rest.
function addPiece({ width, height, values }, start, side, stop, sideStop, reach, light, tint, steep) {
  if (start > stop) {
    let swap = start; start = stop; stop = swap;
    swap = side; side = sideStop; sideStop = swap;
  }
  if (stop === start) return;
  const slope = (sideStop - side) / (stop - start);
  // Across a sloping thread the distance to its middle grows more slowly than along a column.
  const nearness = 1 / (reach * reach * (1 + slope * slope));
  const across = reach * Math.sqrt(1 + slope * slope);
  const along = steep ? 2 * width : 2, sideways = steep ? 2 : 2 * width;
  const lastSide = (steep ? width : height) - 1, tinted = light * tint;
  // Whole numbers are marked with | 0, which keeps the loops in fast integer arithmetic.
  let column = Math.floor(start) | 0;
  if (column < 0) column = 0;
  let lastColumn = (Math.ceil(stop) | 0) - 1;
  if (lastColumn >= (steep ? height : width)) lastColumn = (steep ? height : width) - 1;
  for (; column <= lastColumn; column++) {
    const left = start > column ? start : column, right = stop < column + 1 ? stop : column + 1;
    // Pixel n covers the numbers from n to n + 1, so its middle is at n + 0.5.
    const middle = side + ((left + right) / 2 - start) * slope - 0.5, share = right - left;
    let row = Math.ceil(middle - across) | 0, lastRow = Math.floor(middle + across) | 0;
    if (row < 0) row = 0;
    if (lastRow > lastSide) lastRow = lastSide;
    for (let index = (column * along + row * sideways) | 0; row <= lastRow; row++, index += sideways) {
      const distance = row - middle, fade = 1 - distance * distance * nearness;
      if (fade <= 0) continue;
      const amount = share * fade * fade;
      values[index] += amount * light;
      values[index + 1] += amount * tinted;
    }
  }
}

// Adds a point of light, shared among the four pixels around it. It must lie inside the field.
export function addPoint({ width, values }, x, y, light, tint) {
  const column = Math.floor(x - 0.5) | 0, row = Math.floor(y - 0.5) | 0;
  const right = x - 0.5 - column, below = y - 0.5 - row, index = 2 * (row * width + column) | 0, next = index + 2 * width;
  const a = light * (1 - right) * (1 - below), b = light * right * (1 - below), c = light * (1 - right) * below, d = light * right * below;
  values[index] += a;
  values[index + 1] += a * tint;
  values[index + 2] += b;
  values[index + 3] += b * tint;
  values[next] += c;
  values[next + 1] += c * tint;
  values[next + 2] += d;
  values[next + 3] += d * tint;
}

// Spreads the light of a field over the neighborhood. Three averages in a row, along the rows
// and then along the columns, are as good as a Gaussian blur.
export function blurLight({ width, height, values }, radius) {
  const line = new Float32Array(Math.max(width, height)), size = 2 * radius + 1;
  for (let pass = 0; pass < 6; pass++) {
    const down = pass > 2, length = down ? height : width, step = down ? 2 * width : 2;
    for (let start = 0; start < (down ? width : height); start++) {
      for (let channel = 0; channel < 2; channel++) {
        const first = start * (down ? 2 : 2 * width) + channel;
        for (let i = 0; i < length; i++) line[i] = values[first + i * step];
        let sum = 0;
        for (let i = 0; i < radius && i < length; i++) sum += line[i];
        for (let i = 0; i < length; i++) {
          if (i + radius < length) sum += line[i + radius];
          values[first + i * step] = sum / size;
          if (i >= radius) sum -= line[i - radius];
        }
      }
    }
  }
}

// A round glow, for the moving point at the head of a path.
export function addGlow({ width, height, values }, x, y, reach, light, tint) {
  const lastRow = Math.min(height - 1, Math.floor(y + reach)), lastColumn = Math.min(width - 1, Math.floor(x + reach));
  for (let row = Math.max(0, Math.ceil(y - reach)); row <= lastRow; row++) {
    for (let column = Math.max(0, Math.ceil(x - reach)); column <= lastColumn; column++) {
      const distance = ((column + 0.5 - x) ** 2 + (row + 0.5 - y) ** 2) / (reach * reach);
      if (distance >= 1) continue;
      const amount = light * (1 - distance) ** 3, index = 2 * (row * width + column);
      values[index] += amount;
      values[index + 1] += amount * tint;
    }
  }
}

const lightSteps = 1024, tintSteps = 64;
const tables = new WeakMap();
const linear = (hex) => rgb(Number.parseInt(hex.slice(1), 16)).map((byte) => decodeTable[byte]);

// The hues of the threads from slow to fast. Halfway between two opposite hues lies a gray, so
// a palette with such a pair is taken in the order that keeps the most color.
function threadHues([, low, mid, high]) {
  const chroma = (color) => Math.hypot(...toOklab(color).slice(1));
  const number = (hex) => Number.parseInt(hex.slice(1), 16);
  const between = (one, other) => {
    const mean = [16, 8, 0].reduce((sum, shift) => sum | (((one >> shift & 255) + (other >> shift & 255)) >> 1) << shift, 0);
    return chroma(mean) / Math.max(0.03, Math.min(chroma(one), chroma(other)));
  };
  const [a, b, c] = [low, mid, high].map(number);
  return between(b, c) < 0.9 && between(a, c) > between(b, c) ? [mid, low, high] : [low, mid, high];
}

// The colors of all amounts of light (of a in [0, ∞) at a / (1 + a)) and tints, as RGBA words.
function threadColors({ geometry }) {
  if (tables.has(geometry)) return tables.get(geometry);
  const background = linear(geometry[0]);
  const hues = threadHues(geometry).map((hex) => {
    const color = linear(hex);
    // Raises the dark hues of a palette part of the way, or they would never look like light.
    const raise = (0.85 / Math.max(...color)) ** 0.6;
    return color.map((channel) => channel * raise);
  });
  const words = new Uint32Array(lightSteps * tintSteps), bytes = new Uint8Array(words.buffer);
  for (let t = 0; t < tintSteps; t++) {
    const place = 2 * t / (tintSteps - 1), piece = Math.min(1, Math.floor(place));
    const hue = hues[piece].map((channel, i) => channel + (hues[piece + 1][i] - channel) * (place - piece));
    for (let l = 0; l < lightSteps; l++) {
      const light = l / (lightSteps - l);
      for (let channel = 0; channel < 3; channel++) {
        // Every channel saturates on its own: strong light turns white, as on film.
        const value = 1 - (1 - background[channel]) * Math.exp(-light * (hue[channel] + 0.02));
        bytes[4 * (t * lightSteps + l) + channel] = Math.round(encodeLevels[Math.round(value * encodeSize)]);
      }
      bytes[4 * (t * lightSteps + l) + 3] = 255;
    }
  }
  tables.set(geometry, words);
  return words;
}

// An 8 × 8 ordered pattern in [-0.5, 0.5) that hides the steps between dark levels.
const dither = Float32Array.from({ length: 64 }, (_, index) => {
  let value = 0;
  for (let bit = 0; bit < 3; bit++) {
    const x = index >> bit & 1, y = index >> (3 + bit) & 1;
    value += (2 * (x ^ y) + y) * 4 ** (2 - bit);
  }
  return value / 64 - 0.5;
});

// Writes the colors of a field into an ImageData of its size, within `box` (left, top, right,
// bottom); the rest becomes the background. `rows` limits the work to the rows from the first up
// to the second number. Two more fields can be added:
//   veil   a field of the same size, `veilShare` of it
//   halo   a field of 1 / `haloScale` of the size, spread out smoothly; it is one cell larger
//          than the picture on every side, so its cell 1 lies in the corner
export function developLight(image, { width, values }, palette, { box, rows = [0, Infinity], veil, veilShare = 0, halo, haloScale }) {
  const words = new Uint32Array(image.data.buffer), colors = threadColors(palette), background = colors[0];
  const left = box[0] | 0, top = Math.max(box[1], rows[0]) | 0, right = box[2] | 0, bottom = Math.min(box[3], rows[1]) | 0;
  words.fill(background, rows[0] * width, rows[1] * width);
  const more = veil ? veil.values : undefined;
  // The halo at the middle of each pixel column lies between two of its cells.
  const cells = new Int32Array(right), parts = new Float32Array(right), row = new Float32Array(2 * halo.width);
  for (let x = left; x < right; x++) {
    const place = (x + 0.5) / haloScale + 0.5;
    cells[x] = 2 * Math.floor(place);
    parts[x] = place - Math.floor(place);
  }
  for (let y = top; y < bottom; y++) {
    const place = (y + 0.5) / haloScale + 0.5, above = Math.floor(place), part = place - above;
    const from = 2 * halo.width * above, next = from + 2 * halo.width;
    for (let i = 0; i < row.length; i++) row[i] = halo.values[from + i] * (1 - part) + halo.values[next + i] * part;
    const pattern = (y & 7) << 3;
    for (let x = left, pixel = (y * width + left) | 0; x < right; x++, pixel++) {
      const index = 2 * pixel, cell = cells[x], across = parts[x];
      let light = values[index] + row[cell] + (row[cell + 2] - row[cell]) * across;
      let tinted = values[index + 1] + row[cell + 1] + (row[cell + 3] - row[cell + 1]) * across;
      if (more !== undefined) {
        light += veilShare * more[index];
        tinted += veilShare * more[index + 1];
      }
      if (light < 0.002) continue;
      const tint = tinted / light * (tintSteps - 1) + 0.5 | 0;
      light += dither[pattern | x & 7] * (0.003 + 0.012 * light);
      words[pixel] = colors[(tint * lightSteps + (lightSteps - lightSteps / (1 + light) | 0)) | 0];
    }
  }
}
