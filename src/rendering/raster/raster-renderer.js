import { renderMandelbrot } from './mandelbrot.js';
import { createRasterWorker } from './raster-worker-assets.js';

export function createMandelbrotRenderer(present, onError) {
  let worker;
  let pending;
  let active;
  let nextId = 0;

  function finish(id, result) {
    if (active?.id !== id) return;
    const job = active;
    active = undefined;
    try {
      if (!result) throw new Error('Mandelbrot rendering failed');
      present(job, new ImageData(new Uint8ClampedArray(result), job.width, job.height));
      if (pending) send(pending);
    } catch (error) {
      pending = undefined;
      onError(error);
    }
  }

  function send(job) {
    active = job;
    pending = undefined;
    if (worker) {
      worker.postMessage(job);
    } else {
      renderMandelbrot(job, () => active === job).then(
        (result) => finish(job.id, result),
        () => finish(job.id),
      );
    }
  }

  try {
    worker = createRasterWorker();
    worker.onmessage = ({ data }) => finish(data.id, data.result);
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      worker = undefined;
      const latest = pending ?? active;
      if (latest) send(latest);
    };
  } catch {
    // Some embedded browsers disallow workers. Compute in short slices instead.
  }

  return {
    draw(job) {
      job.id = ++nextId;
      // Let DLA publish completed growth frames even if particle updates outpace rendering.
      if (active?.preview || (active?.name === 'dla' && job.name === 'dla')) pending = job;
      else send(job);
    },
    cancel() {
      active = pending = undefined;
      worker?.postMessage(null);
    },
    dispose() {
      active = pending = undefined;
      worker?.terminate();
    },
  };
}
