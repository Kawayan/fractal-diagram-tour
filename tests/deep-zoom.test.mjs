import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClassicRenderer } from '../src/rendering/classic-renderer.js';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { createMandelbrotRenderer } from '../src/rendering/raster/raster-renderer.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { palettes } from '../src/rendering/palettes.js';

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

test('finished Mandelbrot frames blend boundary pixels and support both gradient palettes', async () => {
  globalThis.ImageData = class {
    constructor(data) {
      this.data = data;
    }
  };
  const render = (palette, preview) => new Promise((resolve, reject) => {
    const renderer = createMandelbrotRenderer((_, image) => {
      renderer.dispose();
      resolve(new Uint32Array(image.data.buffer));
    }, reject);
    const view = { x: toViewFixed(-0.58), y: 0n, level: 0n, phase: 0 };
    renderer.draw({ view, scale: 3.45, palette, width: 96, height: 64, preview });
  });
  try {
    const blue = palettes[6].escape;
    const gold = palettes[7].escape;
    const [preview, final, alternate] = await Promise.all([render(blue, true), render(blue, false), render(gold, false)]);
    assert(preview.some((pixel, index) => pixel !== final[index]), 'the final image refines edge pixels');
    assert.notDeepEqual(final, alternate);
    assert.equal(final[32 * 96 + 48], alternate[32 * 96 + 48], 'the interior stays dark in both palettes');
    assert(new Set(final).size > 64 && new Set(alternate).size > 64, 'both ramps show tonal detail');
  } finally {
    delete globalThis.ImageData;
  }
});
