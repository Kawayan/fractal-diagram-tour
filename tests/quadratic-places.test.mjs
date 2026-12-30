import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { fromViewFixed, fromViewFixedAt, toViewFixed, toViewFixedText, viewUnit } from '../src/view/classic-view.js';

test('decimal text becomes exact fixed point at any level', () => {
  assert.equal(toViewFixedText('1'), viewUnit);
  assert.equal(toViewFixedText('-0.5'), -viewUnit / 2n);
  assert.equal(toViewFixedText('−0.5', 3n), -viewUnit * 4n);
  assert.equal(toViewFixedText('0.25', -2n), viewUnit / 16n);
  assert.equal(toViewFixedText('-0.74331'), toViewFixed(-0.74331));
  // One unit of the fiftieth digit is still visible at level 200.
  const places = ['0.' + '3'.repeat(49) + '4', '0.' + '3'.repeat(50)].map((text) => toViewFixedText(text, 200n));
  const difference = places[0] - places[1] - (viewUnit << 200n) / 10n ** 50n;
  assert(difference >= -1n && difference <= 1n);
  for (const text of ['', '1e5', '.5', '1.', 'x']) assert.throws(() => toViewFixedText(text));
});

test('highlights deeper than numbers can tell carry their digits', () => {
  for (const name of ['mandelbrot', 'julia']) {
    for (const { label, x, at, zoom } of diagrams[name].highlights) {
      if (!at) assert(x !== undefined && zoom < 40, `${name}: ${label}`);
      else for (const text of at) {
        const digits = text.split('.')[1].length;
        // The last digit is finer than a thousandth of the view.
        assert(digits * Math.log2(10) > zoom + 10, `${name}: ${label} has too few digits`);
        toViewFixedText(text, BigInt(Math.floor(zoom)));
      }
    }
  }
});

test('the automatic zoom into a Julia set leads to a repelling fixed point that is exact at any depth', () => {
  const parameters = [...diagrams.julia.presets.map(({ options }) => options),
    // Inside the main cardioid only the other fixed point repels.
    { x: toViewFixed(0.1), y: toViewFixed(-0.2), level: 0n }, { x: viewUnit << 7n, y: 3n, level: 7n }];
  for (const c of parameters) {
    const [x, y, level] = diagrams.julia.focus(c), unit = viewUnit << level;
    const errors = [(x * x - y * y) / unit + (c.x << level - c.level) - x, 2n * x * y / unit + (c.y << level - c.level) - y];
    // A few of the last units, 2^4096 times smaller than those of the first view.
    assert(errors.every((error) => error > -9n && error < 9n), String(errors));
    assert(2 * Math.hypot(fromViewFixed(x >> level), fromViewFixed(y >> level)) > 1, 'It attracts');
  }
});

test('the first Julia set turns around its focus exactly, and its highlights follow the parameter', () => {
  const { focus, highlights, presets } = diagrams.julia;
  const [a, b, level] = focus(initialExhibitOptions('julia'));
  assert.deepEqual([a, b].map((value) => value % (1n << level)), [0n, 0n], 'It is a short binary fraction');
  for (const { label, options } of presets) {
    const c = [fromViewFixed(options.x), fromViewFixed(options.y)];
    const step = ([a, b]) => [a * a - b * b + c[0], 2 * a * b + c[1]];
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
    const fixed = [highlights[0].x(options), highlights[0].y(options)];
    assert(near(step(fixed), fixed), label);
    let point = [highlights[2].x(options), highlights[2].y(options)];
    assert(!near(point, fixed), label);
    for (let index = 0; index < 3; index++) point = step(point);
    assert(near(point, fixed), label);
  }
});

test('the lens converts deep coordinates without losing small components or their sign', () => {
  for (const sign of [1n, -1n]) {
    const one = sign * viewUnit;
    assert.equal(fromViewFixedAt(one, -2n), Number(sign) * 4);
    assert.equal(fromViewFixedAt(one << 1100n, 1100n), Number(sign));
    assert.equal(fromViewFixedAt(one << 26n, 1100n), Number(sign) * Number.MIN_VALUE);
  }
});
