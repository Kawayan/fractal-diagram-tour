import { timeSlicer } from '../../diagrams/yield-task.js';
import { createEscapePaint } from './escape-shading.js';
import { renderPixels } from './pixel-sampler.js';
import { dense, escaped, inside } from './point-orbits.js';
import { preparePicture } from './quadratic-picture.js';

// Points passed on at once. The kernel follows many of them at the same time, and is faster
// the more it can choose from.
const batchSize = 4096;

// The bands and passes of a picture share its preparation.
const latest = { key: undefined, picture: undefined, kernel: undefined };

const describe = ({ name, options, view, scale, width, height }) =>
  [name, name === 'julia' ? `${options.x},${options.y},${options.level}` : '', view.x, view.y, view.level, scale, width, height].join();

async function findPicture(job, isCurrent, kernel) {
  const key = describe(job);
  if (latest.key === key && latest.kernel === kernel) return latest.picture;
  latest.key = undefined;
  const picture = await preparePicture(job, timeSlicer(isCurrent, 8), kernel);
  if (picture) Object.assign(latest, { key, picture, kernel });
  return picture;
}

async function render(job, isCurrent, kernel) {
  const picture = await findPicture(job, isCurrent, kernel);
  if (!picture) return;
  const { follow, describeInside, limit, settles } = picture, julia = job.name === 'julia';
  // The colors go with the size of the view, not with that of the part of it to draw.
  const viewHeight = job.viewHeight ?? job.height;
  const paint = createEscapePaint(job.palette, { scale: job.scale * viewHeight / job.height, height: viewHeight, level: job.view.level, dot: job.dot });
  let fates = new Uint8Array(0), values = new Float64Array(0);
  function evaluate(columns, rows, start, end, light) {
    if (end - start > fates.length) {
      fates = new Uint8Array(end - start);
      values = new Float64Array(4 * fates.length);
    }
    follow(columns, rows, start, end, fates, values);
    for (let index = start, at = 0; index < end; index++, at += 4) {
      const fate = fates[index - start];
      if (fate === escaped) paint.outside(light, index, values[at], values[at + 1], values[at + 2]);
      else if (fate === dense) paint.crowded(light, index, values[at]);
      else if (julia && (fate === inside || settles)) {
        if (!describeInside?.(values, at, columns[index], rows[index])) values.fill(0, at, at + 4);
        paint.inside(light, index, values[at], values[at + 1], values[at + 2], values[at + 3]);
      } else if (fate === inside) paint.inside(light, index, values[at], values[at + 1], values[at + 2], values[at + 3]);
      else paint.crowded(light, index, limit);
    }
  }
  return renderPixels(job, evaluate, isCurrent, { batchSize });
}

// Renders the Mandelbrot set or a Julia set of z² + c, with the WebAssembly kernel if there
// is one. Should that fail, onKernelError() is told, and JavaScript takes over.
export async function renderQuadratic(job, isCurrent, kernel, onKernelError = () => {}) {
  if (kernel) {
    try {
      return await render(job, isCurrent, kernel);
    } catch (error) {
      latest.key = undefined;
      onKernelError(error);
    }
  }
  return render(job, isCurrent);
}
