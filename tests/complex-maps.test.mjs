import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialClassicView, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { samplerOf } from '../src/rendering/raster/complex-maps.js';
import { inside, lost, outside, settled } from '../src/rendering/raster/orbit-point.js';
import { palettes } from '../src/rendering/palettes.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { fromViewFixed } from '../src/view/classic-view.js';

const names = ['ship', 'multibrot', 'tricorn', 'phoenix', 'celtic', 'buffalo', 'lambda', 'newton', 'nova', 'magnet'];
const variants = [...names.map((name) => [name, initialExhibitOptions(name)]),
  ['multibrot', { power: 4 }], ['multibrot', { power: 5 }], ['newton', { degree: 3 }], ['newton', { degree: 4 }]];

// The same numbers in every run.
function randomNumbers(seed) {
  return () => {
    seed = seed * 48271 % 2147483647;
    return seed / 2147483647;
  };
}

// Points of the opening view of an exhibit.
function pointsOf(name, count, seed) {
  const random = randomNumbers(seed), { x, y, level, phase } = initialClassicView(name);
  const height = diagrams[name].span * 2 ** -(Number(level) + phase), scale = 2 ** -Number(level);
  const near = (center) => fromViewFixed(center) * scale + (random() - 0.5) * height;
  return Array.from({ length: count }, () => [near(x), near(y)]);
}

const measure = (sample, x, y) => {
  const point = new Float64Array(8), fate = sample(x, y, point);
  return { fate, count: point[0], distance: 1 / Math.hypot(point[1], point[2]), away: [point[1], point[2]], chance: point[3] };
};

const times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const over = ([a, b], [c, d]) => [(a * c + b * d) / (c * c + d * d), (b * c - a * d) / (c * c + d * d)];
const power = (z, n) => n === 1 ? z : times(z, power(z, n - 1));

// One step of each escape map as its definition says, from the state [z, previous z].
const steps = {
  ship: ([x, y], c) => { const [re, im] = power([Math.abs(x), Math.abs(y)], 2); return [re + c[0], im + c[1]]; },
  tricorn: ([x, y], c) => { const [re, im] = power([x, -y], 2); return [re + c[0], im + c[1]]; },
  celtic: (z, c) => { const [re, im] = power(z, 2); return [Math.abs(re) + c[0], im + c[1]]; },
  buffalo: (z, c) => { const [re, im] = power(z, 2); return [Math.abs(re) + c[0], Math.abs(im) + c[1]]; },
};
for (const degree of [3, 4, 5]) steps[`multibrot${degree}`] = (z, c) => { const [re, im] = power(z, degree); return [re + c[0], im + c[1]]; };

test('escapes agree with orbits computed straight from the definitions', () => {
  for (const [key, step] of Object.entries(steps)) {
    const degree = Number(/\d$/.exec(key)?.[0] ?? 2), name = key.replace(/\d$/, '');
    const sample = samplerOf(name, { power: degree }, { step: 1e-6 });
    // The ship and the buffalo are drawn with the imaginary axis pointing down.
    const flip = name === 'ship' || name === 'buffalo' ? -1 : 1;
    let escapes = 0;
    for (const [x, y] of pointsOf(name, 400, 11)) {
      const { fate, count, chance } = measure(sample, x, y), c = [x, flip * y];
      let z = c, n = 1;
      while (n < 3000 && Math.hypot(...z) < 1e20) {
        z = step(z, c);
        n++;
      }
      if (n === 3000) assert.notEqual(fate, outside, `${key} at ${c}`);
      // Orbits of chance are given up early.
      else if (!(chance > 0) && !(fate === lost && n > 100 && !key.startsWith('multibrot'))) {
        const exact = n - Math.log(Math.log(Math.hypot(...z)) / Math.LN2) / Math.log(degree) + 1;
        assert.equal(fate, outside, `${key} at ${c}`);
        assert(Math.abs(count - exact) < 1e-3, `${key} at ${c}: ${count}, not ${exact}`);
        escapes++;
      }
    }
    assert(escapes > 100);
  }
});

test('the distance to the boundary is right within the bounds of the theory', () => {
  const random = randomNumbers(5);
  for (const [name, options] of variants) {
    const sample = samplerOf(name, options, { step: 1e-5 });
    let near = 0, all = 0;
    for (const [x, y] of pointsOf(name, 400, 23)) {
      const { fate, distance, away, chance } = measure(sample, x, y);
      if (fate < outside || chance > 0 || distance > 0.3) continue;
      // Nothing else is much nearer, but some of the boundary is on a circle not much larger.
      const angle = 2 * Math.PI * random();
      for (let i = 0; i < 6; i++) {
        const turn = angle + i * Math.PI / 3;
        assert.equal(measure(sample, x + 0.2 * distance * Math.cos(turn), y + 0.2 * distance * Math.sin(turn)).fate, fate, `${name} at ${x}, ${y}`);
      }
      const steepness = Math.hypot(...away);
      all++;
      for (const part of [0.7, 1, 1.5, 2, 3, 4]) {
        const next = measure(sample, x - part * distance * away[0] / steepness, y - part * distance * away[1] / steepness);
        if (next.fate !== fate || next.distance < 0.15 * distance) { near++; break; }
      }
    }
    // For Nova, which has no potential, the distance is only a guess from how fast orbits part.
    assert(all > 40 && near > (name === 'nova' ? 0.6 : 0.85) * all, `${name}: ${near} of ${all}`);
  }
});

test('the inside of the Multibrot sets shows the multiplier of the cycle', () => {
  const random = randomNumbers(3);
  for (const degree of [3, 4, 5]) {
    const sample = samplerOf('multibrot', { power: degree }, { step: 1e-3 });
    for (let i = 0; i < 2000; i++) {
      // c = z − z^d has the fixed point z with the multiplier d z^(d − 1).
      const modulus = 0.98 * random(), angle = 2 * Math.PI * random(), size = (modulus / degree) ** (1 / (degree - 1));
      const z = [size * Math.cos(angle), size * Math.sin(angle)], [px, py] = power(z, degree);
      const { fate, count } = measure(sample, z[0] - px, z[1] - py);
      assert.equal(fate, inside);
      assert(Math.abs(count - modulus) < 2e-3, `${degree}: ${count}, not ${modulus}`);
    }
  }
});

test('the inside shows the cycle that catches the critical orbit, run through once', () => {
  // Moduli of the derivatives of one step.
  const slopes = { lambda: ([x, y], c) => Math.hypot(...c) * Math.hypot(1 - 2 * x, 2 * y), folded: (z) => 2 * Math.hypot(...z) };
  const follow = { ...steps, lambda: (z, c) => times(c, times(z, [1 - z[0], -z[1]])) };
  // The places in Lambda are small discs next to a cusp, those in the ship lie where cycles of several periods attract.
  for (const [name, x, y, step] of [['ship', 0.01, 0.47, 5e-3], ['ship', 0.05, 0.47, 5e-3], ['celtic', -0.3, 0.2, 5e-3], ['buffalo', -0.2, 0.1, 5e-3],
    ['tricorn', -1.06, 0.1, 2e-4], ['lambda', 1.1711547, -0.5669, 1.6e-5], ['lambda', 2.2, 0.9, 1e-3]]) {
    const c = [x, name === 'ship' || name === 'buffalo' ? -y : y], slope = slopes[name] ?? slopes.folded;
    let z = name === 'lambda' ? [0.5, 0] : [0, 0];
    for (let i = 0; i < 20000; i++) z = follow[name](z, c);
    const start = z;
    let multiplier = 1, period = 0;
    do {
      multiplier *= slope(z, c);
      z = follow[name](z, c);
      period++;
    } while (period < 200 && Math.hypot(z[0] - start[0], z[1] - start[1]) > 1e-9);
    const { fate, count } = measure(samplerOf(name, {}, { step }), x, y);
    assert.equal(fate, inside, `${name} at ${x}, ${y}`);
    assert(Math.abs(count - multiplier) < 5e-3, `${name} at ${x}, ${y}: ${count}, not ${multiplier} with period ${period}`);
  }
});

test('the slope inside is that of the multiplier', () => {
  const move = 1e-6;
  for (const [name, x, y] of [['ship', -0.3, 0.2], ['ship', -1.756, 0.006], ['tricorn', 0.1, 0.12], ['celtic', -0.3, 0.2],
    ['buffalo', -0.2, 0.1], ['multibrot', 0.1, 0.95], ['nova', -0.45, 0.003], ['magnet', 0.45, 0.8]]) {
    const sample = samplerOf(name, initialExhibitOptions(name), { step: 1e-4 }), here = measure(sample, x, y);
    assert.equal(here.fate, inside, name);
    const height = (dx, dy) => Math.log(measure(sample, x + dx, y + dy).count);
    const slope = [height(move, 0) - height(-move, 0), height(0, move) - height(0, -move)].map((rise) => rise / (2 * move));
    // This is good enough to light a dome.
    for (const i of [0, 1]) assert(Math.abs(slope[i] - here.away[i]) < 0.1 * Math.hypot(...slope), `${name}: ${here.away}, not ${slope}`);
  }
});

test('Newton\'s method finds every root, and one step of it takes one from the count', () => {
  for (const degree of [3, 4, 5]) {
    const sample = samplerOf('newton', { degree }, { step: 1e-4 }), found = new Set();
    for (const [x, y] of pointsOf('newton', 500, 7)) {
      const { fate, count } = measure(sample, x, y);
      assert(fate >= settled && fate < settled + degree);
      found.add(fate);
      const inverse = over([1, 0], power([x, y], degree - 1));
      const next = [((degree - 1) * x + inverse[0]) / degree, ((degree - 1) * y + inverse[1]) / degree];
      const after = measure(sample, ...next);
      assert.equal(after.fate, fate);
      assert(Math.abs(count - after.count - 1) < 1e-4 * Math.max(1, Math.abs(count)), `${degree} at ${x}, ${y}: ${count}, then ${after.count}`);
    }
    assert.equal(found.size, degree);
    // A turn by one sector leads to the next root.
    const turn = 2 * Math.PI / degree;
    for (let root = 0; root < degree; root++) {
      assert.equal(measure(sample, 1.1 * Math.cos(root * turn), 1.1 * Math.sin(root * turn)).fate, settled + root);
    }
    // 0 is a pole. The orbit from (d − 1) zᵈ = −1 gets there in one step, so all basins meet at that point, too.
    assert.equal(measure(sample, 0, 0).fate, lost);
    const size = (degree - 1) ** (-1 / degree), node = [size * Math.cos(turn / 2), size * Math.sin(turn / 2)], fates = new Set();
    for (let i = 0; i < 40; i++) fates.add(measure(sample, node[0] + 1e-3 * Math.cos(i * Math.PI / 20), node[1] + 1e-3 * Math.sin(i * Math.PI / 20)).fate);
    assert.equal(fates.size, degree);
  }
});

test('Nova settles, circles or stays lost as its orbit does', () => {
  const sample = samplerOf('nova', {}, { step: 1e-6 });
  let resting = 0, circling = 0;
  for (const [x, y] of pointsOf('nova', 400, 31)) {
    const { fate } = measure(sample, x, y);
    if (fate === lost) continue;
    let z = [1, 0], moved = 1;
    for (let i = 0; i < 6000; i++) {
      const square = over([1, 0], power(z, 2)), next = [(2 * z[0] + square[0]) / 3 + x, (2 * z[1] + square[1]) / 3 + y];
      moved = Math.hypot(next[0] - z[0], next[1] - z[1]);
      z = next;
    }
    assert.equal(fate === settled, moved < 1e-9, `c = ${x} + ${y}i`);
    if (fate === settled) resting++;
    else circling++;
  }
  assert(resting > 200 && circling > 5, `${resting} and ${circling}`);
});

test('Magnet settles at 1 or escapes, and is a mirror image of itself', () => {
  const sample = samplerOf('magnet', {}, { step: 1e-6 }), fates = new Set();
  for (const [x, y] of pointsOf('magnet', 400, 41)) {
    const { fate, count } = measure(sample, x, y), mirrored = measure(sample, x, -y);
    fates.add(fate);
    assert.equal(mirrored.fate, fate);
    if (fate < outside) continue;
    assert(Math.abs(mirrored.count - count) < 1e-6);
    let z = [0, 0];
    for (let i = 0; i < 2000 && Math.hypot(...z) < 1e30; i++) {
      const square = power(z, 2);
      z = power(over([square[0] + x - 1, square[1] + y], [2 * z[0] + x - 2, 2 * z[1] + y]), 2);
    }
    assert.equal(fate === settled, Math.hypot(z[0] - 1, z[1]) < 1e-6, `c = ${x} + ${y}i`);
  }
  assert(fates.has(outside) && fates.has(settled) && fates.has(inside));
});

test('Phoenix orbits that escape do so as the definition says', () => {
  const sample = samplerOf('phoenix', {}, { step: 1e-6 });
  for (const [x, y] of pointsOf('phoenix', 400, 51)) {
    const { fate, count } = measure(sample, x, y);
    let z = [x, y], previous = [0, 0], n = 1;
    while (n < 1500 && Math.hypot(...z) < 1e20) {
      const [re, im] = power(z, 2);
      [z, previous] = [[re + 0.5667 - 0.5 * previous[0], im - 0.5 * previous[1]], z];
      n++;
    }
    if (n === 1500) assert.equal(fate, lost);
    if (n > 500) continue;
    assert.equal(fate, outside);
    assert(Math.abs(count - (n + 1 - Math.log2(Math.log(Math.hypot(...z)) / Math.LN2))) < 1e-3);
  }
});

test('counts and distances vary smoothly', () => {
  const random = randomNumbers(71);
  for (const [name, options] of variants) {
    const sample = samplerOf(name, options, { step: 1e-6 });
    for (const [x, y] of pointsOf(name, 60, 61)) {
      const { fate, count, distance, chance } = measure(sample, x, y);
      if (fate < outside || chance > 0) continue;
      const move = 1e-6 * Math.min(1, distance), angle = 2 * Math.PI * random();
      const next = measure(sample, x + move * Math.cos(angle), y + move * Math.sin(angle));
      assert(Math.abs(next.count - count) < 1e-3, `${name} at ${x}, ${y}: ${count}, then ${next.count}`);
      assert(Math.abs(next.distance / distance - 1) < 1e-3, `${name} at ${x}, ${y}: ${distance}, then ${next.distance}`);
    }
  }
});

// The share of a view that is close to the boundary, and that inside the set.
function structureOf(name, options, x, y, zoom) {
  const cells = 24, step = diagrams[name].span * 2 ** -zoom / cells, sample = samplerOf(name, options, { step: step / 40 });
  let close = 0, dark = 0;
  for (let row = 0; row < cells; row++) for (let column = 0; column < cells; column++) {
    const { fate, distance } = measure(sample, x + (column + 0.5 - cells / 2) * step, y + (row + 0.5 - cells / 2) * step);
    if (fate < outside) dark++;
    else if (distance < step) close++;
  }
  return { close: close / cells ** 2, dark: dark / cells ** 2 };
}

test('every highlight and every stop of the automatic zoom shows structure', () => {
  for (const [name, options] of variants) {
    const { highlights, focus, maxLevel } = diagrams[name];
    const value = (coordinate) => typeof coordinate === 'function' ? coordinate(options) : coordinate;
    const stops = [4, 8, 13, 19, 26, 33, Number(maxLevel)].map((zoom) => [fromViewFixed(focus[0]), fromViewFixed(focus[1]), zoom]);
    for (const [x, y, zoom] of [...highlights.map((sight) => [value(sight.x), value(sight.y), sight.zoom]), ...stops]) {
      const { close, dark } = structureOf(name, options, x, y, zoom);
      assert(close > 0.05 && dark < 0.6, `${name} ${JSON.stringify(options)} at ${x}, ${y}, zoom ${zoom}: ${close} close, ${dark} inside`);
    }
  }
});

test('the maps draw every pixel in every palette', async () => {
  const width = 24, height = 16;
  for (const name of names) for (const palette of palettes) {
    const view = initialClassicView(name), options = initialExhibitOptions(name);
    const job = { name, options, view, scale: diagrams[name].span, palette, width, height, pass: 1 };
    const colors = new Uint32Array(await renderRaster(job, () => true));
    assert.equal(colors.length, width * height);
    const { size } = new Set(colors);
    assert(size > 20, `${name}: ${size} colors`);
  }
});
