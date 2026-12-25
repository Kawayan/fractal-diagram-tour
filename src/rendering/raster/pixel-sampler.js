import { timeSlicer } from '../../diagrams/yield-task.js';
import { decodeTable } from '../color-ramp.js';

// The points computed between two checks whether the picture is still wanted take about this
// long, in ms, and are not fewer than this, unless the caller allows only fewer.
const batchTime = 6, smallestBatch = 128;

// Neighbors that differ by more than this, summed over the three channels, get more samples:
// first a few, and then twice as many as before while the estimated error of their mean, in
// levels of brightness, is larger than the one allowed.
const contrastLimit = 30;
const stages = [5, 12, 24];
const errorLimit = 5;
// Where a further sample differs from the first one by more than this share of the range of
// brightness, detail has slipped through between the first samples. It may go on in the
// pixels around, so they get more samples, too.
const surprise = 0.12;
// Rows refined at a time.
const slabRows = 32;

// Offsets from the pixel center that cover the pixel evenly, however many are used.
const sampleOffset = (index, ratio) => (0.5 + index * ratio) % 1 - 0.5;

// The sRGB level, from 0 to 255 and not rounded, for the square root of linear light. By the
// square root the entries are close together where the eye sees the smallest steps.
const levelSize = 4096;
const levels = Float32Array.from({ length: levelSize + 1 }, (_, index) => {
  const light = (index / levelSize) ** 2;
  return 255 * (light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055);
});
const levelOf = (light) => levels[Math.sqrt(light < 1 ? light : 1) * levelSize + 0.5 | 0];

// Writes one color as sRGB bytes. Noise below one level hides the steps of dark gradients.
// It leaves a margin around whole levels, so that an even area in a palette color stays even.
function encode(bytes, index, red, green, blue, column, row) {
  const grain = 0.06711056 * column + 0.00583715 * row;
  const spread = 52.9829189 * (grain - Math.floor(grain));
  const noise = 0.03 + 0.94 * (spread - Math.floor(spread));
  bytes[index] = levelOf(red) + noise;
  bytes[index + 1] = levelOf(green) + noise;
  bytes[index + 2] = levelOf(blue) + noise;
  bytes[index + 3] = 255;
}

// The latest picture's rows with one sample per pixel, for refining them in this worker.
const finished = { picture: undefined, rows: new Map() };

// Computes the rows of a picture whose pixels do not depend on each other.
//
// evaluate(columns, rows, start, end, light) writes the colors of the points from start to
// end into light, as RGB in linear light from 0 to 1. Points are in pixels from the first
// sample of the picture, and may lie between pixels or outside the picture. It gets up to
// `batchSize` points at once.
//
// Pass 0 and 1 take one sample at each pixel center. Pass 2 adds samples where neighboring
// pixels differ. Returns the RGBA pixels of the rows, or nothing once isCurrent() is false.
export async function renderPixels(job, evaluate, isCurrent, { batchSize = smallestBatch } = {}) {
  const { width, height, rows: [from, to] = [0, height], pass = 1, picture } = job;
  const sampler = createSampler(evaluate, timeSlicer(isCurrent, 8), batchSize);
  if (pass < 2) {
    const bytes = await sampler.centers(width, from, to);
    if (!bytes) return;
    if (picture !== undefined && pass === 1) {
      if (finished.picture !== picture) {
        finished.picture = picture;
        finished.rows.clear();
      }
      finished.rows.set(from, bytes.slice());
    }
    return bytes.buffer;
  }

  // One row above and below shows the contrast at the edges of the band.
  const rowBytes = 4 * width;
  const kept = finished.picture === picture ? finished.rows.get(from) : undefined;
  finished.rows.delete(from);
  const own = kept?.length === rowBytes * (to - from) ? kept : await sampler.centers(width, from, to);
  const above = own && await sampler.centers(width, Math.max(0, from - 1), Math.max(0, from - 1) + 1);
  const below = above && await sampler.centers(width, Math.min(height - 1, to), Math.min(height - 1, to) + 1);
  if (!below) return;
  const base = new Uint8Array(rowBytes * (to - from + 2));
  base.set(above);
  base.set(own, rowBytes);
  base.set(below, rowBytes * (to - from + 1));
  for (let row = from; row < to; row += slabRows) {
    const last = Math.min(to, row + slabRows);
    const source = base.subarray(rowBytes * (row - from), rowBytes * (last - from + 2));
    if (!(await refine(sampler, source, own.subarray(rowBytes * (row - from), rowBytes * (last - from)), width, row, last))) return;
  }
  return own.buffer;
}

// Evaluates points in batches that take a few milliseconds each.
function createSampler(evaluate, pause, most) {
  const columns = new Float64Array(most), rows = new Float64Array(most), light = new Float32Array(3 * most);
  let size = Math.min(most, 1024);

  // place(start, count, columns, rows) writes the points of a batch, and take(start, count,
  // light) reads their colors. Returns whether the picture is still wanted.
  async function sample(total, place, take) {
    for (let start = 0; start < total;) {
      const count = Math.min(size, total - start), begun = performance.now();
      place(start, count, columns, rows);
      evaluate(columns, rows, 0, count, light);
      take(start, count, light);
      start += count;
      const time = performance.now() - begun;
      if (time > 1.5 * batchTime) size = Math.max(Math.min(most, smallestBatch), size >> 1);
      else if (time < batchTime / 2 && count === size) size = Math.min(most, 2 * size);
      if (!(await pause())) return false;
    }
    return true;
  }

  // The RGBA pixels of some rows, with one sample at each pixel center.
  async function centers(width, from, to) {
    const bytes = new Uint8Array(4 * width * (to - from));
    const wanted = await sample(width * (to - from), (start, count, columns, rows) => {
      let column = start % width, row = from + Math.floor(start / width);
      for (let index = 0; index < count; index++) {
        columns[index] = column;
        rows[index] = row;
        if (++column === width) [column, row] = [0, row + 1];
      }
    }, (start, count, light) => {
      let column = start % width, row = from + Math.floor(start / width);
      for (let index = 0; index < count; index++) {
        encode(bytes, 4 * (start + index), light[3 * index], light[3 * index + 1], light[3 * index + 2], column, row);
        if (++column === width) [column, row] = [0, row + 1];
      }
    });
    return wanted ? bytes : undefined;
  }

  return { sample, centers };
}

const brightness = (red, green, blue) => Math.sqrt(Math.max(0, 0.3 * red + 0.6 * green + 0.1 * blue));

// Writes means of more samples into `bytes`, the rows from..to of a picture, where neighbors
// in `base` differ, which has a row more above and below. Returns whether the picture is still
// wanted.
async function refine(sampler, base, bytes, width, from, to) {
  const total = width * (to - from);
  const taken = new Uint8Array(total), marked = new Uint8Array(total);
  // Sums of the three channels, of the brightness and of its square.
  const sums = new Float32Array(5 * total);

  // The pixels among those marked that have only their first sample.
  function gather() {
    const pixels = [];
    for (let pixel = 0; pixel < total; pixel++) {
      if (!marked[pixel] || taken[pixel]) continue;
      taken[pixel] = 1;
      pixels.push(pixel);
      const at = 4 * (pixel + width), sum = 5 * pixel;
      const red = decodeTable[base[at]], green = decodeTable[base[at + 1]], blue = decodeTable[base[at + 2]];
      const bright = brightness(red, green, blue);
      sums[sum] = red;
      sums[sum + 1] = green;
      sums[sum + 2] = blue;
      sums[sum + 3] = bright;
      sums[sum + 4] = bright * bright;
    }
    return pixels;
  }

  // Brings some pixels from `first` to `last` samples.
  async function add(pixels, first, last) {
    const share = last - first;
    const wanted = await sampler.sample(pixels.length * share, (start, count, columns, rows) => {
      for (let index = 0; index < count; index++) {
        const point = start + index, pixel = pixels[Math.floor(point / share)], sample = first + point % share;
        columns[index] = pixel % width + sampleOffset(sample, 0.7548776662466927);
        rows[index] = from + Math.floor(pixel / width) + sampleOffset(sample, 0.5698402909980532);
      }
    }, (start, count, light) => {
      for (let index = 0; index < count; index++) {
        const pixel = pixels[Math.floor((start + index) / share)], sum = 5 * pixel;
        const red = light[3 * index], green = light[3 * index + 1], blue = light[3 * index + 2];
        const bright = brightness(red, green, blue);
        if (first === 1 && Math.abs(bright - sums[sum + 3] / taken[pixel]) > surprise) marked[pixel] = 2;
        sums[sum] += red;
        sums[sum + 1] += green;
        sums[sum + 2] += blue;
        sums[sum + 3] += bright;
        sums[sum + 4] += bright * bright;
        taken[pixel]++;
      }
    });
    return wanted;
  }

  // The pixels with `samples` samples whose mean may still be wrong. Few samples can agree by
  // chance, so the pixels around have a say, too. Samples spread evenly have an error that
  // falls faster than that of random ones.
  const deviations = new Float32Array(total);
  function findRough(pixels, samples) {
    for (const pixel of pixels) {
      const mean = sums[5 * pixel + 3] / samples;
      deviations[pixel] = Math.sqrt(Math.max(0, sums[5 * pixel + 4] / samples - mean * mean));
    }
    const largest = errorLimit / 255 * samples ** 0.7;
    return pixels.filter((pixel) => {
      if (deviations[pixel] > largest) return true;
      if (pixel < width || pixel >= total - width) return false;
      let around = 0;
      for (let at = pixel - width; at <= pixel + width; at += width) around += deviations[at - 1] + deviations[at] + deviations[at + 1];
      return around > 9 * largest;
    });
  }

  const rowBytes = 4 * width;
  const contrast = (a, b) => Math.abs(base[a] - base[b]) + Math.abs(base[a + 1] - base[b + 1]) + Math.abs(base[a + 2] - base[b + 2]);
  for (let pixel = 0, at = rowBytes; pixel < total; pixel++, at += 4) {
    const column = pixel % width, left = column ? at - 4 : at, right = column < width - 1 ? at + 4 : at;
    if (contrast(at, left) > contrastLimit || contrast(at, right) > contrastLimit
      || contrast(at, at - rowBytes) > contrastLimit || contrast(at, at + rowBytes) > contrastLimit
      || contrast(at, left - rowBytes) > contrastLimit || contrast(at, right + rowBytes) > contrastLimit) marked[pixel] = 1;
  }
  let refined = [];
  for (let pixels = gather(); pixels.length; pixels = gather()) {
    if (!(await add(pixels, 1, stages[0]))) return false;
    refined = refined.concat(pixels);
    for (const pixel of pixels) {
      if (marked[pixel] < 2) continue;
      const column = pixel % width;
      for (let y = pixel >= width ? -width : 0; y <= (pixel < total - width ? width : 0); y += width) {
        for (let x = column ? -1 : 0; x <= (column < width - 1 ? 1 : 0); x++) marked[pixel + x + y] ||= 1;
      }
    }
  }
  refined.sort((a, b) => a - b);
  for (let stage = 1, rough = refined; stage < stages.length; stage++) {
    rough = findRough(rough, stages[stage - 1]);
    if (!(await add(rough, stages[stage - 1], stages[stage]))) return false;
  }
  for (const pixel of refined) {
    const samples = taken[pixel], sum = 5 * pixel;
    encode(bytes, 4 * pixel, sums[sum] / samples, sums[sum + 1] / samples, sums[sum + 2] / samples, pixel % width, from + Math.floor(pixel / width));
  }
  return true;
}
