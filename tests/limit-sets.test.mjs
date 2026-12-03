import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { applyMobius, attractingFixedPoint, grandmaGenerators, kleinianGroup, kleinianPresets, traceLimitSet } from '../src/diagrams/kleinian.js';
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
  for (const [diagram, options] of [['kleinian', { preset: 2 }], ['quatjulia', { ...initialExhibitOptions('quatjulia'), slice: -35 }]]) {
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
