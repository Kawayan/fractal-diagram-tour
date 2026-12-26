import { viewUnit } from '../view/classic-view.js';
import { createEnamel } from './enamel.js';
import { squareRoot } from './substitution-tiling.js';

// Three mirrors that do not meet, a pearl that touches them from inside and a ring that
// touches them from outside. Reflecting everything in the mirrors again and again fills
// each mirror with smaller and smaller copies of the others.
//
// A circle is [k, X, Y, K]: its curvature, its center times the curvature, and
// (x² + y² − r²) / r, so that X² + Y² − kK = 1. Reflections are linear in this form. The
// curvature of the ring is negative, since its inside is all that lies beyond it.
const ring = 3, pearl = 4;
const order = [ring, pearl, 0, 1, 2];

function circle(x, y, radius, one) {
  const square = x * x + y * y - radius * radius;
  return [one * one / radius, x * one / radius, y * one / radius, square / radius];
}

function exactScene(one) {
  const wide = squareRoot(3n * one * one) / 2n, low = -3n * one / 4n, mirror = 21n * one / 25n;
  return [
    circle(0n, -low, mirror, one), circle(wide, low, mirror, one), circle(-wide, low, mirror, one),
    circle(0n, -one / 4n, -46n * one / 25n, one), circle(0n, -one / 4n, 4n * one / 25n, one),
  ];
}

// The image of one circle in another.
export function reflectCircle([k, x, y, K], [mk, mx, my, mK]) {
  const product = 2 * (x * mx + y * my) - k * mK - K * mk;
  return [k - product * mk, x - product * mx, y - product * my, K - product * mK];
}

function reflectExactly([k, x, y, K], [mk, mx, my, mK], shift) {
  const product = 2n * (x * mx + y * my) - k * mK - K * mk >> shift;
  return [k - (product * mk >> shift), x - (product * mx >> shift), y - (product * my >> shift), K - (product * mK >> shift)];
}

// Calls visit(circle, depth, shape) for the circles that come within the view and have at
// least the given radius, each after the one it lies in. Circles are given relative to
// the center of the view, in pixels. Shape is 0 to 2 for mirrors, or ring or pearl.
export function visitInversions({ view, unit, width, height }, least, visit) {
  const level = view.level > 0n ? view.level : 0n;
  const shift = 2n * level + 160n, one = 1n << shift;
  const center = [view.x, view.y].map((value) => (value << shift - view.level) / viewUnit);
  const fraction = Number(1n << 100n);
  const toNumber = (value) => Number(value >> shift - 100n) / fraction;
  const span = Math.hypot(width, height) / 2;
  const toView = ([k, x, y, K]) => {
    const [cx, cy] = center;
    const bx = x - (k * cx >> shift), by = y - (k * cy >> shift);
    const power = K - (2n * (x * cx + y * cy) - (k * (cx * cx + cy * cy >> shift)) >> shift);
    return [toNumber(k) / unit, toNumber(bx), toNumber(by), toNumber(power) * unit];
  };
  // The ring counts as long as its inside is visible.
  const visible = ([k, x, y]) => Math.hypot(x, y) <= 1 + Math.abs(k) * span;

  // The scene seen in a mirror, whose edge is the circle at the index `mirror`.
  function reflections(scene, mirror, depth) {
    // The mirror itself is turned inside out: the scene around it is now within.
    const inner = scene.map((item) => reflectCircle(item, scene[mirror]));
    for (const shape of order) {
      if (shape !== mirror && inner[shape][0] * least <= 1 && visible(inner[shape])) visit(inner[shape], depth, shape);
    }
    for (let next = 0; next < 3; next++) {
      if (next !== mirror && inner[next][0] * least <= 1 && visible(inner[next])) reflections(inner, next, depth + 1);
    }
  }

  function exactReflections(scene, mirror, depth) {
    const inner = scene.map((item) => reflectExactly(item, scene[mirror], shift));
    const images = inner.map(toView);
    for (const shape of order) {
      if (shape !== mirror && images[shape][0] * least <= 1 && visible(images[shape])) visit(images[shape], depth, shape);
    }
    descend(inner, images, mirror, depth);
  }

  // Mirrors that are much larger than the canvas are followed in fixed point.
  function descend(scene, images, mirror, depth) {
    for (let next = 0; next < 3; next++) {
      if (next === mirror || images[next][0] * least > 1 || !visible(images[next])) continue;
      if (images[next][0] * 2 ** 14 < 1) exactReflections(scene, next, depth + 1);
      else reflections(images, next, depth + 1);
    }
  }

  const scene = exactScene(one), images = scene.map(toView);
  for (const shape of order) if (visible(images[shape])) visit(images[shape], 0, shape);
  descend(scene, images, -1, 0);
}

export function drawCircleInversion(frame) {
  const { dot } = frame;
  const enamel = createEnamel(frame);
  const least = 2.4 * dot, sparks = [];
  visitInversions(frame, least, ([k, x, y, K], depth, shape) => {
    const radius = 1 / Math.abs(k);
    if (shape === ring && depth === 0) {
      enamel.ground(-x, -y, radius, 0.2, 0.42, -K / 2);
      return;
    }
    const size = Math.min(1, Math.log2(1 + radius / dot / 3) / 5.8);
    if (shape === ring) enamel.disk(x, y, radius, 0.8 - 0.28 * size, 0.5, K / 2);
    else if (shape === pearl) enamel.disk(x, y, radius, 0.95 - 0.25 * size, 0, K / 2);
    else {
      enamel.disk(x, y, radius, 0.98 - 0.72 * Math.min(1, 1.4 * size), depth % 2, K / 2);
      // The smallest mirrors stand for the limit points inside them.
      if (radius < 3.5 * least) sparks.push([x, y, radius]);
    }
  });
  enamel.disks();
  for (const [x, y, radius] of sparks) enamel.spark(x, y, radius, 9 * dot);
}
