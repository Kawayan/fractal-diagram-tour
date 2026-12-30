import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countFlashes } from '../scripts/lib/flashes.mjs';

const black = [0, 0, 0], white = [1, 1, 1];
function sample(color, interval = 100, length = 11) {
  const columns = 43, rows = 32;
  const times = Array.from({ length }, (_, i) => i * interval);
  const frames = times.map((_, frame) => {
    const rgb = new Float32Array(3 * columns * rows);
    for (let i = 0; i < columns * rows; i++) rgb.set(color(frame, Math.floor(i / columns)), 3 * i);
    return rgb;
  });
  return countFlashes({ columns, rows, times, frames });
}

test('opposite halves flashing out of phase count just like a uniform field', () => {
  for (const split of [false, true]) {
    const result = sample((frame, row) => (frame % 2 === 0) === (split && row >= 16) ? white : black);
    assert.deepEqual(result, { general: 5, red: 0 });
  }
});

test('saturated red flashes count even at nearly constant luminance', () => {
  assert.deepEqual(sample((frame) => frame % 2 ? [1, 0, 0] : [0, 0.3, 0]), { general: 0, red: 5 });
  assert.equal(sample((frame) => frame % 2 ? [0.6, 0.2, 0] : black).red, 0);
});

test('only complete pairs in a rolling second and a large enough area count', () => {
  const blink = (frame) => frame % 2 ? white : black;
  assert.equal(sample(blink, 100, 8).general, 3);
  assert.equal(sample(blink, 150).general, 3);
  // One early transition, then four full flashes in the last 800 ms.
  assert.equal(sample((i) => blink(i === 0 ? 0 : Math.max(1, i - 4)), 100, 14).general, 4);
  assert.equal(sample((frame, row) => row < 7 ? blink(frame) : black).general, 0);
  assert.equal(sample((frame, row) => row < 8 ? blink(frame) : black).general, 5);
  assert.equal(sample((frame, row) => row < frame * 4 ? white : black).general, 0);
  assert.equal(sample((frame) => frame % 2 ? white : [0.85, 0.85, 0.85]).general, 0);
});

test('a transition before the window cannot split a simultaneous flash into two small areas', () => {
  for (const prior of [false, true]) {
    const result = sample((frame, row) => {
      if (row >= 10) return black;
      const bright = Math.max(0, frame - 12) % 2 === 1;
      if (row < 5) return (prior && !frame) || bright ? white : black;
      return bright ? black : white;
    }, 100, 21);
    assert.equal(result.general, 4);
  }
});

test('rapid red flashes use each edge once even when adjacent pairs end within 50 ms', () => {
  const red = [1, 0, 0], green = [0, 0.3, 0];
  const result = sample((frame, row) => {
    if (row >= 10) return green;
    const bright = Math.max(0, frame - 52) % 2 === 1;
    if (row < 5) return !frame || bright ? red : green;
    return bright ? green : red;
  }, 20, 62);
  assert.deepEqual(result, { general: 0, red: 4 });
});
