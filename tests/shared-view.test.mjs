import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

test('a share link preserves deep fixed-point coordinates and fractional zoom', () => {
  const camera = { x: -(3n << 1147n) + 17n, y: (1n << 1130n) - 13n, level: 1100n, phase: 0.3125 };
  const hash = encodeSharedView('mandelbrot', 5, camera);
  assert.deepEqual(decodeSharedView(hash, diagrams, palettes.length), { diagram: 'mandelbrot', palette: 5, camera });
});

test('malformed share links fall back without throwing or constructing extreme views', () => {
  const hash = encodeSharedView('koch', 0, { x: 0n, y: 0n, level: 0n, phase: 0.25 });
  for (const change of [
    hash.replace('diagram=koch', 'diagram=constructor'),
    hash.replace('palette=0', 'palette=9'),
    hash.replace('x=0', 'x=NaN'),
    hash.replace('x=0', `x=${'9'.repeat(300)}`),
    hash.replace('y=0', `y=-${1n << 84n}`),
    hash.replace('level=0', 'level=9999999'),
    hash.replace('phase=0.25', 'phase=Infinity'),
    hash.replace('phase=0.25', 'phase=1'),
  ]) assert.equal(decodeSharedView(change, diagrams, palettes.length), undefined);
});

test('a Julia link preserves the original fixed-point parameter separately from the camera', () => {
  const camera = { x: 5n, y: -7n, level: 9n, phase: 0.5 };
  const options = { x: -(3n << 495n) + 1n, y: 17n, level: 500n };
  const hash = encodeSharedView('julia', 2, camera, options);
  assert.deepEqual(decodeSharedView(hash, diagrams, palettes.length), { diagram: 'julia', palette: 2, camera, options });
  assert.equal(decodeSharedView(hash.replace('cl=500', 'cl=0'), diagrams, palettes.length), undefined);
  assert.equal(decodeSharedView(hash.replace('cl=500', 'cl=999999'), diagrams, palettes.length), undefined);
});

test('older Newton and DLA links restore settings with the original missing-field defaults', () => {
  const camera = { x: 12n, y: -20n, level: 2n, phase: 0.125 };
  const base = '#view=1&diagram=';
  const view = '&palette=2&x=12&y=-20&level=2&phase=0.125';
  for (const [diagram, params, options, added] of [
    ['newton', '', { degree: 3 }, '&degree=3'],
    ['dla', '&seed=4294967295&particles=3000', { seed: 4294967295, particles: 3000, shape: 0, compare: 0, showRecent: 0,
      stick: 100, color: 0, model: 0, eta: 20 }, '&shape=0&compare=0&showRecent=0&stick=100&color=0&model=0&eta=20'],
  ]) {
    const hash = `${base}${diagram}${view}${params}`;
    assert.deepEqual(decodeSharedView(hash, diagrams, palettes.length), { diagram, palette: 2, camera, options });
    assert.equal(encodeSharedView(diagram, 2, camera, options), hash + added);
  }
});

test('shared settings enforce required fields, discrete choices, ranges, and solid constraints', () => {
  for (const [diagram, params] of [
    ['dla', '&seed=1'],
    ['dla', '&seed=1&particles=100001&shape=0'],
    ['dla', '&seed=1&particles=10001&model=1'],
    ['dla', '&seed=1&particles=10001&model=2'],
    ['dla', '&seed=1&particles=100&shape=0&compare=2'],
    ['dla', '&seed=1&particles=100&stick=4'],
    ['dla', '&seed=1&particles=100&stick=50.5'],
    ['dla', '&seed=1&particles=100&color=3'],
    ['dla', '&seed=1&particles=100&model=3'],
    ['dla', '&seed=1&particles=100&model=1&eta=31'],
    ['automaton', '&rule=100'],
    ['hilbert', '&generation=2.5&progress=1'],
    ['menger', '&yaw=0&pitch=0&depth=0&inside=1'],
  ]) {
    const hash = `#view=1&diagram=${diagram}&palette=0&x=0&y=0&level=0&phase=0${params}`;
    assert.equal(decodeSharedView(hash, diagrams, palettes.length), undefined, hash);
  }
});
