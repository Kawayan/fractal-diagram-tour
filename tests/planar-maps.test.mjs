import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialClassicView } from '../src/diagrams/diagram-catalog.js';
import { createOrbits, henonParameters, ikedaParameters, planarMaps, planarStep } from '../src/diagrams/planar-maps.js';
import { palettes } from '../src/rendering/palettes.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';

const names = ['henon', 'ikeda', 'tinkerbell'];

const henonStep = (x, y) => planarStep('henon', x, y);
const ikedaStep = (x, y) => planarStep('ikeda', x, y);
const tinkerbellStep = (x, y) => planarStep('tinkerbell', x, y);

// The Jacobian determinant by central differences.
function determinant(step, x, y, h = 1e-6) {
  const [ax, ay] = step(x + h, y), [bx, by] = step(x - h, y);
  const [cx, cy] = step(x, y + h), [dx, dy] = step(x, y - h);
  return ((ax - bx) * (cy - dy) - (cx - dx) * (ay - by)) / (4 * h * h);
}

// The largest Lyapunov exponent, from a tangent vector carried along the orbit.
function lyapunov(name, steps = 200000) {
  const step = (x, y) => planarStep(name, x, y);
  const { settle, start } = planarMaps[name];
  let [x, y] = start(() => 0.5);
  for (let i = 0; i < settle; i++) [x, y] = step(x, y);
  let [u, v] = [1, 0];
  let sum = 0;
  const h = 1e-7;
  for (let i = 0; i < steps; i++) {
    const [nx, ny] = step(x, y);
    const [px, py] = step(x + h * u, y + h * v);
    [u, v] = [(px - nx) / h, (py - ny) / h];
    const length = Math.hypot(u, v);
    sum += Math.log(length);
    [u, v] = [u / length, v / length];
    [x, y] = [nx, ny];
  }
  return sum / steps;
}

test('the Hénon map fixes its known point and shrinks every area by the factor b', () => {
  const { a, b } = henonParameters;
  const x = (-(1 - b) + Math.sqrt((1 - b) ** 2 + 4 * a)) / (2 * a);
  const [fx, fy] = henonStep(x, b * x);
  assert(Math.abs(fx - x) < 1e-12 && Math.abs(fy - b * x) < 1e-12);
  // The second highlight and the automatic zoom aim at this fixed point.
  assert(Math.abs(diagrams.henon.highlights[1].x - x) < 1e-12);
  for (const [px, py] of [[0, 0], [0.7, -0.2], [-1.1, 0.3]]) {
    assert(Math.abs(determinant(henonStep, px, py) + b) < 1e-6);
  }
  // The largest Lyapunov exponent of the classical attractor is about 0.42.
  assert(Math.abs(lyapunov('henon') - 0.42) < 0.01, `${lyapunov('henon')}`);
});

test('the Ikeda map shrinks every area by u² and its orbit is chaotic', () => {
  const { u } = ikedaParameters;
  for (const [x, y] of [[0.1, 0.1], [1, -1], [-0.3, 0.6]]) {
    assert(Math.abs(determinant(ikedaStep, x, y) - u * u) < 1e-5);
  }
  assert(lyapunov('ikeda') > 0.3);
});

test('the Tinkerbell orbit is chaotic and keeps the origin fixed', () => {
  assert.deepEqual(tinkerbellStep(0, 0), [0, 0]);
  assert(lyapunov('tinkerbell') > 0.1);
});

test('each map orbit stays inside the initial view and spreads over many pixels', () => {
  for (const name of names) {
    const orbits = createOrbits(name, 100, 1);
    const { span } = diagrams[name];
    const view = initialClassicView(name);
    const centerX = Number(view.x) / Number(3n << 48n);
    const centerY = Number(view.y) / Number(3n << 48n);
    const cells = new Set();
    for (let step = 0; step < 1000; step++) {
      const { x: xs, y: ys } = orbits();
      for (let i = 0; i < 100; i++) {
        const x = xs[i], y = ys[i];
        // Fits within the frame at a square aspect, where worldSpan widens the span.
        assert(Math.abs(y - centerY) < span / 2 && Math.abs(x - centerX) < span * Math.max(1, diagrams[name].narrowAspect) / 2,
          `${name} left the view at (${x}, ${y})`);
        cells.add(`${Math.round(x * 200)},${Math.round(y * 200)}`);
      }
    }
    assert(cells.size > 2000, `${name} visited only ${cells.size} cells`);
  }
});

test('the map exhibits draw their attractors in the worker renderer', async () => {
  for (const name of names) {
    const width = 96, height = 54;
    const pixels = new Uint32Array(await renderRaster({
      name, view: initialClassicView(name), palette: palettes[0], scale: diagrams[name].span,
      width, height, pass: 0,
    }, () => true));
    assert.equal(pixels.length, width * height);
    const background = pixels[0];
    const lit = pixels.filter((color) => color !== background).length;
    assert(lit > width * height * 0.03, `${name} lit ${lit} pixels`);
  }
});
