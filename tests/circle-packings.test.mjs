import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reflectCircle, visitInversions } from '../src/diagrams/circle-inversion.js';
import { apollonianSeed, fordCircle, visitApollonian, visitFordCircles } from '../src/diagrams/circle-packings.js';
import { createDiskView } from '../src/diagrams/disk-view.js';
import { toViewFixed } from '../src/view/classic-view.js';

const frameAt = (x, y, zoom, span) => {
  const level = Math.floor(zoom), shift = (value) => level < 0 ? toViewFixed(value) >> BigInt(-level) : toViewFixed(value) << BigInt(level);
  return { view: { x: shift(x), y: shift(y), level: BigInt(level) }, unit: 720 / span * 2 ** zoom, width: 1280, height: 720 };
};
const reachOf = ({ unit, width, height }) => Math.hypot(width, height) / 2 / unit;
// How far a circle lies from a point, in the units of the exhibit.
const distance = ([k, X, Y], x, y) => Math.hypot(X / k - x, Y / k - y) - 1 / k;

test('neighboring reduced fractions have tangent Ford circles', () => {
  const a = fordCircle(2, 5), b = fordCircle(3, 7);
  assert(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - a.radius - b.radius) < 1e-12);
});

test('the Ford circles in a view are those of all fractions there', () => {
  for (const [x, y, zoom] of [[0, 0, 0], [-0.2360679775, -0.71, 4.4], [0.1, -0.75, 3], [0, -0.745, 7.5]]) {
    const frame = frameAt(x, y, zoom, 3.3), least = 0.8 / frame.unit, reach = reachOf(frame), found = new Map();
    visitFordCircles(createDiskView(frame), least, (circle, p, q) => {
      assert(!found.has(`${p}/${q}`), 'no circle comes twice');
      found.set(`${p}/${q}`, circle);
    });
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    let expected = 0;
    for (let q = 1; q * q * least <= 1; q++) {
      for (let p = Math.floor((x - reach) * q / 2 - q); p <= (x + reach + 1) * q / 2 + q; p++) {
        if (gcd(Math.abs(p), q) !== 1) continue;
        const { x: cx, y: cy, radius } = fordCircle(p, q), gap = Math.hypot(cx - x, cy - y) - radius - reach;
        if (gap > -1e-9 * reach) continue;
        expected++;
        const [k, X, Y] = found.get(`${p}/${q}`) ?? [];
        assert(k === q * q && Math.abs(X / k - cx) < 1e-12 && Math.abs(Y / k - cy) < 1e-12, `${p}/${q} at zoom ${zoom}`);
      }
    }
    assert(expected > 5 && found.size - expected <= 2, `${found.size} circles for ${expected} fractions`);
  }
});

test('four Apollonian circles that touch each other satisfy the theorem of Descartes', () => {
  const found = [];
  visitApollonian(createDiskView(frameAt(0, 0, 0, 2.6)), 1 / 300, (circle) => found.push(circle));
  assert(found.every((circle) => circle.every(Number.isInteger)), 'all numbers are whole');
  const touches = (a, b) => (a[1] * b[0] - b[1] * a[0]) ** 2 + (a[2] * b[0] - b[2] * a[0]) ** 2 === (a[0] + b[0]) ** 2;
  let quadruples = 0;
  for (const [index, circle] of found.entries()) {
    if (index < 4) continue;
    // Each circle fills the gap between three earlier ones.
    const parents = found.slice(0, index).filter((other) => touches(circle, other));
    assert(parents.length >= 3, `${circle} touches ${parents.length} earlier circles`);
    for (const [i, a] of parents.entries()) for (const [j, b] of parents.slice(0, i).entries()) for (const c of parents.slice(0, j)) {
      if (!(touches(a, b) && touches(b, c) && touches(a, c))) continue;
      const curvatures = [a[0], b[0], c[0], circle[0]], sum = curvatures.reduce((one, other) => one + other);
      assert.equal(2 * curvatures.reduce((total, k) => total + k * k, 0), sum * sum);
      quadruples++;
    }
  }
  assert(found.length > 100 && quadruples >= found.length - 4, `${quadruples} quadruples of ${found.length} circles`);
});

test('the Apollonian circles in a view are those of the whole gasket', () => {
  const reflect = (a, b, c, d) => [0, 1, 2].map((i) => 2 * (a[i] + b[i] + c[i]) - d[i]);
  const [outer, left, right, top] = apollonianSeed, all = apollonianSeed.slice(1);
  const queue = [[outer, left, top, right], [outer, right, top, left], [left, right, top, outer], [outer, left, right, top]];
  while (queue.length) {
    const [a, b, c, d] = queue.pop(), next = reflect(a, b, c, d);
    if (next[0] > 12000) continue;
    all.push(next);
    queue.push([b, c, next, a], [a, c, next, b], [a, b, next, c]);
  }
  // Around the points where circles touch, inside a circle, across the rim and in a gap.
  const views = [[0, 0, 0], [0, 0, 5], [0, 0.0004, 5.3], [0.8, 0.6, 5], [0, 0.33334, 4.7], [0.35157, 0.56886, 4.2], [-0.4, 0.1, 3], [0.7, 0.72, 4], [0, 0.16, 2.7]];
  for (const [x, y, zoom] of views) {
    const frame = frameAt(x, y, zoom, 2.6), least = 0.8 / frame.unit, reach = reachOf(frame), found = new Set();
    visitApollonian(createDiskView(frame), least, (circle) => {
      assert(!found.has(String(circle)), 'no circle comes twice');
      found.add(String(circle));
    });
    for (const circle of all) {
      if (circle[0] * least <= 1 && distance(circle, x, y) < 0.999 * reach) assert(found.has(String(circle)), `${circle} at ${x}, ${y}, zoom ${zoom}`);
    }
  }
});

test('contact points of the gasket can be approached to any depth', () => {
  for (const [x, y] of [[0, 0], [0.8, 0.6], [0, 1 / 3], [0.3515775842541436, 0.5688644810057834]]) {
    for (const zoom of [12.3, 25.8, 40]) {
      const frame = frameAt(x, y, zoom, 2.6);
      let count = 0;
      visitApollonian(createDiskView(frame), 0.8 / frame.unit, () => count++);
      assert(count >= 2 && count < 5000, `${count} circles at ${x}, ${y}, zoom ${zoom}`);
    }
  }
});

test('circles keep exact places at high magnification', () => {
  // A circle of the gasket that touches the outer one at (4/5, 3/5).
  const zoom = 40, frame = frameAt(0, 0, zoom, 2.6), diskView = createDiskView({ ...frame, view: { x: (4n * 3n << 48n) * 2n ** 40n / 5n, y: (3n * 3n << 48n) * 2n ** 40n / 5n, level: 40n } });
  assert(Math.abs(diskView.distance(-1, 0, 0)) < 1e-2, 'the view lies on the outer circle');
  const k = 2 ** 20, offset = diskView.offsetX(k, 838861);
  // 838861 / 2^20 − 4/5 is 1 / (5 · 2^20), so in radii the offset is 1/5.
  assert(Math.abs(offset - 0.2) < 1e-15);
});

test('reflecting a circle twice in the same mirror restores it', () => {
  const circleAt = (x, y, radius) => [1 / radius, x / radius, y / radius, (x * x + y * y - radius * radius) / radius];
  const mirror = circleAt(1, -1, 2), original = circleAt(4, -1, 1), image = reflectCircle(original, mirror);
  const same = (one, other) => one.every((value, index) => Math.abs(value - other[index]) < 1e-12);
  // Points at the distances 2 and 4 from the center of the mirror move to 2 and 1.
  assert(same(image.map((value) => Math.sign(image[0]) * value), circleAt(2.5, -1, 0.5)));
  assert(same(reflectCircle(image, mirror), original));
});

test('each reflected mirror holds two mirrors that do not meet, to any depth', () => {
  const frame = frameAt(0, -0.25, -0.21, 3.65), levels = [];
  visitInversions(frame, 0.3, ([k, X, Y], depth, shape) => {
    if (shape < 3) (levels[depth] ??= []).push({ x: X / k, y: Y / k, radius: 1 / k });
  });
  const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.deepEqual(levels.slice(0, 4).map((list) => list.length), [3, 6, 12, 24]);
  for (let depth = 1; depth < 4; depth++) {
    for (const parent of levels[depth - 1]) {
      const inside = levels[depth].filter((child) => apart(parent, child) + child.radius <= parent.radius * (1 + 1e-9));
      assert.equal(inside.length, 2);
      assert(apart(...inside) > inside[0].radius + inside[1].radius);
    }
  }
});

test('the point between three mirrors keeps its circles at any zoom', () => {
  for (const zoom of [5, 20, 38]) {
    const radii = [];
    visitInversions(frameAt(0.1336398840896921, 0.27587106916096238, zoom, 3.65), 1, ([k], depth, shape) => {
      if (shape < 3) radii.push(1 / Math.abs(k));
    });
    assert(radii.length > 20 && radii.length < 2000, `${radii.length} mirrors at zoom ${zoom}`);
    assert(radii.some((radius) => radius > 60 && radius < 720), 'one of them is large');
  }
});
