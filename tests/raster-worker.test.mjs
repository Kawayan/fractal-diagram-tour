import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { toViewFixed } from '../src/view/classic-view.js';
import { palettes } from '../src/rendering/palettes.js';

test('the module worker loads Wasm and returns transferable pixels for multiple raster exhibits', { timeout: 5000 }, async (t) => {
  const entry = new URL('../src/rendering/raster/raster-worker.js', import.meta.url).href;
  // Bridge the browser message and file-fetch APIs to the Node test worker.
  const bridge = `
    import { readFile } from 'node:fs/promises';
    import { parentPort } from 'node:worker_threads';
    let wasmUrl;
    globalThis.self = {
      postMessage(message, transfer) {
        parentPort.postMessage({ ...message, wasmUrl }, transfer);
      },
    };
    globalThis.fetch = async (url) => {
      wasmUrl = url;
      return new Response(await readFile(new URL(url)));
    };
    await import(${JSON.stringify(entry)});
    parentPort.on('message', (data) => self.onmessage({ data }));
  `;
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(bridge)}`));
  t.after(() => worker.terminate());

  const frame = {
    view: { x: toViewFixed(-0.58), y: 0n, level: 0n, phase: 0 },
    scale: 3.45, palette: palettes[7].escape, width: 40, height: 24, preview: false,
  };
  async function draw(job) {
    const message = once(worker, 'message');
    worker.postMessage({ ...frame, ...job });
    const [response] = await message;
    assert.equal(response.id, job.id);
    assert(response.result instanceof ArrayBuffer);
    assert.equal(response.result.byteLength, frame.width * frame.height * 4);
    return response;
  }

  const mandelbrot = await draw({ id: 1, name: 'mandelbrot' });
  assert.equal(mandelbrot.wasmUrl, new URL('../native/mandelbrot.wasm', import.meta.url).href);
  const automaton = await draw({ id: 2, name: 'automaton', options: { rule: 90 } });
  assert.notDeepEqual(new Uint8Array(mandelbrot.result), new Uint8Array(automaton.result));
});
