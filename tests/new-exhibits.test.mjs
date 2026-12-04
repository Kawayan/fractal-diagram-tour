import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { harperBands } from '../src/diagrams/hofstadter.js';
import { alternatingLyapunov } from '../src/diagrams/lyapunov.js';
import { logisticOrbit } from '../src/diagrams/logistic-bifurcation.js';
import { projectTribonacci, tribonacciPrefix } from '../src/diagrams/rauzy.js';
import { subdividePinwheel } from '../src/diagrams/pinwheel.js';
import { ammannBeenkerSeed, subdivideAmmannBeenker } from '../src/diagrams/ammann-beenker.js';
import { takagiAt, takagiVertices } from '../src/diagrams/takagi.js';
import { lorenzDerivative, lorenzDuration, lorenzStep, lorenzTrajectory } from '../src/diagrams/lorenz.js';
import { createGumowskiMiraOrbit, gumowskiMiraBurnIn, gumowskiMiraParameters, gumowskiMiraStep } from '../src/diagrams/gumowski-mira.js';
import { circleInversionLevels, invertCircle } from '../src/diagrams/circle-inversion.js';
import { drawApollonian, drawPenrose, fordCircle, getExhibitPath } from '../src/diagrams/geometric-exhibits.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { dlaPanels } from '../src/view/dla-layout.js';
import { renderMandelbrot } from '../src/rendering/raster/mandelbrot.js';
import { palettes } from '../src/rendering/palettes.js';
import { growDla, measureDla } from '../src/diagrams/dla.js';
import { automatonRows } from '../src/diagrams/point-exhibits.js';
import { dlaMeasureMinParticles, measureDlaDimension } from '../src/diagrams/dla-dimension.js';
import { advanceCca, ccaBox, ccaParticles, createCcaState } from '../src/diagrams/cca.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

test('logistic map reaches a fixed point, period doubling and the period-three window', () => {
  for (const [r, period] of [[2.8, 1], [3.2, 2], [3.5, 4], [3.83, 3]]) {
    const orbit = [];
    logisticOrbit(r, 2048, 24, (x) => orbit.push(x));
    assert.equal(orbit.length, 24);
    assert.equal(new Set(orbit.map((x) => x.toFixed(9))).size, period, `r = ${r}`);
    assert(orbit.slice(period).every((x, index) => Math.abs(x - orbit[index]) < 1e-10));
    if (period === 1) assert(Math.abs(orbit[0] - (1 - 1 / r)) < 1e-10);
  }
});

test('space-filling curve generations visit every grid point and Moore closes with one unit step', () => {
  for (const [name, count] of [['hilbert', 64], ['moore', 65], ['peano', 729], ['levy', 9]]) {
    const path = getExhibitPath(name, 3);
    assert.equal(path.length, count);
    const distinct = new Set(path.map((point) => point.map((value) => Math.round(value * 1e9)).join(',')));
    assert.equal(distinct.size, name === 'moore' ? count - 1 : count);
    const step = Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]);
    for (let i = 1; i < path.length; i++) {
      assert(Math.abs(Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) - step) < 1e-10);
    }
    if (name === 'moore') assert.deepEqual(path[0], path.at(-1));
  }
});

test('neighboring reduced fractions have tangent Ford circles', () => {
  const a = fordCircle(2, 5);
  const b = fordCircle(3, 7);
  assert(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - a.radius - b.radius) < 1e-12);
});

test('Penrose refinement preserves the covered area in both tiling modes', () => {
  const previous = globalThis.Path2D;
  globalThis.Path2D = class {
    area = 0;
    points = [];
    moveTo(x, y) { this.points = [[x, y]]; }
    lineTo(x, y) { this.points.push([x, y]); }
    closePath() {
      const [[ax, ay], [bx, by], [cx, cy]] = this.points;
      this.area += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    }
  };
  try {
    for (const [mode, side] of [[0, 7], [1, 4.4]]) {
      let area = 0;
      drawPenrose({ fill: (path) => { area += path.area; }, stroke() {} }, mode, (x, y) => [x, y],
        () => true, ['', '', '']);
      const expected = 2 * side ** 2 * Math.sin(Math.PI / 5) / (1 + Math.sqrt(5));
      assert(Math.abs(area - expected) < 1e-8);
    }
  } finally {
    globalThis.Path2D = previous;
  }
});

test('pinwheel covers both orientations with five similar, non-overlapping triangles', () => {
  const sub = ([ax, ay], [bx, by]) => [ax - bx, ay - by];
  const dot = ([ax, ay], [bx, by]) => ax * bx + ay * by;
  const cross = ([ax, ay], [bx, by]) => ax * by - ay * bx;
  const edges = (triangle) => triangle.map((point, i) => sub(triangle[(i + 1) % 3], point));
  const signedArea = ([a, b, c]) => cross(sub(b, a), sub(c, a)) / 2;
  const epsilon = 1e-9;

  for (const mirror of [1, -1]) {
    const parent = [[4, 2], [5, 0], [0, 0]].map(([x, y]) => [mirror * x, y]);
    const children = subdividePinwheel(parent);
    const area = signedArea(parent);
    assert.equal(children.length, 5);
    assert.equal(children.filter((tile) => Math.sign(signedArea(tile)) === Math.sign(area)).length, 2);
    for (const [i, tile] of children.entries()) {
      const [a, b, c] = tile;
      assert(Math.abs(Math.abs(signedArea(tile)) - Math.abs(area) / 5) < epsilon);
      assert(Math.abs(dot(sub(b, a), sub(c, a))) < epsilon);
      assert(Math.abs(Math.hypot(...sub(b, a)) - 1) < epsilon);
      assert(Math.abs(Math.hypot(...sub(c, a)) - 2) < epsilon);
      for (const vertex of tile) {
        assert(edges(parent).every((edge, index) =>
          Math.sign(area) * cross(edge, sub(vertex, parent[index])) >= -epsilon));
      }
      for (const other of children.slice(i + 1)) {
        const separated = [...edges(tile), ...edges(other)].some(([dx, dy]) => {
          const axis = [-dy, dx];
          const first = tile.map((vertex) => dot(vertex, axis));
          const second = other.map((vertex) => dot(vertex, axis));
          return Math.max(...first) <= Math.min(...second) + epsilon || Math.max(...second) <= Math.min(...first) + epsilon;
        });
        assert(separated, 'Child triangle interiors overlap');
      }
    }
  }
});

const polygonEdges = (polygon) => polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
const difference = ([ax, ay], [bx, by]) => [ax - bx, ay - by];
const crossProduct = ([x, y], [u, v]) => x * v - y * u;
const polygonArea = (polygon) => polygonEdges(polygon).reduce((sum, [a, b]) => sum + crossProduct(a, b), 0) / 2;

test('Ammann–Beenker substitution partitions both prototiles after rotation and reflection', () => {
  const s = Math.SQRT1_2;
  const rhombus = [[0, 0], [1, 0], [1 + s, s], [s, s]];
  const halfSquare = [[0, 0], [0, 1], [1, 1]];
  const epsilon = 1e-9;
  const side = 1 / (1 + Math.SQRT2);
  for (const [shape, rhombi, halves] of [[rhombus, 3, 4], [halfSquare, 2, 3]]) {
    for (const mirror of [1, -1]) {
      const parent = shape.map(([x, y]) => [2 + (mirror * x - y) * s, -3 + (mirror * x + y) * s]);
      const children = subdivideAmmannBeenker(parent);
      const area = polygonArea(parent);
      assert.equal(children.filter((tile) => tile.length === 4).length, rhombi);
      assert.equal(children.filter((tile) => tile.length === 3).length, halves);
      assert(Math.abs(children.reduce((sum, tile) => sum + Math.abs(polygonArea(tile)), 0) - Math.abs(area)) < epsilon);
      for (const [index, tile] of children.entries()) {
        for (const [edge, [a, b]] of polygonEdges(tile).entries()) {
          const length = tile.length === 3 && edge === 2 ? side * Math.SQRT2 : side;
          assert(Math.abs(Math.hypot(...difference(a, b)) - length) < epsilon);
          assert(polygonEdges(parent).every(([p, q]) =>
            Math.sign(area) * crossProduct(difference(q, p), difference(a, p)) >= -epsilon));
        }
        for (const other of children.slice(index + 1)) {
          const separated = [...polygonEdges(tile), ...polygonEdges(other)].some(([a, b]) => {
            const axis = difference(b, a);
            const first = tile.map((point) => crossProduct(axis, point));
            const second = other.map((point) => crossProduct(axis, point));
            return Math.max(...first) <= Math.min(...second) + epsilon || Math.max(...second) <= Math.min(...first) + epsilon;
          });
          assert(separated, 'Child tile interiors overlap');
        }
      }
    }
  }
});

test('Ammann–Beenker patch has an eight-rhombus star and pairs half squares in its interior', () => {
  const patch = ammannBeenkerSeed.flatMap(subdivideAmmannBeenker)
    .flatMap(subdivideAmmannBeenker).flatMap(subdivideAmmannBeenker);
  const atOrigin = ([x, y]) => Math.hypot(x, y) < 1e-9;
  const star = patch.filter((tile) => tile.some(atOrigin));
  assert.equal(star.length, 8);
  assert(star.every((tile) => tile.length === 4));

  const pointKey = (point) => point.map((x) => Math.round(x * 1e8)).join(',');
  const key = (a, b) => [pointKey(a), pointKey(b)].sort().join(':');
  const onEdge = (p, [a, b]) => {
    const edge = difference(b, a);
    const relative = difference(p, a);
    const offset = edge[0] * relative[0] + edge[1] * relative[1];
    return Math.abs(crossProduct(edge, relative)) < 1e-9 && offset >= -1e-9 && offset <= 1 + 1e-9;
  };
  const outside = ammannBeenkerSeed.flatMap((tile) => polygonEdges(tile).slice(1, 3));
  const edges = new Map();
  for (const tile of patch) {
    for (const [a, b] of polygonEdges(tile)) {
      const id = key(a, b);
      const edge = edges.get(id) ?? { a, b, count: 0 };
      edge.count++;
      edges.set(id, edge);
    }
  }
  for (const { a, b, count } of edges.values()) {
    assert.equal(count, outside.some((edge) => onEdge(a, edge) && onEdge(b, edge)) ? 1 : 2);
  }
  const halfSquares = new Map();
  for (const [a, corner, b] of patch.filter((tile) => tile.length === 3)) {
    const id = key(a, b);
    const side = Math.sign(crossProduct(difference(b, a), difference(corner, a)));
    const direction = pointKey(a) < pointKey(b) ? side : -side;
    const pair = halfSquares.get(id) ?? [];
    pair.push(direction);
    halfSquares.set(id, pair);
  }
  for (const [id, pair] of halfSquares) {
    assert.equal(pair.length, edges.get(id).count);
    if (pair.length === 2) assert.equal(pair[0], -pair[1]);
  }
});

test('Takagi midpoint refinement agrees with the triangular-wave sum', () => {
  assert.deepEqual([...takagiVertices(1)], [0, 0.5, 0]);
  for (const terms of [1, 2, 8, 14]) {
    const vertices = takagiVertices(terms);
    assert.equal(vertices.length, 2 ** terms + 1);
    for (const x of [0, 1 / 9, 1 / 4, 1 / 3, 1 / 2, 1]) {
      let sum = 0;
      for (let k = 0; k < terms; k++) {
        const u = x * 2 ** k;
        sum += Math.abs(u - Math.round(u)) * 2 ** -k;
      }
      assert(Math.abs(takagiAt(x, terms) - sum) < 1e-12);
      assert(Math.abs(takagiAt(x, terms) - takagiAt(1 - x, terms)) < 1e-12);
    }
  }
  assert(Math.abs(takagiAt(1 / 3, 14) - 2 / 3) < 2 ** -14);
});

test('Gumowski–Mira uses the new x when updating y', () => {
  const expected = [
    [-0.012277227722772288, -0.09466712761870746],
    [-0.09009125290075556, 0.07085677452222236],
    [0.1300030332181032, 0.08462575748974287],
  ];
  let x = 0.1, y = 0;
  for (const [expectedX, expectedY] of expected) {
    [x, y] = gumowskiMiraStep(x, y, -0.4);
    assert(Math.abs(x - expectedX) < 1e-14);
    assert(Math.abs(y - expectedY) < 1e-14);
  }
});

test('Gumowski–Mira presets give distinct, reproducible, bounded bands', () => {
  const fingerprints = gumowskiMiraParameters.map((mu) => {
    const first = createGumowskiMiraOrbit(mu);
    const repeat = createGumowskiMiraOrbit(mu);
    for (let i = 0; i < gumowskiMiraBurnIn; i++) {
      first();
      repeat();
    }
    const bins = new Set();
    for (let i = 0; i < 130000; i++) {
      const [x, y, tint] = first();
      assert(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 2 && Math.abs(y) < 2);
      assert(tint >= 0 && tint <= 1);
      if (i < 20) assert.deepEqual([x, y, tint], repeat());
      if (i >= 110000) bins.add(`${Math.floor(x * 40)},${Math.floor(y * 40)}`);
    }
    assert(bins.size > 250, `μ = ${mu} should still trace a band after a long orbit`);
    return [...bins].sort().join(';');
  });
  assert.equal(new Set(fingerprints).size, gumowskiMiraParameters.length);
});

test('Lorenz integration agrees over short times when the step is halved', () => {
  assert.deepEqual(lorenzDerivative([1, 1, 1]), [0, 26, 1 - 8 / 3]);
  const iterate = (initial, dt) => {
    let point = initial;
    for (let i = 0; i < Math.round(1 / dt); i++) point = lorenzStep(point, dt);
    return point;
  };
  const coarse = iterate([1, 1, 1], 0.01);
  const fine = iterate([1, 1, 1], 0.005);
  assert(Math.hypot(...coarse.map((value, i) => value - fine[i])) < 0.001);
  const reflected = iterate([-1, -1, 1], 0.01);
  assert.deepEqual(reflected, [-coarse[0], -coarse[1], coarse[2]]);
  assert.deepEqual(iterate([1, 1, 1], 0.01), coarse);
});

test('the Lorenz display trajectory stays bounded and visits both wings', () => {
  const vertices = lorenzTrajectory();
  let left = 0, right = 0;
  assert.equal(vertices.length, 3 * (lorenzDuration / 0.01 + 1));
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
    // With the renderer's scale, the orbit remains in front of the closest camera.
    assert(Math.hypot(x, y, z - 26) < 36);
    if (x > 10) right++;
    if (x < -10) left++;
  }
  assert(left > 300 && right > 300);
});

test('inverting a circle twice in the same mirror restores it', () => {
  const mirror = { x: 1, y: -1, radius: 2 };
  const original = { x: 4, y: -1, radius: 1 };
  const image = invertCircle(original, mirror);
  assert.deepEqual(image, { x: 2.5, y: -1, radius: 0.5 });
  assert.deepEqual(invertCircle(image, mirror), original);
});

test('three disjoint mirrors produce two nested circles per parent through depth eight', () => {
  const levels = circleInversionLevels();
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const roots = levels[0];
  assert.equal(levels.length, 9);
  for (const [index, root] of roots.entries()) {
    for (const other of roots.slice(index + 1)) assert(distance(root, other) > root.radius + other.radius);
  }
  for (let depth = 1; depth < levels.length; depth++) {
    const parents = levels[depth - 1];
    const children = levels[depth];
    assert.equal(children.length, 2 * parents.length);
    for (const parent of parents) {
      const inside = children.filter((child) => distance(parent, child) + child.radius <= parent.radius + 1e-12);
      assert.equal(inside.length, 2);
      assert(inside.every((child) => child.radius > 0 && child.radius < parent.radius));
      assert(distance(...inside) > inside[0].radius + inside[1].radius);
    }
  }
  assert.equal(levels.flat().length, 1533);
});

test('Tribonacci prefixes use the fixed substitution and project onto its contracting plane', () => {
  const prefix = tribonacciPrefix(13);
  assert.equal(prefix.join(''), '0102010010201');
  const { coordinates } = projectTribonacci(prefix.length);
  assert.deepEqual([...coordinates.slice(0, 4)], [0, 0, 1, 0]);
  const [real, imag] = coordinates.slice(4, 6);
  // Substituting the first symbol 0 gives 01, whose displacement is α.
  assert(Math.hypot(real ** 3 - 3 * real * imag ** 2 - (real ** 2 - imag ** 2) - real - 1,
    3 * real ** 2 * imag - imag ** 3 - 2 * real * imag - imag) < 1e-7);
  assert(Math.hypot(real, imag) < 1);
  const extended = projectTribonacci(1000);
  assert.deepEqual(extended.word.slice(0, prefix.length), prefix);
  assert.deepEqual(extended.coordinates.slice(0, coordinates.length), coordinates);
});

test('Rauzy preview and detail draw all three regions and retain the palette', async () => {
  const view = { x: toViewFixed(0.3), y: 0n, level: 0n, phase: 0 };
  const palette = ['#000000', '#ff0000', '#00ff00', '#0000ff'];
  const render = async (preview) => new Uint8Array(await renderMandelbrot({
    name: 'rauzy', view, palette, scale: 2.65, width: 72, height: 60, preview,
  }, () => true));
  const coarse = await render(true);
  const detail = await render(false);
  for (const pixels of [coarse, detail]) {
    const packed = new Set();
    for (let i = 0; i < pixels.length; i += 4) packed.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
    for (const color of [0x000000, 0xff0000, 0x00ff00, 0x0000ff]) assert(packed.has(color));
  }
  assert.notDeepEqual(coarse, detail);
  assert.deepEqual(await render(true), coarse);
});

test('Rauzy keeps the interior filled in a high-DPI view at maximum zoom', async () => {
  const level = 3n;
  const view = { x: toViewFixed(0.52) << level, y: toViewFixed(0.23) << level, level, phase: 0 };
  const palette = ['#000000', '#ff0000', '#00ff00', '#0000ff'];
  const width = 1580;
  const height = 1012;
  for (const preview of [true, false]) {
    const pixels = new Uint32Array(await renderMandelbrot({
      name: 'rauzy', view, palette, scale: 2.65, width, height, preview,
    }, () => true));
    assert.equal(pixels.length, width * height);
    assert(!pixels.includes(0xff000000));
  }
});

test('every diagram has a readable default shared view, including new option choices', () => {
  assert.equal(Object.keys(diagrams).length, 62);
  const camera = { x: 0n, y: 0n, level: 0n, phase: 0 };
  for (const name of Object.keys(diagrams)) {
    const options = initialExhibitOptions(name);
    const decoded = decodeSharedView(encodeSharedView(name, 0, camera, options), diagrams, palettes.length);
    assert.equal(decoded?.diagram, name);
    assert.deepEqual(decoded?.options, options);
  }
});

test('AB logistic map measures the derivative at each step in order', () => {
  assert(Math.abs(alternatingLyapunov(2.8, 2.8, false) - Math.log(0.8)) < 1e-9);
  assert.equal(alternatingLyapunov(0, 3.8, false), -Infinity);
  for (const [a, b] of [[3.31, 3.76], [3.91, 3.73]]) {
    let x = 0.42;
    let sum = 0;
    for (let step = 0; step < 288; step++) {
      const r = step % 2 === 0 ? a : b;
      if (step >= 96) sum += Math.log(Math.abs(r * (1 - 2 * x)));
      x = r * x * (1 - x);
    }
    assert(Math.abs(alternatingLyapunov(a, b, false) - sum / 192) < 1e-12);
  }
});

test('Newton colors 3–5 roots separately and leaves zero unclassified', async () => {
  const sample = async (x, y, degree) => {
    const view = { x: toViewFixed(x), y: toViewFixed(y), level: 0n, phase: 0 };
    const pixels = await renderMandelbrot({ name: 'newton', options: { degree }, view, scale: 1, palette: palettes[0].escape,
      width: 1, height: 1, preview: true }, () => true);
    return new Uint32Array(pixels)[0];
  };
  for (const degree of [3, 4, 5]) {
    const roots = await Promise.all(Array.from({ length: degree }, (_, i) => {
      const angle = 2 * Math.PI * i / degree;
      return sample(Math.cos(angle), Math.sin(angle), degree);
    }));
    assert.equal(new Set([...roots, await sample(0, 0, degree)]).size, degree + 1);
  }
});

test('Harper bands match zero and half magnetic flux', () => {
  assert.deepEqual(harperBands(0, 1), [[-4, 4]]);
  const half = harperBands(1, 2);
  const expected = [[-2 * Math.SQRT2, 0], [0, 2 * Math.SQRT2]];
  for (let i = 0; i < expected.length; i++) {
    for (let j = 0; j < 2; j++) assert(Math.abs(half[i][j] - expected[i][j]) < 1e-5);
  }
  const third = harperBands(1, 3);
  assert(third[0][1] < third[1][0] && third[1][1] < third[2][0]);
  assert(Math.abs(third[1][0] + third[1][1]) < 1e-5);
});

test('the fixed Julia parameter keeps both sides of the unit circle distinct at 2^40', async () => {
  const level = 40n;
  const view = { x: toViewFixed(1) << level, y: 0n, level, phase: 0 };
  const image = await renderMandelbrot({ name: 'julia', options: { x: 0n, y: 0n, level: 0n }, view,
    scale: 2, palette: palettes[0].escape, width: 9, height: 1, preview: true }, () => true);
  const pixels = new Uint32Array(image);
  assert.equal(pixels[0], pixels[3]);
  assert.notEqual(pixels[3], pixels[5]);
});

test('first-level Apollonian circles meet their three neighbors at both drawing scales', () => {
  const previous = globalThis.Path2D;
  try {
    for (const scale of [150, 6000]) {
      const circles = [];
      globalThis.Path2D = class {
        moveTo() {}
        arc(x, y, radius) { circles.push({ x, y, radius }); }
      };
      const center = 4 / 15;
      drawApollonian({ stroke() {} }, (x, y) => [x * scale, (y - center) * scale], scale, ['', '', '', ''],
        (left, top, right, bottom) => left < 50 && top < 50 && right > -50 && bottom > -50, false);
      const neighbors = [{ x: -0.5, y: 0, r: 0.5 }, { x: 0.5, y: 0, r: 0.5 }, { x: 0, y: 2 / 3, r: 1 / 3 }];
      const first = circles.find(({ x, y, radius }) => Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9 &&
        Math.abs(radius / scale - 1 / 15) < 1e-9);
      assert(first);
      for (const { x, y, r } of neighbors) {
        assert(Math.abs(Math.hypot(first.x - scale * x, first.y - scale * (y - center)) - first.radius - scale * r) < 1e-9);
      }
    }
  } finally {
    globalThis.Path2D = previous;
  }
});

// Each particle of a point-seeded cluster sits on a new site next to a particle one
// attachment shallower. Returns the distance of the farthest particle from the seed.
function assertConnectedDepths(cluster) {
  const depths = new Map();
  let reach = 0;
  for (const [index, [x, y, depth]] of cluster.entries()) {
    const key = `${x},${y}`;
    assert(!depths.has(key));
    if (index === 0) assert.equal(depth, 0);
    else assert([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some((point) => depths.get(point.join(',')) === depth - 1));
    depths.set(key, depth);
    reach = Math.max(reach, Math.hypot(x, y));
  }
  return reach;
}

test('a DLA seed recreates exactly the same cluster prefix and shared state', async () => {
  const first = await growDla({ seed: 103, particles: 80 }, () => true);
  await growDla({ seed: 4, particles: 90 }, () => true);
  assert.deepEqual((await growDla({ seed: 103, particles: 120 }, () => true)).slice(0, 80), first);
  assertConnectedDepths(first);
  const camera = { x: 100n, y: -40n, level: 2n, phase: 0.2 };
  for (const [diagram, options] of [['dla', { seed: 103, particles: 80, shape: 2, compare: 1, showRecent: 1, stick: 35, color: 2, model: 1, eta: 25 }], ['pythagoras', { angle: 32 }],
    ['dragon', { generation: 8, progress: 0.25, playback: 1 }], ['flame', { preset: 1 }]]) {
    const hash = encodeSharedView(diagram, 1, camera, options);
    assert.deepEqual(decodeSharedView(hash, diagrams, palettes.length), { diagram, palette: 1, camera, options });
  }
});

test('DLA seeds are distinct, and the circular seed and stopped cluster are reproduced', async () => {
  const line = await growDla({ seed: 7, particles: 1 }, () => true, 1);
  const ring = await growDla({ seed: 7, particles: 1 }, () => true, 2);
  const stopped = await growDla({ seed: 7, particles: 35 }, () => true, 2);
  await growDla({ seed: 7, particles: 35 }, () => true, 1);
  assert(line.every(([, y]) => y === 0));
  assert(ring.every(([x, y]) => x * x + y * y >= 43));
  assert.deepEqual(stopped.slice(0, ring.length), ring);
  assert.deepEqual(await growDla({ seed: 7, particles: 35 }, () => true, 2), stopped);
});

test('DLA comparison renders each seed at the same scale and marks only newly added particles', async () => {
  const scale = 0.7;
  const options = { seed: 207, particles: 2, shape: 0, compare: 1, showRecent: 1, highlightFrom: 1 };
  const job = {
    name: 'dla', view: { x: 0n, y: 0n, level: 0n, phase: 0 },
    scale, palette: palettes[7].escape, options,
  };
  const render = async (changes) => new Uint32Array(await renderMandelbrot({ ...job, ...changes }, () => true));
  for (const [width, height] of [[99, 51], [51, 99]]) {
    const comparison = await render({ width, height });
    for (const panel of dlaPanels(width, height)) {
      const single = await render({ width: panel.width, height: panel.height,
        scale: scale * panel.height / Math.min(panel.width, panel.height),
        options: { ...options, compare: 0, shape: panel.shape } });
      assert(single.includes(0xff72edff));
      for (let row = 0; row < panel.height; row++) {
        const start = (panel.y + row) * width + panel.x;
        assert.deepEqual(comparison.subarray(start, start + panel.width),
          single.subarray(row * panel.width, (row + 1) * panel.width));
      }
    }
    const seedOnly = await render({ width, height, options: { ...options, particles: 1, highlightFrom: undefined } });
    assert(!seedOnly.includes(0xff72edff));
    assert.notDeepEqual(comparison, seedOnly);
    assert.deepEqual(await render({ width, height }), comparison);
  }
});

test('a lower DLA sticking probability grows a connected, more compact cluster with valid depths', async () => {
  const full = await growDla({ seed: 31, particles: 600 }, () => true);
  assert.deepEqual(await growDla({ seed: 31, particles: 600, stick: 100 }, () => true), full);
  const sticky = await growDla({ seed: 31, particles: 600, stick: 10 }, () => true);
  assert.equal(sticky.length, 600);
  assert.notDeepEqual(sticky, full);
  assert(assertConnectedDepths(sticky) < assertConnectedDepths(full));
  assert.deepEqual(await growDla({ seed: 31, particles: 300, stick: 10 }, () => true), sticky.slice(0, 300));
});

test('DLA color modes paint the same particles with different palette positions', async () => {
  const job = {
    name: 'dla', view: { x: 0n, y: 0n, level: 0n, phase: 0 }, width: 80, height: 80,
    scale: 0.06, palette: palettes[7].escape,
  };
  const background = new Uint32Array(await renderMandelbrot({ ...job,
    options: { seed: 9, particles: 1, shape: 0, compare: 0, showRecent: 0 } }, () => true))[0];
  const frames = [];
  for (const color of [0, 1, 2]) {
    frames.push(new Uint32Array(await renderMandelbrot({ ...job,
      options: { seed: 9, particles: 400, shape: 0, compare: 0, showRecent: 0, stick: 100, color } }, () => true)));
  }
  const filled = (frame) => frame.map((value) => Number(value !== background));
  assert.deepEqual(filled(frames[1]), filled(frames[0]));
  assert.deepEqual(filled(frames[2]), filled(frames[0]));
  assert.notDeepEqual(frames[1], frames[0]);
  assert.notDeepEqual(frames[2], frames[1]);
});

test('the sandbox dimension recovers a line, a filled square, and the DLA range', async () => {
  const line = [[0, 0, 0], ...Array.from({ length: 400 }, (_, i) => [i - 200, 0, 1])];
  const square = [[0, 0, 0]];
  for (let y = -40; y <= 40; y++) for (let x = -40; x <= 40; x++) if (x || y) square.push([x, y, 1]);
  assert(Math.abs(measureDlaDimension(line).dimension - 1) < 0.05);
  assert(Math.abs(measureDlaDimension(square).dimension - 2) < 0.05);
  assert.equal(measureDlaDimension(line.slice(0, dlaMeasureMinParticles)), undefined);
  const full = measureDlaDimension(await growDla({ seed: 103, particles: 1500 }, () => true));
  const sticky = measureDlaDimension(await growDla({ seed: 103, particles: 1500, stick: 5 }, () => true));
  assert(full.dimension > 1.6 && full.dimension < 1.8, String(full.dimension));
  assert(sticky.dimension > full.dimension);
  const comparison = await measureDla({ seed: 103, particles: 600, shape: 0, compare: 1, stick: 100 }, () => true);
  assert.deepEqual(comparison.map(({ shape }) => shape), [0, 1, 2]);
  assert(comparison.every(({ dimension }) => dimension > 1.3 && dimension < 2));
  assert.equal((await measureDla({ seed: 103, particles: 20, shape: 0, compare: 0 }, () => true))[0].dimension, undefined);
});

test('the accelerated random walk grows large connected clusters with the DLA dimension', async () => {
  const cluster = await growDla({ seed: 41, particles: 20000 }, () => true);
  assert.equal(cluster.length, 20000);
  // The grid doubles past its first half-width of 256 without losing particles.
  assert(assertConnectedDepths(cluster) > 160);
  const { dimension } = measureDlaDimension(cluster);
  assert(dimension > 1.62 && dimension < 1.78, String(dimension));
  assert.deepEqual(await growDla({ seed: 41, particles: 5000 }, () => true), cluster.slice(0, 5000));
  const encoded = encodeSharedView('dla', 0, { x: 0n, y: 0n, level: -3n, phase: 0 },
    { ...initialExhibitOptions('dla'), particles: 100000 });
  assert.equal(decodeSharedView(encoded, diagrams, palettes.length).options.particles, 100000);
});

test('the dielectric breakdown model is reproducible, connected, and thins as eta grows', async () => {
  const compact = await growDla({ seed: 11, particles: 700, model: 1, eta: 0 }, () => true);
  const dla = await growDla({ seed: 11, particles: 700, model: 1, eta: 10 }, () => true);
  const lightning = await growDla({ seed: 11, particles: 700, model: 1, eta: 30 }, () => true);
  assert.deepEqual(await growDla({ seed: 11, particles: 400, model: 1, eta: 10 }, () => true), dla.slice(0, 400));
  for (const cluster of [compact, dla, lightning]) assertConnectedDepths(cluster);
  const dimension = (points) => measureDlaDimension(points).dimension;
  assert(dimension(compact) > dimension(dla) && dimension(dla) > dimension(lightning));
  assert(dimension(compact) > 1.85);
  assert(dimension(lightning) < 1.45);
  // A different eta, or switching back to the random walk, keeps its own cached cluster.
  assert.notDeepEqual(await growDla({ seed: 11, particles: 700, model: 0, eta: 10 }, () => true), dla);
  // Thin branches reach past the first lattice, which then doubles instead of stopping growth.
  const long = await growDla({ seed: 11, particles: 3000, model: 1, eta: 30 }, () => true);
  assert.equal(long.length, 3000);
  assert(Math.max(...long.map(([x, y]) => Math.hypot(x, y))) > 160);
  assertConnectedDepths(long);
});

test('cluster-cluster aggregation merges connected clusters and rewinds reproducibly', async () => {
  const wrap = (value) => ((value % ccaBox) + ccaBox) % ccaBox;
  const state = createCcaState(5);
  await advanceCca(state, 2900, () => true);
  assert.equal(state.clusters.length, ccaParticles - state.merges);
  const cells = new Set();
  for (let particle = 0; particle < ccaParticles; particle++) {
    const key = `${wrap(state.x[particle])},${wrap(state.y[particle])}`;
    assert(!cells.has(key));
    cells.add(key);
  }
  // Each cluster is connected through its unwrapped coordinates.
  for (const label of state.clusters) {
    const list = state.members[label];
    const positions = new Set(list.map((index) => `${state.x[index]},${state.y[index]}`));
    const seen = new Set([`${state.x[list[0]]},${state.y[list[0]]}`]);
    const queue = [[state.x[list[0]], state.y[list[0]]]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const key = `${nx},${ny}`;
        if (positions.has(key) && !seen.has(key)) {
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
    }
    assert.equal(seen.size, list.length);
  }
  const later = Array.from(state.x);
  await advanceCca(state, 1000, () => true);
  const fresh = createCcaState(5);
  await advanceCca(fresh, 1000, () => true);
  assert.deepEqual(Array.from(state.x), Array.from(fresh.x));
  await advanceCca(state, 2900, () => true);
  assert.deepEqual(Array.from(state.x), later);
  const [final] = await measureDla({ seed: 5, particles: ccaParticles, model: 2, compare: 1 }, () => true);
  assert.equal(final.clusters, 1);
  assert.equal(final.largest, ccaParticles);
  assert(final.dimension > 1.35 && final.dimension < 1.75, String(final.dimension));
  const job = { name: 'dla', view: { x: 0n, y: 0n, level: 0n, phase: 0 }, width: 60, height: 40, scale: 3.25, palette: palettes[7].escape };
  const options = { seed: 5, particles: 1200, shape: 0, compare: 0, showRecent: 0, color: 0, model: 2 };
  const single = new Uint32Array(await renderMandelbrot({ ...job, options }, () => true));
  assert.deepEqual(new Uint32Array(await renderMandelbrot({ ...job, options: { ...options, compare: 1 } }, () => true)), single);
  assert(new Set(single).size > 3);
});

test('automaton rules 90 and 150 produce different first rows', () => {
  assert.deepEqual([...automatonRows(90)[1].slice(254, 257)], [1, 0, 1]);
  assert.deepEqual([...automatonRows(150)[1].slice(254, 257)], [1, 1, 1]);
});
