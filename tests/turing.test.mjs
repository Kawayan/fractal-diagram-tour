import assert from 'node:assert/strict';
import { test } from 'node:test';
import { growTuring, seedTuring, turingKinds, turingSurface } from '../src/diagrams/turing.js';

test('all kinds of Turing patterns have light and dark areas, and stages grow the same pattern as one run', () => {
  for (const kind of turingKinds) {
    const seeds = seedTuring(kind, 48);
    const grown = growTuring(kind, seeds, 2400);
    const { data } = turingSurface(grown);
    let high = 0, count = 0;
    for (let index = 0; index < data.length; index += 4, count++) {
      assert(data[index] > -0.05 && data[index] < 1.05, `height ${data[index]}`);
      if (data[index] > 0.5) high++;
    }
    assert(high / count > 0.05 && high / count < 0.95, `${kind.label} covers ${high / count}`);
    assert.deepEqual(growTuring(kind, growTuring(kind, seeds, 900), 1500).b, grown.b);
  }
});
