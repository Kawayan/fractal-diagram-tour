import { linearCycleRamp } from '../rendering/color-ramp.js';
import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { createAdder, halfDirection, lightDirection } from '../rendering/raster/shading.js';
import {
  cell, contains, copyOf, density, depthAt, gridBottom, gridLeft, inverseImaginary, inverseReal, known, moveX, moveY,
  placeOf, prepareGrids, rimSize, rims, scaleImaginary, scaleReal, shifts, shrink, trail, turn, unsure,
} from './rauzy-copies.js';
import { smooth } from './smooth.js';

const middle = [0.3, 0.13]; // the center of the fractal
const reach = 4; // the distance from it at which its neighbors have faded away

// The regions differ in hue and brightness: 0 and 2 have colors from the rising part of the
// palette's gradient, 1 has them from the falling part.
const regionTones = [0.55, 0.6, 0.88];
// The mean of these steps over the copies is zero, as their areas are as 1/β, 1/β² and 1/β³.
const copyTones = [-0.6, 0.5, 1.1];

export function renderRauzy(job, { left, top, step }, isCurrent) {
  prepareGrids();
  const { peak } = job.palette, add = createAdder(linearCycleRamp(job.palette));

  // Copies below a few pixels are left out. Weights bring in the next smaller ones gradually
  // and let those go that have grown much larger than the picture.
  const dot = job.dot ?? 1, sizeOf = (level) => 1.7 * shrink ** level / (step * dot);
  const levels = Math.max(3, Math.ceil(Math.log(8 / sizeOf(0)) / Math.log(shrink))); // at most 100
  const deepest = levels + 6;
  const tones = new Float64Array(levels + 1), grooves = new Float64Array(levels + 1);
  const cosines = new Float64Array(levels + 1), sines = new Float64Array(levels + 1);
  const isWide = new Uint8Array(levels + 1); // whether pixels are finer than the grid
  for (let level = 0; level <= levels; level++) {
    const size = sizeOf(level), shown = smooth(Math.log2(size / 12) / 2) * (1 - smooth(Math.log2(size / 500) / 2));
    tones[level] = 0.06 * smooth(Math.log2(size / 8) / 2) * (1 - smooth(Math.log2(size / 2000) / 3));
    grooves[level] = 0.35 / 255 * shown;
    cosines[level] = 0.9 / 127 * shown * Math.cos(level * turn);
    sines[level] = 0.9 / 127 * shown * Math.sin(level * turn);
    isWide[level] = Number(size * dot > 1.7 / (2 * cell));
  }

  // Writes the slopes of the rim and the groove of a copy at a point between those of the grid.
  const rim = new Float64Array(3);
  function interpolate(x, y) {
    const u = (x - gridLeft) * density / 2 - 0.5, v = (y - gridBottom) * density / 2 - 0.5;
    const column = Math.max(0, Math.min(rimSize - 2, Math.floor(u))), row = Math.max(0, Math.min(rimSize - 2, Math.floor(v)));
    const corner = row * rimSize + column, right = u - column, up = v - row;
    const a = rims[corner], b = rims[corner + 1], c = rims[corner + rimSize], d = rims[corner + rimSize + 1];
    const wa = (1 - right) * (1 - up), wb = right * (1 - up), wc = (1 - right) * up, wd = right * up;
    rim[0] = (a << 24 >> 24) * wa + (b << 24 >> 24) * wb + (c << 24 >> 24) * wc + (d << 24 >> 24) * wd;
    rim[1] = (a << 16 >> 24) * wa + (b << 16 >> 24) * wb + (c << 16 >> 24) * wc + (d << 16 >> 24) * wd;
    rim[2] = (a >> 16 & 255) * wa + (b >> 16 & 255) * wb + (c >> 16 & 255) * wc + (d >> 16 & 255) * wd;
  }

  // Colors a point that contains() has found in a copy of R.
  function shade(light, at, x, y, { level: first, region, isCenter, tone }, dimming) {
    let level = first, slopeX = 0, slopeY = 0, open = 1;
    while (level <= levels) {
      if (grooves[level]) {
        let alongX, alongY, groove;
        if (isWide[level]) {
          interpolate(x, y);
          alongX = rim[0];
          alongY = rim[1];
          groove = rim[2];
        } else {
          const column = (x - gridLeft) * density / 2 | 0, row = (y - gridBottom) * density / 2 | 0;
          const packed = rims[row * rimSize + column];
          alongX = packed << 24 >> 24;
          alongY = packed << 16 >> 24;
          groove = packed >> 16;
        }
        slopeX += alongX * cosines[level] - alongY * sines[level];
        slopeY += alongX * sines[level] + alongY * cosines[level];
        open *= 1 - groove * grooves[level];
      }
      let copy = level < known ? trail[level] : placeOf(x, y) & 3;
      if (copy === unsure) copy = copyOf(x, y, level, deepest) % unsure;
      const scaledX = x * scaleReal[copy] - y * scaleImaginary[copy] + moveX[copy];
      y = x * scaleImaginary[copy] + y * scaleReal[copy] + moveY[copy];
      x = scaledX;
      tone += tones[level] * copyTones[copy];
      level += 1 + copy;
    }
    const scale = 1 / Math.sqrt(1 + slopeX * slopeX + slopeY * slopeY);
    const lit = Math.max(0, (lightDirection[2] - slopeX * lightDirection[0] - slopeY * lightDirection[1]) * scale);
    const shine = Math.max(0, (halfDirection[2] - slopeX * halfDirection[0] - slopeY * halfDirection[1]) * scale);
    const shine2 = shine * shine, shine8 = shine2 ** 2 * shine2 ** 2, shine32 = shine8 * shine8 * shine8 * shine8;
    // Shadows also move toward the darker colors of the gradient, which keeps them clean.
    const bright = Math.max(0, Math.min(1, tone * (0.7 + 0.5 * lit))) * (isCenter ? 1 : 0.58);
    const position = region === 1 ? 1 - (1 - peak) * bright : peak * bright;
    add(light, at, position, dimming * (0.4 + 0.9 * lit) * open);
    add(light, at, 0.95 * peak, 0.2 * dimming * dimming * shine32 * shine8 * open);
  }

  // The copies of R in sight: of the regions of the fractal and its neighbors or, where these
  // are much larger than the picture, of smaller ones. Each has a map w = z·scale + move from
  // a place in the picture, seen from its middle, to a place in R.
  const { width, height } = job;
  const centerX = left + width / 2 * step, centerY = top - height / 2 * step, radius = Math.hypot(width, height) / 2 * step;
  const pieces = [];
  function addPiece(piece) {
    const { real: r, imaginary: i, x, y, level } = piece, around = radius * Math.hypot(r, i);
    if (depthAt(x, y) < -around - 2 * cell) return;
    if (around > 0.15 || sizeOf(level) < 2000 || level >= levels) {
      pieces.push(piece);
      return;
    }
    for (let copy = 0; copy < 3; copy++) {
      addPiece({
        ...piece, level: level + 1 + copy, tone: piece.tone + tones[level] * copyTones[copy],
        real: r * scaleReal[copy] - i * scaleImaginary[copy], imaginary: r * scaleImaginary[copy] + i * scaleReal[copy],
        x: x * scaleReal[copy] - y * scaleImaginary[copy] + moveX[copy],
        y: x * scaleImaginary[copy] + y * scaleReal[copy] + moveY[copy],
      });
    }
  }
  const spread = Array.from({ length: 9 }, (_, i) => i - 4);
  const origins = spread.flatMap((i) => spread.map((j) => [i * shifts[0][0] + j * shifts[1][0], i * shifts[0][1] + j * shifts[1][1]]))
    .filter(([x, y]) => Math.hypot(x, y) < reach + 1).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [index, [shiftX, shiftY]] of origins.entries()) {
    let r = 1, i = 0, x = centerX - shiftX, y = centerY - shiftY;
    for (let region = 0; region < 3; region++) {
      addPiece({ level: region, region, isCenter: index === 0, tone: regionTones[region], real: r, imaginary: i, x, y });
      [r, i] = [r * inverseReal - i * inverseImaginary, r * inverseImaginary + i * inverseReal];
      [x, y] = [(x - 1) * inverseReal - y * inverseImaginary, (x - 1) * inverseImaginary + y * inverseReal];
    }
  }

  function evaluate(columns, rows, from, to, light) {
    light.fill(0, 3 * from, 3 * to);
    for (let index = from; index < to; index++) {
      const u = (columns[index] - width / 2) * step, v = (height / 2 - rows[index]) * step;
      const distance = Math.hypot(centerX + u - middle[0], centerY + v - middle[1]);
      if (distance > reach) {
        add(light, 3 * index, 1, 1);
        continue;
      }
      for (const piece of pieces) {
        const x = u * piece.real - v * piece.imaginary + piece.x, y = u * piece.imaginary + v * piece.real + piece.y;
        if (!contains(x, y, piece.level, deepest)) continue;
        const strength = piece.isCenter ? 1 : Math.exp(-Math.max(0, distance - 1.2) / 0.5);
        shade(light, 3 * index, x, y, piece, piece.isCenter ? 1 : 0.34 * strength);
        add(light, 3 * index, 1, 1 - strength);
        break;
      }
    }
  }

  return renderPixels(job, evaluate, isCurrent);
}
