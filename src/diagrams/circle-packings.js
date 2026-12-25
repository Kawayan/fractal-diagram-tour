import { createDiskView } from './disk-view.js';
import { createEnamel } from './enamel.js';
import { shadesOf } from './shades.js';

export function fordCircle(numerator, denominator) {
  const radius = 1 / denominator ** 2;
  return { x: 2 * numerator / denominator - 1, y: radius - 0.75, radius };
}

// The gasket from circles of curvature −1 (the outer one), 2, 2 and 3. Every circle is
// [k, X, Y], its curvature and its center times the curvature, all whole numbers.
export const apollonianSeed = [[-1, 0, 0], [2, -1, 0], [2, 1, 0], [3, 0, 2]];

// The other circle that touches a, b and c when d is one.
const reflect = (a, b, c, d) => [2 * (a[0] + b[0] + c[0]) - d[0], 2 * (a[1] + b[1] + c[1]) - d[1], 2 * (a[2] + b[2] + c[2]) - d[2]];
// The circle through the points where a, b and c touch, on the side away from d.
const around = (a, b, c, d) => [0, 1, 2].map((i) => (a[i] + b[i] + c[i] - d[i]) / 2);

// Calls visit(circle) for the circles of the gasket that come within the view and have
// at least the given radius.
export function visitApollonian(diskView, least, visit) {
  const { offsetX, offsetY, reach } = diskView;
  const offset = ([k, x, y]) => Math.hypot(offsetX(k, x), offsetY(k, y));
  const visible = (circle) => circle[0] > 0
    ? offset(circle) <= 1 + circle[0] * reach
    : offset(circle) >= 1 + circle[0] * reach;
  const holdsView = (circle) => circle[0] > 0 && offset(circle) + circle[0] * reach < 1;

  // Fills the gap between a, b and c that is not on the side of d: with a chain of circles
  // that touch both a and b and lead to the point where these touch, and with what lies
  // between the circles of the chain and a or b. The n-th circle of the chain has a closed
  // form, so the part before the view is skipped.
  function fill(a, b, c, d) {
    const touch = a.map((value, i) => value + b[i]), distance = offset(touch) / touch[0], nearby = 4 * reach;
    if (holdsView(a) || holdsView(b)) return;
    // Close to where a and b touch, the gap between them is too narrow for visible circles.
    if (distance < nearby && nearby ** 2 * touch[0] < least) return;
    const link = (n) => [0, 1, 2].map((i) => c[i] + n * (c[i] - d[i]) + n * (n + 1) * (a[i] + b[i]));
    let last = c, previous = d, passes;
    if (distance < reach) {
      // The chain leads into the view.
      passes = (circle, before) => !visible(circle) && !visible(around(a, circle, before, b)) && !visible(around(b, circle, before, a));
    } else if (holdsView(around(a, b, c, d))) {
      // The view lies between the circles of the chain or beyond them.
      passes = (circle, before) => holdsView(around(a, b, circle, before)) && !visible(circle);
    }
    if (passes) {
      let low = 0, high = 1;
      while (passes(link(high), link(high - 1))) {
        // All that is left is too small.
        if (link(high)[0] * least > 1) return;
        [low, high] = [high, 2 * high];
      }
      while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (passes(link(middle), link(middle - 1))) low = middle;
        else high = middle;
      }
      if (low) [last, previous] = [link(low), link(low - 1)];
    }
    while (visible(around(a, b, last, previous))) {
      const next = reflect(a, b, last, previous);
      if (next[0] * least > 1) return;
      if (visible(next)) visit(next);
      fill(b, last, next, a);
      fill(a, last, next, b);
      [last, previous] = [next, last];
    }
  }

  const [outer, left, right, top] = apollonianSeed;
  // The outer circle is the ground of the picture as long as its inside is in view.
  if (offset(outer) >= 1 + reach) return;
  for (const circle of apollonianSeed) if (circle === outer || visible(circle)) visit(circle);
  fill(outer, left, top, right);
  fill(outer, right, top, left);
  fill(left, right, top, outer);
  fill(outer, left, right, top);
}

// Small disks are bright, so that the parts of the gasket where they crowd together glow
// between the dark large ones.
function toneFor(radius) {
  return 0.95 - 0.64 * Math.min(1, Math.log2(1 + radius / 3) / 5.8);
}

function paintDisk({ width, height, unit, dot }, diskView, enamel, [k, x, y], tint) {
  const radius = unit / k, tone = toneFor(radius / dot);
  const bx = diskView.offsetX(k, x), by = diskView.offsetY(k, y);
  enamel.disk(bx, by, radius, tone, tint, radius > 2e4 ? diskView.distance(k, x, y) : 0);
  return { centerX: width / 2 + bx * radius, centerY: height / 2 - by * radius, radius, tone };
}

export function drawApollonian(frame) {
  const { unit, dot, width, height, moving } = frame;
  const diskView = createDiskView(frame);
  const enamel = createEnamel(frame);
  visitApollonian(diskView, (moving ? 1.6 : 0.8) * dot / unit, (circle) => {
    const [k] = circle;
    if (k < 0) {
      const distance = unit > 2e4 ? -diskView.distance(...circle) : 0;
      enamel.ground(-diskView.offsetX(k, circle[1]), -diskView.offsetY(k, circle[2]), unit, toneFor(0), toneFor(0), distance);
      return;
    }
    const { centerX, centerY, radius, tone } = paintDisk(frame, diskView, enamel, circle, k % 2 ? 0 : 1);
    if (radius > 24 * dot && radius < 2 * Math.hypot(width, height)) enamel.label(centerX, centerY, String(k), radius, tone);
  });
  enamel.disks();
  enamel.text();
}

const horizon = -0.75;

// Calls visit(circle, p, q) for the Ford circles of all fractions that come within the view
// and have at least the given radius. A circle is [k, X, Y] as above, with k = q².
export function visitFordCircles(diskView, least, visit) {
  const { offsetX, offsetY, reach } = diskView;
  const circleOf = (p, q) => [q * q, 2 * p * q - q * q, 1 - 0.75 * q * q];
  // Where the fraction lies relative to the center of the view, in exhibit units.
  const position = (p, q) => offsetX(q * q, 2 * p * q - q * q) / (q * q);
  const height = -offsetY(1, horizon);

  function show(p, q) {
    const circle = circleOf(p, q);
    if (Math.hypot(offsetX(circle[0], circle[1]), offsetY(circle[0], circle[2])) <= 1 + circle[0] * reach) visit(circle, p, q);
  }

  // Fills the gap below two touching circles, for a/b < c/d.
  function fill(a, b, c, d) {
    if (position(c, d) < -reach || position(a, b) > reach) return;
    // The circles in the gap are lower than the point where the two touch.
    if (height > reach || height + 2 / (b * b + d * d) < -reach) return;
    const p = a + c, q = b + d;
    if (q * q * least > 1) return;
    show(p, q);
    fillRow(a, b, p, q, 0);
    fillRow(p, q, c, d, 1);
  }

  // Toward either end of the gap the circles form a row that touches the circle at that
  // end. The part of the row before the view is skipped.
  function fillRow(a, b, c, d, side) {
    const [p, q, r, s] = side ? [a, b, c, d] : [c, d, a, b];
    // The n-th member of the row from p/q toward r/s.
    const beyond = (n) => {
      const x = position(p + n * r, q + n * s), radius = 1 / (q + n * s) ** 2;
      return side ? x + radius < -reach : x - radius > reach;
    };
    if (!beyond(1)) {
      fill(a, b, c, d);
      return;
    }
    let low = 1, high = 2;
    while (beyond(high) && (q + high * s) ** 2 * least <= 1) [low, high] = [high, 2 * high];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (beyond(middle)) low = middle;
      else high = middle;
    }
    if (side) fill(p + low * r, q + low * s, r, s);
    else fill(r, s, p + low * r, q + low * s);
  }

  // Whole numbers lie two units apart.
  const middle = -offsetX(1, 0);
  const first = Math.floor((middle - reach + 1) / 2) - 1, last = Math.ceil((middle + reach + 1) / 2) + 1;
  for (let whole = first; whole <= last; whole++) {
    show(whole, 1);
    if (whole < last) fill(whole, 1, whole + 1, 1);
  }
}

export function drawFordCircles(frame) {
  const { context, unit, dot, width, height, palette } = frame;
  const diskView = createDiskView(frame);
  const enamel = createEnamel(frame);
  const shades = shadesOf(palette);
  const level = height / 2 - diskView.offsetY(1, horizon) * unit;
  visitFordCircles(diskView, 0.8 * dot / unit, (circle, p, q) => {
    const { centerX, centerY, radius, tone } = paintDisk(frame, diskView, enamel, circle, q % 2 ? 1 : 0);
    if (radius > 24 * dot && radius < 2 * Math.hypot(width, height)) enamel.fraction(centerX, centerY, p, q, radius, tone);
  });
  enamel.disks();
  if (level < height) {
    // The table below the circles is polished: it mirrors them, more faintly farther down.
    const depth = Math.ceil(Math.min(height - level, level));
    context.save();
    context.beginPath();
    context.rect(0, level, width, height - level);
    context.clip();
    if (depth > 0) {
      context.setTransform(1, 0, 0, -1, 0, 2 * level);
      context.drawImage(context.canvas, 0, Math.max(0, level - depth), width, depth, 0, Math.max(0, level - depth), width, depth);
      context.setTransform(1, 0, 0, 1, 0, 0);
    }
    const veil = context.createLinearGradient(0, level, 0, Math.max(level + 1, height));
    veil.addColorStop(0, shades.rising(0.12, 0.4));
    veil.addColorStop(0.5, shades.rising(0.08, 0.72));
    veil.addColorStop(1, shades.rising(0.05, 0.94));
    context.fillStyle = veil;
    context.fillRect(0, level, width, height - level);
    context.restore();
  }
  context.fillStyle = shades.rising(0.97, 0.7);
  context.fillRect(0, level - dot / 2, width, dot);
  enamel.text();
}
