import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { toViewFixed } from '../src/view/classic-view.js';
import { renderMandelbrot } from '../src/rendering/raster/mandelbrot.js';
import { palettes } from '../src/rendering/palettes.js';

test('the Rust kernel and JavaScript fallback render the same refined view', async () => {
  const bytes = await readFile(new URL('../native/mandelbrot.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(bytes);
  const native = instance.exports;
  let calls = 0;
  const kernel = {
    ...native,
    mandelbrot_rows(...args) {
      calls++;
      native.mandelbrot_rows(...args);
    },
  };
  const view = {
    x: toViewFixed(-0.74331) << 10n,
    y: toViewFixed(0.13118) << 10n,
    level: 10n,
    phase: 0.5,
  };
  const job = { view, scale: 3.45 * 2 ** -view.phase, palette: palettes[7].escape, width: 81, height: 59, preview: false };
  const isCurrent = () => true;
  const wasm = new Uint8Array(await renderMandelbrot(job, isCurrent, kernel));
  const javascript = new Uint8Array(await renderMandelbrot(job, isCurrent));
  assert(calls > 0, 'rendering used the native kernel');
  assert.equal(wasm.length, job.width * job.height * 4);
  assert.equal(javascript.length, wasm.length);
  let different = 0;
  for (let index = 0; index < wasm.length; index++) {
    if (Math.abs(wasm[index] - javascript[index]) > 1) different++;
  }
  assert(different < wasm.length * 0.001, `${different} channel values differed`);
});
