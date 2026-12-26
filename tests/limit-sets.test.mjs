import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { grandmaGenerators, kleinianGroup, kleinianPresets, traceLimitSet } from '../src/diagrams/kleinian.js';
import { applyMobius, attractingFixedPoint, closeness, moveCircle } from '../src/diagrams/mobius.js';
import { commonReflections, edgeCircle, foldHyperbolic, hyperbolicTilings } from '../src/diagrams/hyperbolic.js';
import { passBy, row } from '../src/diagrams/maskit-picture.js';
import { insideMaskitSlice, maskitCusp, maskitTrace, maskitTraces, traceMaskitBoundary } from '../src/diagrams/maskit.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { palettes } from '../src/rendering/palettes.js';
import { optionTexts } from '../src/ui/option-texts.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

const add = ([a, b], [c, d]) => [a + c, b + d];
const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const trace = ([a, , , d]) => add(a, d);
const determinant = ([a, b, c, d]) => add(mul(a, d), mul(b, c).map((value) => -value));
const compose = ([a1, b1, c1, d1], [a2, b2, c2, d2]) => [add(mul(a1, a2), mul(b1, c2)), add(mul(a1, b2), mul(b1, d2)),
  add(mul(c1, a2), mul(d1, c2)), add(mul(c1, b2), mul(d1, d2))];
const near = ([a, b], [c, d], tolerance = 1e-9) => Math.hypot(a - c, b - d) < tolerance;

test("Grandma's recipe keeps the traces and makes the commutator parabolic", () => {
  for (const { ta, tb, sign } of kleinianPresets) {
    const [a, b, A, B] = grandmaGenerators(ta, tb, sign);
    for (const map of [a, b]) assert(near(determinant(map), [1, 0]), 'generators lie in SL(2, C)');
    assert(near(trace(a), ta));
    assert(near(trace(b), tb));
    assert(near(compose(a, A)[0], [1, 0]) && near(compose(a, A)[1], [0, 0]), 'A is the inverse of a');
    // The commutator abAB has trace -2, so the limit set is a single connected curve.
    assert(near(trace([a, b, A, B].reduce(compose)), [-2, 0], 1e-8));
  }
});

test('the attracting fixed point is fixed and pulls nearby points in', () => {
  const { ta, tb, sign } = kleinianPresets[0];
  const [a] = grandmaGenerators(ta, tb, sign);
  const fixed = attractingFixedPoint(a);
  assert(near(applyMobius(a, fixed), fixed));
  const start = add(fixed, [1e-3, 1e-3]);
  const image = applyMobius(a, start);
  assert(Math.hypot(image[0] - fixed[0], image[1] - fixed[1]) < Math.hypot(start[0] - fixed[0], start[1] - fixed[1]));
});

test('the new exhibits share their preset and slice', () => {
  for (const [diagram, options] of [['kleinian', { preset: 2, mx: 0, my: 1950000 }], ['kleinian', { preset: 3, mx: -412000, my: 1803000 }],
    ['hyperbolic', { tiling: 2 }], ['quatjulia', { ...initialExhibitOptions('quatjulia'), slice: -35 }]]) {
    const camera = { x: 0n, y: 0n, level: 0n, phase: 0 };
    const hash = encodeSharedView(diagram, 0, camera, options);
    assert.deepEqual(decodeSharedView(hash, diagrams, 8).options, options);
  }
  assert.equal(decodeSharedView(encodeSharedView('quatjulia', 0, { x: 0n, y: 0n, level: 0n, phase: 0 },
    { ...initialExhibitOptions('quatjulia'), slice: 61 }), diagrams, 8), undefined);
  for (const name of ['bulb', 'box', 'quatjulia']) {
    const { depthValue } = diagrams[name];
    assert.equal(optionTexts[name].depth.label, '反復数');
    assert(depthValue(2) > depthValue(0));
  }
});

test('Maskit cusps make their Farey word parabolic and trace the boundary in order', () => {
  // Small cases from the trace polynomials: tr W_{1/2} = −μ² − 2μ − 2 = 2 at μ = −1 + √3 i.
  const half = maskitCusp(1, 2, [-1, 2]);
  assert(near(half, [-1, Math.sqrt(3)], 1e-12));
  for (const [p, q] of [[1, 3], [2, 5], [21, 55]]) {
    const mu = maskitCusp(p, q, [-2 * p / q, 2]);
    assert(near(maskitTrace(mu, p, q), [2, 0], 1e-8), `${p}/${q} is parabolic`);
  }
  // The boundary of one period runs from μ = 2i to μ = −2 + 2i and stays between heights 1.6 and 2.
  const points = [];
  traceMaskitBoundary((mu) => points.push(mu), () => true, 60);
  assert.deepEqual(points[0], [0, 2]);
  assert(near(points.at(-1), [-2, 2]));
  assert(points.length > 1000);
  for (const [x, y] of points) assert(x <= 1e-12 && x >= -2 - 1e-12 && y > 1.6 && y <= 2);
  assert(insideMaskitSlice([-0.7, 1.7]) && insideMaskitSlice([2.3, 2.1]));
  assert(!insideMaskitSlice([-0.7, 1.55]) && !insideMaskitSlice([0, 1.9]));
});

test('the traces of long words come with their derivatives from few steps', () => {
  // The words of a Farey path one step at a time: tr LR = tr L tr R − tr L⁻¹R.
  const plain = (mu, p, q) => {
    let left = [mu[1], -mu[0]], right = [2, 0], across = [mu[1], 2 - mu[0]], [a, b, c, d] = [0, 1, 1, 0];
    for (;;) {
      const middle = add(mul(left, right), across.map((value) => -value)), m = a + c, n = b + d;
      if (m * q === p * n) return middle;
      if (m * q > p * n) [across, right, c, d] = [right, middle, m, n];
      else [across, left, a, b] = [left, middle, m, n];
    }
  };
  for (const [p, q] of [[1, 1], [1, 2], [2, 5], [21, 55], [1, 90], [89, 90], [40, 121]]) {
    const mu = [-0.9, 1.9], h = 1e-7, [re, im, dre, dim] = maskitTrace(mu, p, q), expected = plain(mu, p, q);
    const size = Math.hypot(...expected);
    assert(near([re, im], expected, 1e-12 * size), `tr W ${p}/${q}`);
    const ahead = plain([mu[0] + h, mu[1]], p, q), behind = plain([mu[0] - h, mu[1]], p, q);
    const slope = [0, 1].map((axis) => (ahead[axis] - behind[axis]) / 2 / h);
    assert(near(slope, [dre, dim], 1e-4 * Math.hypot(dre, dim)), `derivative of tr W ${p}/${q}`);
  }
});

const pickedGroup = { preset: 3, mx: -412000, my: 1803000 };

test('a group picked on the Maskit slice has the traces of the slice generators', () => {
  const { ta, tb } = maskitTraces([-0.02, 1.95]);
  assert.deepEqual([ta, tb], [kleinianPresets[1].ta, kleinianPresets[1].tb]);
  const [a, b] = kleinianGroup(pickedGroup).generators;
  assert(near(trace(a), [1.803, 0.412]) && near(trace(b), [2, 0]));
  // Older links may hold a point below the slice, where the pearls would overlap.
  const [lifted] = kleinianGroup({ preset: 3, mx: 0, my: 1950000 }).generators, [re, im] = trace(lifted);
  assert(re >= 2 && re < 2.01 && Math.abs(im) < 1e-9);
});

test('every limit set is one closed curve, traced in order and within the default view', () => {
  for (const group of [0, 1, 2, pickedGroup]) {
    const ends = [];
    // Where two round loops touch, arcs that are too small to see are left out.
    traceLimitSet(group, 0.01, { arc: (x0, y0, x1, y1, x2, y2) => ends.push([x0, y0], [x2, y2]) });
    assert(ends.length > 1000);
    for (let index = 1; index < ends.length; index += 2) {
      assert(near(ends[index], ends[(index + 1) % ends.length], 0.01), `the arcs of ${JSON.stringify(group)} are joined`);
    }
    assert(ends.every(([x, y]) => Math.abs(x) < 1.5 && Math.abs(y) < 2.5));
  }
});

test('pearls touch each other and never overlap', () => {
  const circle = [2, 0.6, -0.4, -0.24], [map] = kleinianGroup(1).generators;
  const [k, X, Y, K] = moveCircle(map, circle);
  for (const angle of [0, 1, 2]) {
    const [x, y] = applyMobius(map, [0.3 + 0.5 * Math.cos(angle), -0.2 + 0.5 * Math.sin(angle)]);
    assert(Math.abs(k * (x * x + y * y) - 2 * (X * x + Y * y) + K) < 1e-12, 'the image of a point lies on the image of its circle');
  }
  for (const group of [0, 1, 2, pickedGroup]) {
    const pearls = [];
    traceLimitSet(group, 0.02, { pearl: (...pearl) => { if (Math.abs(pearl[0]) < 40) pearls.push(pearl); } });
    let contacts = 0;
    for (const [index, one] of pearls.entries()) {
      for (const other of pearls.slice(0, index)) {
        const close = closeness(one, other);
        assert(close < -1 + 1e-6, `overlapping pearls in ${JSON.stringify(group)}`);
        if (close > -1 - 1e-6) contacts++;
      }
    }
    assert(contacts > 20, `${contacts} contacts`);
  }
});

test('leaving out hidden arcs does not change what is seen', () => {
  // A window around the double spiral of the second preset.
  const seen = ([k, X, Y]) => Math.hypot(X, Y) <= 1 + Math.abs(k) * 0.4, tolerance = 0.004;
  const list = (hidden) => {
    const pearls = [];
    traceLimitSet(1, tolerance, { hidden, pearl: (...pearl) => { if (pearl[0] * tolerance < 1 && seen(pearl)) pearls.push(pearl.slice(0, 3).map((value) => value.toFixed(6)).join()); } });
    return pearls.sort();
  };
  // An arc reaches out of the box around its points by up to 4.1 times the size of the box.
  const hidden = (left, bottom, right, top) => {
    const margin = 0.4 + 4.5 * Math.max(right - left, top - bottom);
    return left > margin || right < -margin || bottom > margin || top < -margin;
  };
  const all = list(() => false);
  assert(all.length > 100);
  assert.deepEqual(list(hidden), all);
});

test('a row of traces is passed by in one step', () => {
  for (const [t, limit] of [[[2.0004, 0.0009, 0.4, -1.2], 90], [[2.001, -0.002, 1, 0.3], 70], [[1.7, 0.2, 0.5, 0.8], 12], [[3, -0.6, -1, 2], 40]]) {
    let first = [0.8, 1.1, 0.7, -0.3], before = [0.7, 1.05, -0.2, 0.4];
    const count = passBy(...first, ...before, ...t, limit);
    assert(count > 0);
    for (let step = 0; step < count; step++) {
      const product = [...mul(t, first), ...add(mul(t.slice(2), first), mul(t, first.slice(2)))];
      [first, before] = [product.map((value, index) => value - before[index]), first];
    }
    const wanted = [...first, ...before], size = Math.hypot(...wanted), found = Math.hypot(...row);
    for (const [index, value] of wanted.entries()) assert(Math.abs(value / size - row[index] / found) < 1e-9);
  }
});

test('hyperbolic tilings fold every point of the disk into the central triangle without distortion', () => {
  const distance = ([x, y], [u, v]) => Math.acosh(1 + 2 * ((x - u) ** 2 + (y - v) ** 2) / (1 - x * x - y * y) / (1 - u * u - v * v));
  for (const { p, q, label } of hyperbolicTilings) {
    const side = edgeCircle(p, q), fold = (x, y) => foldHyperbolic(x, y, side, {});
    // The edge circle is orthogonal to the unit circle and meets the line through the vertex at angle π/q.
    assert(Math.abs(side.center ** 2 - side.radius ** 2 - 1) < 1e-12, label);
    assert(Math.abs(side.center * side.sin / side.radius - Math.cos(Math.PI / q)) < 1e-12, label);
    for (const [x, y] of [[0.1, 0.05], [0.7, -0.3], [-0.5, 0.86], [0.99, 0.01]]) {
      const folded = fold(x, y);
      assert(folded.y >= 0 && Math.atan2(folded.y, folded.x) <= Math.PI / p + 1e-9);
      assert(Math.hypot(folded.x - side.center, folded.y) >= side.radius - 1e-9);
      // Reflections keep hyperbolic distances, and the turn tells how directions change.
      const step = 1e-5 * (1 - x * x - y * y);
      for (const [dx, dy] of [[step, 0], [0, step]]) {
        const near = fold(x + dx, y + dy);
        if (near.inversions !== folded.inversions || near.orientation !== folded.orientation) continue;
        const before = distance([x, y], [x + dx, y + dy]), after = distance([folded.x, folded.y], [near.x, near.y]);
        assert(Math.abs(after / before - 1) < 1e-3, `${label}: ${after / before}`);
        const along = (near.x - folded.x) / Math.hypot(near.x - folded.x, near.y - folded.y);
        assert(Math.abs(along - (dx * folded.turnX + dy * folded.turnY) / step) < 1e-3, label);
      }
    }
    // Farther from the center, more edges lie between a point and the central polygon.
    assert(fold(0.999, 0).inversions > fold(0.5, 0).inversions);
  }
});

test('the reflections shared by a small view give the same fold as those of each point', () => {
  for (const { p, q, label } of hyperbolicTilings) {
    const side = edgeCircle(p, q), x = 0.6, y = 0.799, reach = 1e-4, map = commonReflections(x, y, reach, side);
    assert(map.inversions > 0);
    for (let index = 0; index < 50; index++) {
      const dx = reach * Math.sqrt(index / 50) * Math.cos(2.4 * index), dy = reach * Math.sqrt(index / 50) * Math.sin(2.4 * index);
      const v = map.orientation * dy, up = mul([map.bx, map.by], [dx, v]), down = add([1, 0], mul([map.cx, map.cy], [dx, v]));
      const size = down[0] ** 2 + down[1] ** 2, [ux, uy] = mul(up, [down[0] / size, -down[1] / size]);
      const shared = foldHyperbolic(map.ax + ux, map.ay + uy, side, {}, map.inversions, map.orientation);
      const alone = foldHyperbolic(x + dx, y + dy, side, {});
      assert(near([shared.x, shared.y], [alone.x, alone.y], 1e-8), label);
      assert.deepEqual([shared.inversions, shared.orientation], [alone.inversions, alone.orientation]);
    }
  }
});

test('the rim of the hyperbolic disk mirrors the tiling', () => {
  const side = edgeCircle(7, 3);
  for (let index = 0; index < 200; index++) {
    const radius = 0.2 + 0.79 * (index * 0.7548776662 % 1), angle = index * 2.399963;
    const x = radius * Math.cos(angle), y = radius * Math.sin(angle), square = x * x + y * y;
    const inside = foldHyperbolic(x, y, side, {}), outside = foldHyperbolic(x / square, y / square, side, {});
    assert(near([inside.x, inside.y], [outside.x, outside.y]));
    assert.equal(outside.inversions, inside.inversions);
    assert.equal(outside.orientation, -inside.orientation);
  }
});

test('the slice and the hyperbolic tiling use a wide range of tones, also far in', async () => {
  for (const [name, x, y, zoom] of [['maskit', 0, 0.22, 1], ['maskit', -0.7056734967963210, -0.1331133547326770, 28], ['hyperbolic', 0, 0, 0], ['hyperbolic', 0.6, 0.8, 34]]) {
    const view = { x: toViewFixed(x) << BigInt(zoom), y: toViewFixed(y) << BigInt(zoom), level: BigInt(zoom), phase: 0 };
    const buffer = await renderRaster({ name, options: initialExhibitOptions(name), view, scale: diagrams[name].span, palette: palettes[0],
      width: 120, height: 80, dot: 1, pass: 1 }, () => true);
    const pixels = new Uint8Array(buffer), greens = new Set();
    for (let at = 1; at < pixels.length; at += 4) greens.add(pixels[at]);
    assert(greens.size > 60, `${name} at zoom ${zoom} has ${greens.size} tones`);
  }
});

test('Nova and Magnet fractals draw both settled and unsettled regions', async () => {
  for (const [name, x] of [['nova', 0], ['magnet', 1.35]]) {
    const view = { x: BigInt(Math.round(x * 3 * 2 ** 48)), y: 0n, level: 0n, phase: 0 };
    const buffer = await renderRaster({ name, options: {}, view, scale: 4, palette: palettes[0],
      width: 48, height: 36, pass: 0 }, () => true);
    const colors = new Set(new Uint32Array(buffer));
    assert(colors.size > 20, `${name} uses ${colors.size} colors`);
  }
});
