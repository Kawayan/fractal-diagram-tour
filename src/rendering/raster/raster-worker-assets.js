export const mandelbrotWasmUrl = new URL('../../../native/mandelbrot.wasm', import.meta.url).href;

export function createRasterWorker() {
  return new Worker(new URL('./raster-worker.js', import.meta.url), { type: 'module' });
}
