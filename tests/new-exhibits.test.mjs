import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../classic-renderer.js';
import { harperBands } from '../hofstadter.js';
import { toViewFixed } from '../classic-view.js';
import { renderMandelbrot } from '../mandelbrot.js';
import { palettes } from '../palettes.js';
import { growDla } from '../point-exhibits.js';
import { decodeSharedView, encodeSharedView } from '../shared-view.js';

test('Newton colors the three roots separately and leaves zero unclassified', async () => {
  const sample = async (x, y) => {
    const view = { x: toViewFixed(x), y: toViewFixed(y), level: 0n, phase: 0 };
    const pixels = await renderMandelbrot({ name: 'newton', view, scale: 1, palette: palettes[0].escape,
      width: 1, height: 1, preview: true }, () => true);
    return new Uint32Array(pixels)[0];
  };
  const roots = await Promise.all([sample(1, 0), sample(-0.5, Math.sqrt(3) / 2), sample(-0.5, -Math.sqrt(3) / 2)]);
  assert.equal(new Set([...roots, await sample(0, 0)]).size, 4);
});

test('Harper bands match zero and half magnetic flux', () => {
  assert.deepEqual(harperBands(0, 1), [[-4, 4]]);
  const half = harperBands(1, 2);
  const expected = [[-2 * Math.SQRT2, 0], [0, 2 * Math.SQRT2]];
  for (let i = 0; i < expected.length; i++) {
    for (let j = 0; j < 2; j++) assert(Math.abs(half[i][j] - expected[i][j]) < 1e-5);
  }
  const third = harperBands(1, 3);
  assert(third[0][1] < third[1][0] && third[1][1] < third[2][0]);
  assert(Math.abs(third[1][0] + third[1][1]) < 1e-5);
});

test('a DLA seed recreates exactly the same cluster prefix and shared state', async () => {
  const first = await growDla(103, 80, () => true);
  await growDla(4, 90, () => true);
  assert.deepEqual((await growDla(103, 120, () => true)).slice(0, 80), first);
  const occupied = new Set();
  for (const [x, y] of first) {
    assert(!occupied.has(`${x},${y}`));
    if (occupied.size) assert([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some((point) => occupied.has(point.join(','))));
    occupied.add(`${x},${y}`);
  }
  const camera = { x: 100n, y: -40n, level: 2n, phase: 0.2 };
  for (const [diagram, options] of [['dla', { seed: 103, particles: 80 }], ['pythagoras', { angle: 32 }],
    ['dragon', { generation: 8, progress: 0.25 }], ['flame', { preset: 1 }]]) {
    const hash = encodeSharedView(diagram, 1, camera, options);
    assert.deepEqual(decodeSharedView(hash, diagrams, palettes.length), { diagram, palette: 1, camera, options });
  }
});
