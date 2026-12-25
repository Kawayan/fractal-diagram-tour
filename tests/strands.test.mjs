import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveFrame, curveTable } from '../src/diagrams/curve-rules.js';
import { walkCurve } from '../src/diagrams/curve-walk.js';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { createStrands } from '../src/rendering/strands.js';

// Stands in for the class of the browser, and records where each piece of a path starts and ends.
globalThis.Path2D = class {
  pieces = [];
  moveTo(x, y) { this.pieces.push({ start: [x, y] }); }
  lineTo(x, y) { this.pieces.at(-1).end = [x, y]; }
  bezierCurveTo(...numbers) { this.pieces.at(-1).end = numbers.slice(4); }
};

test('the strands of a curve join without a gap, whatever its corners are like', () => {
  for (const name of Object.keys(diagrams).filter((key) => diagrams[key].options?.playback)) {
    const table = curveTable(name), generation = diagrams[name].options.generation.min + 1;
    const { pieces } = curveFrame(name, generation);
    for (const round of [0, 0.8, 1]) for (const unit of [4, 400]) {
      const { paths, ...pen } = createStrands(round);
      walkCurve({
        table, depth: generation - table.firstGeneration, growth: 0, progress: 1, octave: 2, octaves: 0,
        width: 4000, height: 4000, margin: 100, roots: pieces.map(([x, y, dx, dy]) => [2000 + x * unit, 2000 - y * unit, dx * unit, -dy * unit]),
      }, { ...pen, vertex: (x, y, position) => pen.vertex(x, y, Math.floor(position * 11)), skip() {} });
      // Two strands meet at a place, except at the ends of the line.
      const loose = new Set();
      for (const { start, end } of paths.flatMap((path) => path.pieces)) for (const place of [start, end]) {
        const key = place.map((value) => value.toFixed(5)).join();
        if (!loose.delete(key)) loose.add(key);
      }
      assert.equal(loose.size, table.closed ? 0 : 2, `${name} ${round} ${unit}`);
    }
  }
});
