import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../classic-renderer.js';
import { palettes } from '../palettes.js';
import { decodeSharedView, encodeSharedView } from '../shared-view.js';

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
  assert.equal(decodeSharedView(hash.replace('cl=500', 'cl=999999'), diagrams, palettes.length), undefined);
});
