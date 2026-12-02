import { deepMandelbrotLevel, renderMandelbrot } from './mandelbrot.js';
import { mandelbrotWasmUrl } from './raster-worker-assets.js';

let current;
let ready;
let kernel;
self.onmessage = async ({ data: job }) => {
  current = job;
  if (!job) return;
  try {
    if ((!job.name || job.name === 'mandelbrot') && job.view.level < deepMandelbrotLevel && typeof WebAssembly !== 'undefined') {
      ready ??= fetch(mandelbrotWasmUrl).then((response) => {
        if (!response.ok) throw new Error('WebAssembly unavailable');
        return response.arrayBuffer();
      }).then((bytes) => WebAssembly.instantiate(bytes)).then(({ instance }) => {
        kernel = instance.exports;
      }).catch(() => {});
      if (!kernel && !job.preview) {
        await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, 24))]);
        if (current !== job) return;
      }
    }
    const result = await renderMandelbrot(job, () => current === job, kernel, () => {
      kernel = undefined;
    });
    if (result && current === job) self.postMessage({ id: job.id, result }, [result]);
  } catch {
    if (current === job) self.postMessage({ id: job.id });
  }
};
