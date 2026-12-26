import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { growTuring, seedTuring, turingKinds, turingPattern, turingSurface } from '../src/diagrams/turing.js';
import { compileForCpu } from '../src/rendering/glsl-to-js.js';
import { palettes } from '../src/rendering/palettes.js';
import { patternSource, patternUniforms } from '../src/rendering/patterns/scenes.js';
import { toneTable } from '../src/rendering/patterns/tones.js';
import { patternOffsets, toPatternFixed } from '../src/view/pattern-view.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

const patterns = Object.entries(diagrams).filter(([, { group }]) => group === 'patterns');
const compile = (pattern) => compileForCpu(`uniform vec2 uResolution;${patternSource(pattern)}`, 'paint');
const shaders = new Map(patterns.map(([name, { pattern }]) => [name, compile(pattern)]));
const smallTile = turingSurface(growTuring(turingKinds[1], seedTuring(turingKinds[1], 48), 1200));

// The linear light of a pattern at a point of the screen.
function painter(name, { x, y, level, phase, palette = 0, height = 720, aspect = 16 / 9 }) {
  const { set, call, result } = shaders.get(name);
  const fixed = (value) => toPatternFixed(value) << BigInt(level);
  set({
    ...patternUniforms(aspect, phase, patternOffsets({ x: fixed(x), y: fixed(y) })),
    uResolution: [aspect * height, height], uTones: toneTable(palettes[palette]), uTuring: smallTile,
  });
  return (screenX, screenY) => {
    call(screenX, screenY);
    return Array.from(result.subarray(0, 3));
  };
}

const points = (count) => Array.from({ length: count }, (_, index) => [
  ((0.5 + index * 0.7548776662466927) % 1 - 0.5) * 16 / 9, (0.5 + index * 0.5698402909980532) % 1 - 0.5,
]);
const difference = (a, b) => Math.max(...a.map((value, index) => Math.abs(value - b[index])));

test('the picture at the end of an octave is the one at the start of the next', () => {
  // The fewer pixels, the more of them lie on edges.
  const view = { x: 0.31, y: -0.17, height: 90 };
  for (const [name] of patterns) {
    const before = painter(name, { ...view, level: 3, phase: 1 - 1e-9 });
    const last = points(1500).map((point) => before(...point));
    const after = painter(name, { ...view, level: 4, phase: 0 });
    points(1500).forEach((point, index) => {
      const change = difference(last[index], after(...point));
      assert(change < 1e-4, `${name} changes by ${change} at ${point}`);
    });
  }
});

test('zooming changes the pictures without jumps', () => {
  // Bisect stretches of the zoom toward the largest change. Motion fades away with their length, a jump stays.
  const places = points(100);
  const mean = (a, b) => a.reduce((sum, color, index) => sum + difference(color, b[index]), 0) / a.length;
  for (const [name] of patterns) {
    const at = (phase) => {
      const paint = painter(name, { x: 0.31, y: -0.17, level: 3, phase, height: 360 });
      return { phase, colors: places.map((point) => paint(...point)) };
    };
    for (let stretch = 0; stretch < 16; stretch++) {
      let from = at(stretch / 16), to = at(Math.min((stretch + 1) / 16, 1 - 1e-9));
      for (let halving = 0; halving < 12; halving++) {
        const middle = at((from.phase + to.phase) / 2);
        if (mean(from.colors, middle.colors) > mean(middle.colors, to.colors)) to = middle;
        else from = middle;
      }
      const jump = Math.max(...from.colors.map((color, index) => difference(color, to.colors[index])));
      assert(jump < 0.04, `${name} jumps by ${jump} at phase ${from.phase}`);
    }
  }
});

test('the screen patterns follow each other and share the Turing kinds', () => {
  assert.deepEqual(patterns.map(([, { pattern }]) => pattern), [0, 1, 2, 3, 4, 5, 6, 7, turingPattern]);
  const camera = { x: 0n, y: 0n, level: 0n, phase: 0 };
  assert.deepEqual(decodeSharedView(encodeSharedView('turing', 0, camera, { kind: 1 }), diagrams, 8).options, { kind: 1 });
});
