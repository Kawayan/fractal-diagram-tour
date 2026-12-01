import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClassicRenderer, diagrams } from '../classic-renderer.js';
import { createMandelbrotRenderer } from '../mandelbrot.js';
import { toViewFixed } from '../classic-view.js';

// 2^1100 exceeds the finite range of a double. The landmarks must still
// project to finite screen coordinates and produce visible geometry.
const level = 1100n;
const landmarkView = (name) => {
  const [x, y] = diagrams[name].focus;
  return { x: x << level, y: y << level, level, phase: 0 };
};

test('geometric fractals draw at 2^1100 and batch triangle fills', () => {
  const noop = () => {};
  const gradient = { addColorStop: noop };
  let segments = 0;
  let segmentsAtLastFill = 0;
  let largestFill = 0;
  function recordPath(...coords) {
    assert(coords.every(Number.isFinite));
    segments++;
  }
  const context = {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    fillRect: noop,
    beginPath: noop,
    fill() {
      largestFill = Math.max(largestFill, segments - segmentsAtLastFill);
      segmentsAtLastFill = segments;
    },
    stroke: noop,
    closePath: noop,
    rect: recordPath,
    moveTo: recordPath,
    lineTo: recordPath,
  };
  globalThis.window = { devicePixelRatio: 1 };
  try {
    const renderer = createClassicRenderer({ getContext: () => context });
    renderer.resize(380, 420);
    for (const name of ['koch', 'triangle', 'carpet']) {
      segments = segmentsAtLastFill = largestFill = 0;
      renderer.draw(name, landmarkView(name), 0);
      assert(segments > 8, name);
    }

    segments = segmentsAtLastFill = largestFill = 0;
    renderer.resize(860, 556);
    renderer.draw('triangle', { x: 0n, y: 0n, level: 2n, phase: 0 }, 0);
    assert(segments > 384, 'the viewport spans more than one drawing batch');
    assert.equal(segmentsAtLastFill, segments, 'the last batch is also filled');
    assert(largestFill <= 384, 'a fill batches no more than 128 triangles');
  } finally {
    delete globalThis.window;
  }
});

test('Mandelbrot draws distinct colors at 2^1100', async () => {
  globalThis.ImageData = class {
    constructor(data) {
      this.data = data;
    }
  };
  try {
    const pixels = await new Promise((resolve, reject) => {
      const renderer = createMandelbrotRenderer((_, image) => {
        renderer.dispose();
        resolve(new Uint32Array(image.data.buffer));
      }, (error) => {
        renderer.dispose();
        reject(error);
      });
      const view = landmarkView('mandelbrot');
      view.x -= toViewFixed(0.42);
      renderer.draw({ view, scale: 3.45, palette: [260, 40], width: 19, height: 19, preview: false });
    });
    assert(new Set(pixels).size > 8);
  } finally {
    delete globalThis.ImageData;
  }
});
