// Exact iteration of z² + c in fixed-point BigInt, to check the renderers against.
import { viewUnit } from '../src/view/classic-view.js';

// A big number divided by 2^bits, as a double.
function toNumber(value, bits) {
  const extra = Math.max(0, value.toString(2).length - 60), exponent = extra - bits;
  // 2^exponent may lie below the range of doubles while the product does not.
  return Number(value >> BigInt(extra)) * 2 ** Math.floor(exponent / 2) * 2 ** Math.ceil(exponent / 2);
}

// The smooth number of steps of a point of a picture, given by its column and row, and the
// gradient of that number per pixel. Nothing if the orbit is still bounded after `limit` steps.
export function followExactly({ name, options, view, scale, width, height }, column, row, limit) {
  const level = Number(view.level), bits = level + 120, b = BigInt(bits), julia = name === 'julia';
  // Lengths in the view are doubles in units of 2^-level.
  const toFixed = (value) => BigInt(Math.round(value * 2 ** 70)) << BigInt(bits - level) >> 70n;
  const step = scale / height, change = toFixed(step) << BigInt(level);
  const left = (view.x << b - view.level) / viewUnit + toFixed((column - (width - 1) / 2) * step);
  const up = (view.y << b - view.level) / viewUnit - toFixed((row - (height - 1) / 2) * step);
  const [cx, cy] = julia ? [options.x, options.y].map((value) => (value << b - options.level) / viewUnit) : [left, up];
  let [x, y] = julia ? [left, up] : [0n, 0n];
  // The derivative by the column, magnified by 2^level.
  let [wx, wy] = [julia ? change : 0n, 0n];
  const bailout = 10n ** 10n << 2n * b;
  for (let count = 0; count <= limit; count++) {
    const xx = x * x, yy = y * y;
    if (xx + yy > bailout) {
      const zx = toNumber(x, bits), zy = toNumber(y, bits), ux = toNumber(wx, bits + level), uy = toNumber(wy, bits + level);
      const size = zx * zx + zy * zy, log = Math.log(size) / 2, slope = -1 / (Math.LN2 * log * size);
      return { count: count + 1 - Math.log2(log / Math.LN2), right: slope * (ux * zx + uy * zy), up: slope * (ux * zy - uy * zx) };
    }
    [wx, wy] = [(2n * (x * wx - y * wy) >> b) + (julia ? 0n : change), 2n * (x * wy + y * wx) >> b];
    [x, y] = [(xx - yy >> b) + cx, (2n * x * y >> b) + cy];
  }
}
