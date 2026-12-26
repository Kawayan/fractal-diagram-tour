import { viewUnit } from '../view/classic-view.js';

function squareRoot(value) {
  if (value < 2n) return value;
  // Newton's method from above the root ends when it stops falling.
  let root = 1n << BigInt((value.toString(16).length * 4 + 1) >> 1);
  for (;;) {
    const next = (root + value / root) >> 1n;
    if (next >= root) return root;
    root = next;
  }
}

// A point that z² + c leaves where it is and that repels its surroundings, so that it lies on
// the Julia set, with the same shape around it at every scale. It is one of (1 ± √(1 − 4c)) / 2.
// Returns [x, y, level] in the fixed point of a view, exact to `level` zoom levels.
export function juliaCenter(c, level = 4096n) {
  const unit = viewUnit << level;
  const re = unit - 4n * (c.x << level - c.level), im = -4n * (c.y << level - c.level);
  const size = squareRoot(re * re + im * im);
  let x, y;
  if (re >= 0n) {
    x = squareRoot((size + re) * unit / 2n);
    y = x ? im * unit / (2n * x) : 0n;
  } else {
    y = squareRoot((size - re) * unit / 2n) * (im < 0n ? -1n : 1n);
    x = im * unit / (2n * y);
  }
  const near = [(unit - x) / 2n, -y / 2n];
  // The one near 0 has the spirals, unless it attracts. The derivative is 2z.
  const repels = 1000n * (near[0] ** 2n + near[1] ** 2n) > 251n * unit * unit;
  return [...repels ? near : [(unit + x) / 2n, y / 2n], level];
}
