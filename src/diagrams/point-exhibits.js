import { batchSize, margin } from '../rendering/raster/density-cells.js';
import { renderDensity } from '../rendering/raster/density.js';
import { fernGrowth, fernPoints } from './fern.js';
import { flameExposure, flamePoints } from './flame.js';
import { cloud, createOrbits, createStreaks, planarMaps, tinkerbellParameters } from './planar-maps.js';
import { timeSlicer } from './yield-task.js';

const exposures = {
  fern: { floor: 0.06, white: 2.4, growth: fernGrowth, cell: 2.85 / 900, glow: 0.12 },
  tinkerbell: { floor: 0.12, white: 45, growth: 0.6, cell: 2.5 / 900, glow: 0.7 },
};

// These maps spread their points over an area, so the exposure follows from its size. Their
// folds still get somewhat denser the closer they are seen.
function sheetExposure({ size, scale }) {
  const width = size * scale, area = width * width;
  return { floor: 0.25 / area, white: 20 / area, growth: 0.18, cell: width / 700 };
}

// A dim surface behind the Tinkerbell map. Its folds, inside the region from which every orbit
// comes to the attractor, show where the point will be after ten steps. Outside, where the
// orbits go away without end, it is lighter the longer that takes, up to a rim of light.
function tinkerbellBasin(startX, startY, to) {
  const { a, b, c, d } = tinkerbellParameters, farAway = 1e6, mostSteps = 48;
  let x = startX, y = startY, steps = 0, laterX = 0, laterY = 0;
  for (; steps < mostSteps && x * x + y * y < farAway; steps++) {
    const next = x * x - y * y + a * x + b * y;
    y = 2 * x * y + c * x + d * y;
    x = next;
    if (steps === 9) {
      laterX = x;
      laterY = y;
    }
  }
  if (steps === mostSteps) {
    to[0] = 0.11 + 0.11 * Math.sin(2.2 * laterX);
    to[1] = Math.max(0, Math.min(1, 0.4 + 0.3 * laterY));
  } else {
    const time = steps - Math.log2(Math.log(x * x + y * y) / Math.log(farAway));
    to[0] = 0.25 * (1 - Math.exp(-((time / 14) ** 2)));
    to[1] = 0.9;
  }
}

// Parts of a figure smaller than this fraction of it are drawn by streaks.
const streakZoom = 5;

// The form of a map is placed in the world so that its middle comes to rest at `place`.
function mapStream(name, { parameters, middle, size, scale, place }, { left, top, step }, width, height) {
  const across = scale / step;
  const columnOffset = (place[0] - scale * middle[0] - left) / step, rowOffset = (top - place[1] + scale * middle[1]) / step;
  if (step * Math.max(width, height) < scale * size / streakZoom) {
    const mapX = (column) => (column - columnOffset) / across, mapY = (row) => (rowOffset - row) / across;
    const box = [mapX(-margin), mapY(height + margin), mapX(width + margin), mapY(-margin)];
    return (stream) => {
      const next = createStreaks(name, batchSize, 1000 + stream, parameters, box, 1 / across);
      const x = new Float64Array(batchSize), y = new Float64Array(batchSize), before = new Float64Array(batchSize);
      return (batch) => {
        const { found, steps } = next(x, y, before);
        batch.count = found;
        batch.weights.fill(1 / cloud);
        for (let i = 0; i < found; i++) {
          batch.columns[i] = x[i] * across + columnOffset;
          batch.rows[i] = rowOffset - y[i] * across;
          batch.hues[i] = 0.5 + (before[i] - middle[0]) / size;
        }
        return steps;
      };
    };
  }
  return (stream) => {
    const advance = createOrbits(name, batchSize, 1000 + stream, parameters);
    return ({ columns, rows, hues }) => {
      const { x, y, before } = advance();
      for (let i = 0; i < batchSize; i++) {
        columns[i] = x[i] * across + columnOffset;
        rows[i] = rowOffset - y[i] * across;
        hues[i] = 0.5 + (before[i] - middle[0]) / size;
      }
      return batchSize;
    };
  };
}

export async function renderPointExhibit(job, viewport, isCurrent, emit, gather) {
  const { name, options, pass, width, height, viewHeight } = job, form = planarMaps[name]?.forms[options?.form ?? 0], preset = options?.preset ?? 0;
  const setup = { quick: pass === 0, viewHeight, pause: timeSlicer(isCurrent, 8) };
  const createStream = name === 'fern' ? await fernPoints(viewport, width, height, setup)
    : name === 'flame' ? await flamePoints(preset, viewport, width, height, setup) : mapStream(name, form, viewport, width, height);
  if (!createStream) return;
  return renderDensity(job, viewport, {
    createStream,
    points: pass === 0 ? 5e5 : 400 * width * height,
    exposure: exposures[name] ?? (name === 'flame' ? flameExposure(preset) : sheetExposure(form)),
    backdrop: name === 'tinkerbell' ? tinkerbellBasin : undefined,
  }, isCurrent, emit, gather);
}
