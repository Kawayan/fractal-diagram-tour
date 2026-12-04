import { measureRasterJob } from '../../diagrams/dla.js';
import { renderRaster } from './render-raster.js';
import { createRasterWorker } from './raster-worker-assets.js';

// Runs raster jobs in a worker, or in short slices on this thread where workers are not
// allowed. A job that arrives during a preview waits and replaces any other waiting job.
export function createRasterRenderer(present, onError) {
  let worker;
  let pending;
  let active;
  let nextId = 0;

  function finish(id, result, measures) {
    if (active?.id !== id) return;
    const job = active;
    active = undefined;
    try {
      if (!result) throw new Error('Raster rendering failed');
      present(job, new ImageData(new Uint8ClampedArray(result), job.width, job.height), measures);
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
      const isCurrent = () => active === job;
      renderRaster(job, isCurrent).then(async (result) => {
        const measures = result && await measureRasterJob(job, isCurrent);
        finish(job.id, result, measures);
      },
        () => finish(job.id),
      );
    }
  }

  try {
    worker = createRasterWorker();
    worker.onmessage = ({ data }) => finish(data.id, data.result, data.measures);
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
