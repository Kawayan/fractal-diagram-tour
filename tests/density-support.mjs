// What the tests of the density figures share.
import assert from 'node:assert/strict';
import { diagrams, initialClassicView, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { createBatch } from '../src/rendering/raster/density-cells.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { toViewFixed } from '../src/view/classic-view.js';

export const always = async () => true;

export const near = (value, expected, tolerance, name) => assert(Math.abs(value / expected - 1) < tolerance, `${name}: ${value} instead of ${expected}`);

export function viewAt(x, y, zoom) {
  const level = BigInt(zoom);
  return { x: toViewFixed(x) << level, y: toViewFixed(y) << level, level, phase: 0 };
}

// Draws a picture in `parts` parts, which run in turn on this thread.
export async function render(job, parts = 1) {
  const { name, width = 64, height = 60 } = job;
  const picture = {
    view: initialClassicView(name), scale: diagrams[name].span, palette: palettes[0],
    width, height, dot: 1, pass: 1, rows: [0, height], picture: 1,
    ...job, options: { ...initialExhibitOptions(name), ...job.options },
  };
  const waiting = Array.from({ length: parts }, () => []), listeners = [];
  const gather = {
    send: (part) => (buffer) => {
      waiting[part].push(buffer);
      listeners.splice(0).forEach((wake) => wake());
    },
    async receive() {
      while (waiting.slice(1).some((queue) => !queue.length)) await new Promise((resolve) => listeners.push(resolve));
      return waiting.slice(1).map((queue) => queue.shift());
    },
  };
  const draw = (_, part) => renderRaster({ ...picture, part, parts }, () => true, { gather: { send: gather.send(part), receive: gather.receive } });
  const [pixels] = await Promise.all(waiting.map(draw));
  return new Uint8Array(pixels);
}

// The mean level of the colors.
export const brightness = (pixels) => pixels.reduce((sum, value, index) => (index % 4 === 3 ? sum : sum + value), 0) / (0.75 * pixels.length);

// How much the levels vary: their standard deviation, as a share of the highest level.
export function contrast(pixels) {
  const levels = Array.from({ length: pixels.length / 4 }, (_, i) => (pixels[4 * i] + pixels[4 * i + 1] + pixels[4 * i + 2]) / 765);
  const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  return Math.sqrt(levels.reduce((sum, level) => sum + (level - mean) ** 2, 0) / levels.length);
}

// The share of all light, or of all points with `count`, that falls into a square part of the
// world. createPoints(viewport, width, height) gives the streams of points.
export async function lightInside(createPoints, { x, y, size }, batches, { side = 200, count = false } = {}) {
  const viewport = { left: x - size / 2, top: y + size / 2, step: size / side };
  const createStream = await createPoints(viewport, side, side), batch = createBatch();
  let light = 0, total = 0;
  for (let stream = 0; stream < 4; stream++) {
    const next = createStream(stream);
    for (let k = 0; k < batches / 4; k++) {
      total += next(batch);
      for (let i = 0; i < batch.count; i++) {
        if (batch.columns[i] >= 0 && batch.columns[i] < side && batch.rows[i] >= 0 && batch.rows[i] < side) light += count ? 1 : batch.weights[i];
      }
    }
  }
  return light / total;
}
