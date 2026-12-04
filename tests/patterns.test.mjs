import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { sampleTuring, simulateTuring, turingKinds, turingPattern, turingTile } from '../src/diagrams/turing.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

test('both Turing kinds settle into a pattern with light and dark areas', () => {
  for (const [kind, { gain }] of turingKinds.entries()) {
    const { size, light, hue } = turingTile(kind);
    assert.equal(light.length, size * size);
    let bright = 0;
    for (const value of light) {
      assert(value >= 0 && value <= 1);
      if (value > 0.08 + gain / 2) bright++;
    }
    // Spots cover a small share of the tile and maze stripes a larger one, but neither fills or empties it.
    const share = bright / light.length;
    assert(share > 0.05 && share < 0.7, `kind ${kind} lights ${share}`);
    for (const value of hue) assert(value >= 0 && value <= 1 + 1e-6);
    // Samples at the tile edges stay inside the grid, so the mirrored copies meet there.
    assert.deepEqual(sampleTuring(turingTile(kind), 0.5, 0.5), sampleTuring(turingTile(kind), 0.6, 0.6));
  }
  assert.notEqual(turingTile(0), turingTile(1));
  assert.equal(turingTile(0), turingTile(0), 'tiles are cached');
});

test('the reaction–diffusion simulation is deterministic and keeps its values bounded', () => {
  const first = simulateTuring(turingKinds[1], 32, 400);
  const second = simulateTuring(turingKinds[1], 32, 400);
  assert.deepEqual(first.b, second.b);
  for (const value of first.a) assert(value >= 0 && value <= 1.0001);
});

test('the new screen patterns follow the existing ones and share the Turing kind', () => {
  const patterns = Object.values(diagrams).filter(({ group }) => group === 'patterns');
  assert.deepEqual(patterns.map(({ pattern }) => pattern), [0, 1, 2, 3, 4, 5, turingPattern]);
  const camera = { x: 0n, y: 0n, level: 0n, phase: 0 };
  assert.deepEqual(decodeSharedView(encodeSharedView('turing', 0, camera, { kind: 1 }), diagrams, 8).options, { kind: 1 });
});
