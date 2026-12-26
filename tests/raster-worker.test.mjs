import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { toViewFixed } from '../src/view/classic-view.js';
import { palettes } from '../src/rendering/palettes.js';

test('the module worker shares the kernel, renders one job after the other and stops them', { timeout: 5000 }, async (t) => {
  const entry = new URL('../src/rendering/raster/raster-worker.js', import.meta.url).href;
  // Bridge the browser message and file-fetch APIs to the Node test worker.
  const bridge = `
    import { readFile } from 'node:fs/promises';
    import { parentPort } from 'node:worker_threads';
    let wasmUrl;
    console.error = () => {};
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
    scale: 3.45, palette: palettes[7], width: 40, height: 24, pass: 1,
  };
  const messages = [];
  let wake = () => {};
  worker.on('message', (message) => {
    messages.push(message);
    wake();
  });
  async function next(matches) {
    for (;;) {
      const index = messages.findIndex(matches);
      if (index >= 0) return messages.splice(index, 1)[0];
      await new Promise((resolve) => { wake = resolve; });
    }
  }
  async function draw(id, job) {
    worker.postMessage({ id, job: { ...frame, ...job } });
    const response = await next((message) => message.id === id && message.pixels);
    assert(response.pixels instanceof ArrayBuffer);
    assert.equal(response.final, true);
    assert.equal(response.pixels.byteLength, frame.width * frame.height * 4);
    return response;
  }

  await next(({ ready }) => ready);
  worker.postMessage({ loadKernel: true });
  const { kernel, wasmUrl } = await next((message) => 'kernel' in message);
  assert.equal(wasmUrl, new URL('../native/mandelbrot.wasm', import.meta.url).href);
  assert(kernel instanceof WebAssembly.Module, 'the compiled kernel can be passed on to other workers');

  const mandelbrot = await draw(1, { name: 'mandelbrot' });
  const automaton = await draw(2, { name: 'automaton', options: { rule: 90 } });
  assert.notDeepEqual(new Uint8Array(mandelbrot.pixels), new Uint8Array(automaton.pixels));

  worker.postMessage({ id: 3, job: { ...frame, name: 'fern', width: 400, height: 400 } });
  worker.postMessage({ id: 4, job: { ...frame, name: 'mandelbrot' } });
  worker.postMessage({ stop: 3 });
  await next(({ id, free }) => id === 3 && free);
  assert(!messages.some(({ id, pixels }) => id === 3 && pixels), 'a stopped job returns nothing');
  await next(({ id, pixels }) => id === 4 && pixels);

  worker.postMessage({ id: 5, compute: 'nothing', args: [] });
  assert.match((await next(({ id, error }) => id === 5 && error)).error, /not a function/);
});
