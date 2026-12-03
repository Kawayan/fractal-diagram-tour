import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { applyMobius, attractingFixedPoint, grandmaGenerators, kleinianGroup, kleinianPresets, traceLimitSet } from '../src/diagrams/kleinian.js';
import { edgeCircle, foldHyperbolic, hyperbolicTilings } from '../src/diagrams/hyperbolic.js';
import { insideMaskitSlice, maskitCusp, maskitTrace, maskitTraces, traceMaskitBoundary } from '../src/diagrams/maskit.js';
import { renderMandelbrot } from '../src/rendering/raster/mandelbrot.js';
import { palettes } from '../src/rendering/palettes.js';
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

test('every preset traces a bounded, finely resolved limit set', () => {
  for (const [preset] of kleinianPresets.entries()) {
    const { anchors } = kleinianGroup(preset);
    assert.equal(anchors.length, 4);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    const firsts = new Set();
    const arcs = traceLimitSet(preset, 0.01, (points, depth, first) => {
      firsts.add(first);
      for (const [x, y] of points) {
        assert(Number.isFinite(x) && Number.isFinite(y));
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }, { maxDepth: 240, maxArcs: 200000 });
    assert(arcs > 500 && arcs < 200000, `preset ${preset} traced ${arcs} arcs`);
    assert.deepEqual([...firsts].sort(), [0, 1, 2, 3]);
    assert(right - left < 5 && bottom - top < 5, `preset ${preset} stays within the default view`);
  }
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
    const { depthLabel, depthValue } = diagrams[name];
    assert.equal(depthLabel, '反復数の設定');
    assert(depthValue(2) > depthValue(0));
  }
});

test('Maskit cusps make their Farey word parabolic and trace the boundary in order', () => {
  // Small cases from the trace polynomials: tr W_{1/2} = −μ² − 2μ − 2 = 2 at μ = −1 + √3 i.
  const half = maskitCusp(1, 2, [-1, 2]);
  assert(near(half, [-1, Math.sqrt(3)], 1e-12));
  for (const [p, q] of [[1, 3], [2, 5], [21, 55]]) {
    const mu = maskitCusp(p, q, [-2 * p / q, 2]);
    assert(near(maskitTrace(mu, p, q)[0], [2, 0], 1e-8), `${p}/${q} is parabolic`);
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

test('a group picked on the Maskit slice matches the slice generators and has a bounded limit set', () => {
  const { ta, tb } = maskitTraces([-0.02, 1.95]);
  assert.deepEqual([ta, tb], [kleinianPresets[1].ta, kleinianPresets[1].tb]);
  let extent = 0;
  const arcs = traceLimitSet({ preset: 3, mx: -412000, my: 1803000 }, 0.01, (points) => {
    for (const [x, y] of points) extent = Math.max(extent, Math.abs(x), Math.abs(y));
  }, { maxDepth: 240, maxArcs: 200000 });
  assert(arcs > 500 && arcs < 200000 && extent < 3, `${arcs} arcs within ${extent}`);
});

test('hyperbolic tilings fold every disk point into the central triangle', () => {
  for (const [index, { p, q }] of hyperbolicTilings.entries()) {
    const circle = edgeCircle(p, q);
    // The edge circle is orthogonal to the unit circle.
    assert(Math.abs(circle.center ** 2 - circle.radius ** 2 - 1) < 1e-12, `tiling ${index}`);
    for (const [x, y] of [[0.1, 0.05], [0.7, -0.3], [-0.5, 0.86], [0.99, 0.01]]) {
      const folded = foldHyperbolic(x, y, p, circle);
      assert(folded.y >= 0 && Math.atan2(folded.y, folded.x) <= Math.PI / p + 1e-12);
      assert(Math.hypot(folded.x - circle.center, folded.y) >= circle.radius - 1e-12);
    }
    assert.equal(foldHyperbolic(0.6, 0.8, p, circle), null);
    // Farther from the center, more edges lie between a point and the central polygon.
    assert(foldHyperbolic(0.999, 0, p, circle).inversions > foldHyperbolic(0.5, 0, p, circle).inversions);
  }
});

test('Nova and Magnet fractals draw both settled and unsettled regions', async () => {
  for (const [name, x] of [['nova', 0], ['magnet', 1.35]]) {
    const view = { x: BigInt(Math.round(x * 3 * 2 ** 48)), y: 0n, level: 0n, phase: 0 };
    const buffer = await renderMandelbrot({ name, options: {}, view, scale: 4, palette: palettes[0].escape,
      width: 48, height: 36, preview: true }, () => true);
    const colors = new Set(new Uint32Array(buffer));
    assert(colors.size > 20, `${name} uses ${colors.size} colors`);
  }
});
