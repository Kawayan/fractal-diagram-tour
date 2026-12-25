import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { cycleRamp } from '../src/rendering/color-ramp.js';
import { palettes } from '../src/rendering/palettes.js';

// 2^1100 exceeds the finite range of a double.
const level = 1100n;
const landmarkView = (name) => {
  const [x, y] = diagrams[name].focus;
  return { x: x << level, y: y << level, level, phase: 0 };
};

const drawPixels = async (job) => new Uint32Array(await renderRaster({ name: 'mandelbrot', scale: 3.45, ...job }, () => true));

test('Mandelbrot draws distinct colors at 2^1100', async () => {
  const view = landmarkView('mandelbrot');
  view.x -= toViewFixed(0.42);
  const pixels = await drawPixels({ view, palette: palettes[0], width: 19, height: 19, pass: 1 });
  assert(new Set(pixels).size > 8);
});

test('finished Mandelbrot frames blend boundary pixels and support both gradient palettes', async () => {
  const view = { x: toViewFixed(-0.58), y: 0n, level: 0n, phase: 0 };
  const render = (palette, pass) => drawPixels({ view, palette, width: 96, height: 64, pass });
  const blue = palettes[6];
  const gold = palettes[7];
  const inside = 32 * 96 + 48;
  const [first, final, alternate] = await Promise.all([render(blue, 1), render(blue, 2), render(gold, 2)]);
  assert(first.some((pixel, index) => pixel !== final[index]), 'the final image refines edge pixels');
  assert.notDeepEqual(final, alternate);
  // The interior is glass in the ink of the palette, which hardly any light reaches.
  const channels = (color) => [color & 255, color >> 8 & 255, color >> 16 & 255];
  for (const [image, palette] of [[final, blue], [alternate, gold]]) {
    const ink = channels(cycleRamp(palette).at(-1));
    assert(channels(image[inside]).every((value, channel) => value >= ink[channel] && value < ink[channel] + 90));
  }
  assert(new Set(final).size > 64 && new Set(alternate).size > 64, 'both ramps show tonal detail');
});
