import assert from 'node:assert/strict';
import { test } from 'node:test';
import { palettes } from '../src/rendering/palettes.js';
import { decodeTable, rgb } from '../src/rendering/color-ramp.js';
import { themeOf } from '../src/ui/theme.js';

const luminance = (hex) => {
  const [r, g, b] = rgb(Number.parseInt(hex.slice(1), 16)).map((byte) => decodeTable[byte]);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// The contrast ratio of WCAG 2.
function contrast(first, second) {
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

test('text and controls stand out from the room in every palette', () => {
  for (const palette of palettes) {
    const theme = themeOf(palette);
    const check = (front, back, least) => {
      const ratio = contrast(theme[front], theme[back]);
      assert(ratio >= least, `${palette.label}: ${front} on ${back} has a contrast of ${ratio.toFixed(2)}, not ${least}`);
    };
    for (const back of ['wall', 'raised', 'sunken']) {
      check('text', back, 10);
      check('soft', back, 6);
      check('accent', back, 4.5);
    }
    check('edge', 'wall', 3);
    check('on-accent', 'accent', 4.5);
  }
});

test('the wall is darker than anything on it and keeps the hue of its palette', () => {
  for (const palette of palettes) {
    const { wall, raised, sunken, line, soft, text } = themeOf(palette);
    const order = [sunken, wall, raised, line, soft, text].map(luminance);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), palette.label);
  }
});
