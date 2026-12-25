import { viewUnit } from '../view/classic-view.js';

// Places circles with exact coordinates on the canvas at any magnification. A circle is
// [k, X, Y]: its curvature and its center times the curvature. Tangent circles are linear
// combinations of their neighbors in this form, so for the packings here these are whole
// numbers (or quarters), exact in doubles up to 2^53.

const half = 2 ** 27 + 1;

// The rounding error of the product of two numbers.
function productError(a, b, product) {
  const c = half * a, d = half * b;
  const a1 = c - (c - a), b1 = d - (d - b), a2 = a - a1, b2 = b - b1;
  return a1 * b1 - product + a1 * b2 + a2 * b1 + a2 * b2;
}

export function createDiskView({ view, unit, width, height }) {
  const level = view.level > 0n ? view.level : 0n, up = view.level < 0n ? -view.level : 0n;
  const bits = level + 120n, one = 1n << bits;
  // The center of the view as the sum of two doubles, and in fixed point.
  const center = [view.x, view.y].map((value) => {
    const fixed = (value << bits + up) / (viewUnit << level);
    const high = Number(fixed) / Number(one);
    return { fixed, high, low: Number(fixed - BigInt(Math.round(high * 2 ** 52)) * (one >> 52n)) / Number(one), rounded: Math.round(high * 2 ** 52) / 2 ** 52 };
  });
  const offset = (k, scaled, { rounded, low }) => {
    const product = k * rounded;
    return scaled - product - productError(k, rounded, product) - k * low;
  };
  return {
    // The center of the circle relative to that of the view, in units of its radius.
    offsetX: (k, x) => offset(k, x, center[0]),
    offsetY: (k, y) => offset(k, y, center[1]),
    // How far the center of the view lies outside the circle, in pixels, for circles that
    // are much larger than the canvas. K is the squared distance of the circle's center
    // from the origin less its squared radius, times the curvature.
    distance(k, x, y) {
      const [cx, cy] = center;
      const [bk, bx, by] = [k, x, y].map((value) => BigInt(Math.round(value * 4)));
      const power = (bx * bx + by * by - 16n) * one * one / bk;
      const value = power - 2n * (bx * cx.fixed + by * cy.fixed) * one + bk * (cx.fixed * cx.fixed + cy.fixed * cy.fixed);
      return Number(value) / 8 * unit / Number(one) / Number(one);
    },
    // Half the diagonal of the canvas in exhibit units.
    reach: Math.hypot(width, height) / 2 / unit,
  };
}
