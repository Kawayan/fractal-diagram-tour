import assert from 'node:assert/strict';
import { test } from 'node:test';
import { magnification, magnificationParts, rulerName, sizeComparison } from '../src/ui/magnitude.js';

test('magnifications are put into words', () => {
  const words = {
    0: '1倍', 1.5: '2.8倍', 3.4: '10.6倍', '-2': '0.25倍', '-4': '1/16倍', '-30': '1/10.7億倍',
    10.5: '1,448倍', 20: '105万倍', 30: '10.7億倍', 100: '127穣倍', 226: '1.1無量大数倍', 1000: '1.07×10³⁰¹倍',
  };
  for (const [zoom, text] of Object.entries(words)) assert.equal(magnification(Number(zoom)), text, zoom);
  assert.deepEqual(magnificationParts(100), ['127', '穣倍']);
});

test('no magnification is rounded up to 10,000 of a unit', () => {
  assert.equal(magnification(Math.log2(9999.7)), '1万倍');
  assert.equal(magnification(Math.log2(99999999)), '1億倍');
  for (let zoom = -300; zoom < 300; zoom += 0.0371) assert.doesNotMatch(magnification(zoom), /10,000|e|NaN|undefined/);
});

test('sizes are compared with something of about the same size', () => {
  assert.equal(sizeComparison(0), '');
  assert.equal(sizeComparison(Math.log2(333 / 0.3)), '東京タワーの高さくらい');
  assert.equal(sizeComparison(Math.log2(1.2742e7 / 0.3) + 1), '地球の直径の2倍');
  assert.match(sizeComparison(200), /^観測できる宇宙の直径の[\d,.]+\D+倍$/);
});

test('the ruler names every fourth power of ten', () => {
  assert.deepEqual([-8, -4, 0, 4, 8, 68, 72].map(rulerName), ['1/億', '1/万', '1', '万', '億', '無量大数', '10⁷²']);
});
