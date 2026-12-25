import { createBasinPaint, createRimPaint } from './complex-paint.js';
import { createFoldedMap } from './folded-maps.js';
import { createMagnetMap } from './magnet-map.js';
import { createNewtonMap, createNovaMap } from './newton-maps.js';
import { createPhoenixMap } from './phoenix-map.js';
import { renderPixels } from './pixel-sampler.js';
import { createLambdaMap, createPowerMap } from './power-maps.js';
import { shallowViewport } from './viewport.js';

const folded = (name) => (options, settings) => createFoldedMap(name, settings);
const samplers = {
  ship: folded('ship'),
  tricorn: folded('tricorn'),
  celtic: folded('celtic'),
  buffalo: folded('buffalo'),
  multibrot: (options, settings) => createPowerMap(options?.power ?? 3, settings),
  lambda: (options, settings) => createLambdaMap(settings),
  phoenix: (options, settings) => createPhoenixMap(settings),
  newton: (options, settings) => createNewtonMap(options?.degree ?? 3, settings),
  nova: (options, settings) => createNovaMap(settings),
  magnet: (options, settings) => createMagnetMap(settings),
};

// Returns sample(x, y, point), which follows the orbit of a point of the plane and tells its
// fate, see orbit-point.js. `step` is the distance between two pixels.
export const samplerOf = (name, options, settings) => samplers[name](options, settings);

// The colors of the maps, see createRimPaint().
export const looks = {
  ship: { start: -0.03, closer: 0.055, near: 0.2, longer: 0.095, chaotic: true },
  multibrot: { start: -0.02, closer: 0.045, longer: 0.095 },
  tricorn: { start: -0.02, closer: 0.045, longer: 0.095 },
  phoenix: { start: -0.02, closer: 0.045, longer: 0.095 },
  celtic: { start: -0.03, closer: 0.055, near: 0.2, longer: 0.095, chaotic: true },
  buffalo: { start: -0.03, closer: 0.055, near: 0.2, longer: 0.095, chaotic: true },
  lambda: { start: -0.02, closer: 0.045, longer: 0.095 },
  nova: { start: -0.3, closer: 0.0375, longer: 0.12 },
  magnet: { start: -0.02, closer: 0.055, longer: 0.2, settled: -0.1 },
};

// Renders a map of the complex plane that colors each point by how fast its orbit escapes
// or converges.
export function renderComplexMap(job, isCurrent) {
  const { view, scale, palette, width, height, name, options } = job;
  const { left, top, step } = shallowViewport(view, scale, width, height);
  const sample = samplerOf(name, options, { step });
  const paint = name === 'newton' ? createBasinPaint(palette, { step: step * (job.dot ?? 1), count: options?.degree ?? 3 })
    : createRimPaint(palette, { step, dot: job.dot, height: (job.viewHeight ?? height) * step, look: looks[name] });
  const point = new Float64Array(8);
  const evaluate = (columns, rows, start, end, light) => {
    for (let index = start; index < end; index++) {
      paint(light, index, sample(left + columns[index] * step, top - rows[index] * step, point), point);
    }
  };
  return renderPixels(job, evaluate, isCurrent);
}
