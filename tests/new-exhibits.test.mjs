import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { harperBands } from '../src/diagrams/hofstadter.js';
import { alternatingLyapunov } from '../src/diagrams/lyapunov.js';
import { projectTribonacci, tribonacciPrefix } from '../src/diagrams/rauzy.js';
import { subdividePinwheel } from '../src/diagrams/pinwheel.js';
import { circleInversionLevels, invertCircle } from '../src/diagrams/circle-inversion.js';
import { drawApollonian, drawPenrose, fordCircle, getExhibitPath } from '../src/diagrams/geometric-exhibits.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { dlaPanels } from '../src/view/dla-layout.js';
import { renderMandelbrot } from '../src/rendering/raster/mandelbrot.js';
import { palettes } from '../src/rendering/palettes.js';
import { automatonRows, growDla, measureDla } from '../src/diagrams/point-exhibits.js';
import { dlaMeasureMinParticles, measureDlaDimension } from '../src/diagrams/dla-dimension.js';
import { advanceCca, ccaBox, ccaParticles, createCcaState } from '../src/diagrams/cca.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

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
  assert.equal(Object.keys(diagrams).length, 46);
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

test('a DLA seed recreates exactly the same cluster prefix and shared state', async () => {
  const first = await growDla(103, 80, () => true);
  await growDla(4, 90, () => true);
  assert.deepEqual((await growDla(103, 120, () => true)).slice(0, 80), first);
  const occupied = new Set();
  for (const [x, y] of first) {
    assert(!occupied.has(`${x},${y}`));
    if (occupied.size) assert([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some((point) => occupied.has(point.join(','))));
    occupied.add(`${x},${y}`);
  }
  const camera = { x: 100n, y: -40n, level: 2n, phase: 0.2 };
  for (const [diagram, options] of [['dla', { seed: 103, particles: 80, shape: 2, compare: 1, showRecent: 1, stick: 35, color: 2, model: 1, eta: 25 }], ['pythagoras', { angle: 32 }],
    ['dragon', { generation: 8, progress: 0.25, playback: 1 }], ['flame', { preset: 1 }]]) {
    const hash = encodeSharedView(diagram, 1, camera, options);
    assert.deepEqual(decodeSharedView(hash, diagrams, palettes.length), { diagram, palette: 1, camera, options });
  }
});

test('DLA seeds are distinct, and the circular seed and stopped cluster are reproduced', async () => {
  const line = await growDla(7, 1, () => true, 1);
  const ring = await growDla(7, 1, () => true, 2);
  const stopped = await growDla(7, 35, () => true, 2);
  await growDla(7, 35, () => true, 1);
  assert(line.every(([, y]) => y === 0));
  assert(ring.every(([x, y]) => x * x + y * y >= 43));
  assert.deepEqual(stopped.slice(0, ring.length), ring);
  assert.deepEqual(await growDla(7, 35, () => true, 2), stopped);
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
  const reach = (points) => Math.max(...points.map(([x, y]) => Math.hypot(x, y)));
  const full = await growDla(31, 600, () => true);
  assert.deepEqual(await growDla(31, 600, () => true, 0, 100), full);
  const sticky = await growDla(31, 600, () => true, 0, 10);
  assert.equal(sticky.length, 600);
  assert.notDeepEqual(sticky, full);
  assert(reach(sticky) < reach(full));
  assert.deepEqual(await growDla(31, 300, () => true, 0, 10), sticky.slice(0, 300));
  const depths = new Map();
  for (const [index, [x, y, depth]] of sticky.entries()) {
    const key = `${x},${y}`;
    assert(!depths.has(key));
    if (index === 0) assert.equal(depth, 0);
    else {
      const neighbors = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map((point) => depths.get(point.join(',')));
      assert(neighbors.some((value) => value === depth - 1));
    }
    depths.set(key, depth);
  }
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
  const full = measureDlaDimension(await growDla(103, 1500, () => true));
  const sticky = measureDlaDimension(await growDla(103, 1500, () => true, 0, 5));
  assert(full.dimension > 1.6 && full.dimension < 1.8, String(full.dimension));
  assert(sticky.dimension > full.dimension);
  assert(full.samples.length >= 5);
  const comparison = await measureDla({ seed: 103, particles: 600, shape: 0, compare: 1, stick: 100 }, () => true);
  assert.deepEqual(comparison.map(({ shape }) => shape), [0, 1, 2]);
  assert(comparison.every(({ dimension }) => dimension > 1.3 && dimension < 2));
  assert.equal((await measureDla({ seed: 103, particles: 20, shape: 0, compare: 0 }, () => true))[0].dimension, undefined);
});

test('the accelerated random walk grows large connected clusters with the DLA dimension', async () => {
  const cluster = await growDla(41, 20000, () => true);
  assert.equal(cluster.length, 20000);
  const depths = new Map();
  let reach = 0;
  for (const [index, [x, y, depth]] of cluster.entries()) {
    const key = `${x},${y}`;
    assert(!depths.has(key));
    if (index) assert([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some((point) => depths.get(point.join(',')) === depth - 1));
    depths.set(key, depth);
    reach = Math.max(reach, Math.hypot(x, y));
  }
  // The grid doubles past its first half-width of 256 without losing particles.
  assert(reach > 160);
  const { dimension } = measureDlaDimension(cluster);
  assert(dimension > 1.62 && dimension < 1.78, String(dimension));
  assert.deepEqual(await growDla(41, 5000, () => true), cluster.slice(0, 5000));
  const encoded = encodeSharedView('dla', 0, { x: 0n, y: 0n, level: -3n, phase: 0 },
    { ...initialExhibitOptions('dla'), particles: 100000 });
  assert.equal(decodeSharedView(encoded, diagrams, palettes.length).options.particles, 100000);
});

test('the dielectric breakdown model is reproducible, connected, and thins as eta grows', async () => {
  const compact = await growDla(11, 700, () => true, 0, 100, 1, 0);
  const dla = await growDla(11, 700, () => true, 0, 100, 1, 10);
  const lightning = await growDla(11, 700, () => true, 0, 100, 1, 30);
  assert.deepEqual(await growDla(11, 400, () => true, 0, 100, 1, 10), dla.slice(0, 400));
  for (const cluster of [compact, dla, lightning]) {
    const depths = new Map();
    for (const [index, [x, y, depth]] of cluster.entries()) {
      const key = `${x},${y}`;
      assert(!depths.has(key));
      if (index) assert([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some((point) => depths.get(point.join(',')) === depth - 1));
      depths.set(key, depth);
    }
  }
  const dimension = (points) => measureDlaDimension(points).dimension;
  assert(dimension(compact) > dimension(dla) && dimension(dla) > dimension(lightning));
  assert(dimension(compact) > 1.85);
  assert(dimension(lightning) < 1.45);
  // A different eta, or switching back to the random walk, keeps its own cached cluster.
  assert.notDeepEqual(await growDla(11, 700, () => true, 0, 100, 0, 10), dla);
  const stopped = await measureDla({ seed: 11, particles: 3000, shape: 0, compare: 0, model: 1, eta: 30 }, () => true);
  assert(stopped[0].stoppedAt > dlaMeasureMinParticles && stopped[0].stoppedAt < 3000);
  assert.equal((await growDla(11, 3000, () => true, 0, 100, 1, 30)).length, stopped[0].stoppedAt);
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
