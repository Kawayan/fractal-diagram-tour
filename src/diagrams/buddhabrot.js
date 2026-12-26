import { batchSize } from '../rendering/raster/density-cells.js';
import { renderDensity } from '../rendering/raster/density.js';
import { allLight, brightness, buddhabrotMiddle, followOrbit, lightChart, longestOrbit, orbitX, orbitY, pick, tints } from './buddhabrot-orbits.js';
import { closeStream, findPlaces } from './buddhabrot-walks.js';
import { exhibitRandom } from './random.js';
import { timeSlicer } from './yield-task.js';

// The Buddhabrot adds up the orbits of z² + c for all c whose orbit escapes.
//
// For the whole figure the points c are taken at random, more often where their orbits give
// much light. A small part of the figure is only met by few orbits. There the points c are
// taken by the Metropolis algorithm: from one with an orbit through the picture, a small
// change leads to many others.

// The figure lies with the real axis upright and its two mirrored halves side by side.
function frameOf({ left, top, step }, width, height, upright) {
  return {
    pace: 1 / step, rowPace: (upright ? 1 : -1) / step, firstColumn: -left / step,
    firstRow: (upright ? top - 2 * buddhabrotMiddle : top) / step, width, height,
  };
}

// Orbits from all over the figure. Neighboring points of an orbit tell much the same, so only
// one in `stride` is drawn, which leaves time for more orbits.
function wholeStream(chart, { pace, rowPace, firstColumn, firstRow }, stride, random) {
  const place = {}, columns = new Float32Array(longestOrbit), rows = new Float32Array(longestOrbit);
  let length = 0, at = 0, weight = 0, hue = 0;
  return (batch) => {
    let filled = 0, tries = 0;
    while (filled <= batchSize - 2) {
      if (at === length) {
        const density = pick(chart, place, random);
        const escape = followOrbit(place.x, place.y);
        tries++;
        weight = stride * brightness[escape] / density;
        hue = tints[escape];
        at = length = 0;
        if (weight) for (let n = random() * stride | 0; n < escape; n += stride, length++) {
          columns[length] = pace * orbitY[n];
          rows[length] = firstRow + rowPace * orbitX[n];
        }
      }
      for (; at < length && filled <= batchSize - 2; at++, filled += 2) {
        batch.columns[filled] = firstColumn + columns[at];
        batch.columns[filled + 1] = firstColumn - columns[at];
        batch.rows[filled] = batch.rows[filled + 1] = rows[at];
        batch.hues[filled] = batch.hues[filled + 1] = hue;
        batch.weights[filled] = batch.weights[filled + 1] = weight;
      }
    }
    batch.count = filled;
    return tries * 2 * allLight;
  };
}

// Views lower than this are drawn by the Metropolis algorithm.
const closeView = 0.5;

// Streams of points of the figure in a view. The brightness of a close view is an estimate, and
// every part of a picture makes its own, so that their sum is more exact than each of them.
export async function buddhabrotPoints(viewport, width, height, upright, { quick = false, part = 0, pause }) {
  const chart = await lightChart(), framed = (view) => frameOf(view, width, height, upright), frame = framed(viewport);
  const places = viewport.step * height < closeView
    ? await findPlaces(chart, viewport, width, height, framed, quick ? 1500 : 6000, 8111 + part, pause) : undefined;
  if (!(await pause())) return;
  return (stream) => (places ? closeStream(chart, frame, places, stream) : wholeStream(chart, frame, quick ? 8 : 4, exhibitRandom(9000 + stream)));
}

// Densities per unit of area at the usual exposure. The figure covers about 6 units.
const visible = 0.65 / 6, white = 10 / 6;
const usualSamples = 48000;

export async function renderBuddhabrot(job, viewport, isCurrent, emit, gather) {
  const { options: { samples, upright }, pass, part, width, height } = job;
  const createStream = await buddhabrotPoints(viewport, width, height, upright, { quick: pass === 0, part, pause: timeSlicer(isCurrent, 8) });
  if (!createStream) return;
  const light = (samples / usualSamples) ** 0.8;
  return renderDensity(job, viewport, {
    createStream,
    points: pass === 0 ? 5e5 : 400 * width * height,
    exposure: { floor: visible / light, white: white / light, growth: 0.12, cell: 0.001, glow: 0.4, clumping: 2.5 },
  }, isCurrent, emit, gather);
}
