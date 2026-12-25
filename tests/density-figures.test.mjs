import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, zoomTarget } from '../src/diagrams/diagram-catalog.js';
import { fernPoints } from '../src/diagrams/fern.js';
import { flamePoints, flames, flameSystem } from '../src/diagrams/flame.js';
import { gumowskiMiraParameters, gumowskiMiraStep } from '../src/diagrams/gumowski-mira.js';
import { invertibleMaps } from '../src/diagrams/invertible-maps.js';
import { cloud, createOrbits, createStreaks, planarMaps, planarStep } from '../src/diagrams/planar-maps.js';
import { exhibitRandom } from '../src/diagrams/random.js';
import { addBatch, batchSize, createBatch, createCells, settleCells, smoothCells } from '../src/rendering/raster/density-cells.js';
import { always, brightness, contrast, lightInside, near, render, viewAt } from './density-support.mjs';

test('the grid keeps the light of every point, and smoothing hardly changes it', async () => {
  const cells = createCells(200, 150), batch = createBatch(), random = exhibitRandom(5);
  let light = 0, hue = 0;
  for (let k = 0; k < 40; k++) {
    for (let i = 0; i < batchSize; i++) {
      batch.columns[i] = 40 + 120 * random();
      batch.rows[i] = 40 + 70 * random();
      batch.weights[i] = random();
      batch.hues[i] = random();
      light += batch.weights[i];
      hue += batch.weights[i] * batch.hues[i];
    }
    addBatch(cells, batch);
  }
  settleCells(cells);
  const sum = (data, channel) => data.reduce((total, value, index) => (index % 2 === channel ? total + value : total), 0);
  near(sum(cells.data, 0), light, 1e-4, 'light');
  near(sum(cells.data, 1), hue, 1e-4, 'hue');
  near(cells.weights, light, 1e-4, 'weights');
  near(sum(await smoothCells(cells, 1, 0, always), 0), light, 0.02, 'smoothed light');
});

test('four parts add up the same picture as one', async () => {
  for (const name of ['fern', 'flame', 'dejong', 'clifford', 'tinkerbell', 'buddha']) {
    const job = { name, width: 40, height: 36 }, alone = await render(job), together = await render(job, 4);
    assert(brightness(alone) > 8, `${name} is dark`);
    const largest = alone.reduce((most, value, index) => Math.max(most, Math.abs(value - together[index])), 0);
    // The sums only differ by the rounding of their order.
    assert(largest <= 6, `${name} differs by ${largest} levels`);
  }
});

test('enlarged parts of the fern and of every flame get their share of the points', async () => {
  const figures = [
    ['fern', (...view) => fernPoints(...view, { pause: always })],
    ...flames.map(({ label }, preset) => [label, (...view) => flamePoints(preset, ...view, { pause: always })]),
  ];
  const spots = { fern: { x: 0.24, y: -0.1, size: 0.12 } };
  for (const [name, points] of figures) {
    const spot = spots[name] ?? { x: 0.531, y: -0.662, size: 0.12 };
    // The same spot as a small part of a picture of the whole figure, which no piece misses.
    const wide = await lightInside(async (viewport) => {
      const whole = await points({ left: -2, top: 2, step: 0.004 }, 1000, 1000);
      return (stream) => {
        const next = whole(stream);
        return (batch) => {
          const total = next(batch);
          for (let i = 0; i < batch.count; i++) {
            batch.columns[i] = (batch.columns[i] * 0.004 - 2 - viewport.left) / viewport.step;
            batch.rows[i] = (batch.rows[i] * 0.004 - 2 + viewport.top) / viewport.step;
          }
          return total;
        };
      };
    }, spot, 6000, { count: true });
    near(await lightInside(points, spot, 1200, { count: true }), wide, 0.08, name);
  }
});

test('the first two flames keep the formulas of the earlier versions', () => {
  const earlier = [
    (u, v) => {
      const radius = u * u + v * v;
      return [u * Math.sin(radius) - v * Math.cos(radius), u * Math.cos(radius) + v * Math.sin(radius)];
    },
    (u, v) => [0.7 * u + 0.3 * Math.sin(2.4 * u), 0.7 * v + 0.3 * Math.sin(2.4 * v)],
  ];
  earlier.forEach((bend, preset) => {
    const { maps } = flameSystem(preset);
    maps.forEach(({ apply, share }, index) => {
      near(share, 1 / maps.length, 1e-9, 'share');
      const angle = index * 2 * Math.PI / maps.length, cos = Math.cos(angle), sin = Math.sin(angle);
      for (const [x, y] of [[0.3, -0.8], [-1.1, 0.2]]) {
        const [toX, toY] = bend((x * cos - y * sin) * 0.54 + 0.61 * cos, (x * sin + y * cos) * 0.54 + 0.61 * sin);
        const xs = Float64Array.of(x), ys = Float64Array.of(y);
        apply(xs, ys, 1);
        assert(Math.hypot(xs[0] - toX, ys[0] - toY) < 1e-7);
      }
    });
  });
});

test('streaks bring the same light into a small part of a map as free orbits', () => {
  for (const [name, x, y, size] of [['dejong', 0.05, 0.1, 0.24], ['clifford', -0.02, -0.32, 0.24], ['tinkerbell', -0.08, -0.39, 0.12]]) {
    const box = [x - size / 2, y - size / 2, x + size / 2, y + size / 2], orbits = createOrbits(name, 512, 3);
    const inside = (px, py) => px > box[0] && px < box[2] && py > box[1] && py < box[3];
    let hits = 0, right = 0;
    const steps = 3000;
    for (let step = 0; step < steps; step++) {
      const { x: xs, y: ys } = orbits();
      for (let i = 0; i < 512; i++) {
        if (!inside(xs[i], ys[i])) continue;
        hits++;
        if (xs[i] > x) right++;
      }
    }
    const next = createStreaks(name, 512, 4, planarMaps[name].forms[0].parameters, box, size / 900);
    const xs = new Float64Array(512), ys = new Float64Array(512), before = new Float64Array(512);
    let light = 0, lightRight = 0, total = 0;
    for (let turn = 0; total < 512 * steps; turn++) {
      const { found, steps: used } = next(xs, ys, before);
      total += used;
      for (let i = 0; i < found; i++) {
        // The streaks end a little outside; those from outside that would reach in are missing.
        light += 1 / cloud;
        if (xs[i] > x) lightRight += 1 / cloud;
      }
    }
    near(light / total, hits / (512 * steps), 0.1, name);
    assert(Math.abs(lightRight / light - right / hits) < 0.03, `${name}: ${lightRight / light} instead of ${right / hits} on the right`);
  }
});

test('the inverse maps undo a step and know its derivatives', async () => {
  const cases = [
    ['ikeda', undefined, (x, y) => planarStep('ikeda', x, y), 1e-8],
    ['henon', undefined, (x, y) => planarStep('henon', x, y), 1e-12],
    ...gumowskiMiraParameters.map((mu) => ['gumowskiMira', { mu }, (x, y) => gumowskiMiraStep(x, y, mu), 1e-6]),
  ];
  for (const [name, options, step, tolerance] of cases) {
    const { inverse } = await invertibleMaps[name](options), to = new Float64Array(7), after = new Float64Array(7), h = 1e-5;
    for (const [x, y] of [[0.4, 0.2], [-0.7, 0.35], [1.1, -0.3]]) {
      const [nextX, nextY] = step(x, y);
      inverse(nextX, nextY, to);
      assert(Math.hypot(to[0] - x, to[1] - y) < tolerance, `${name} came back to (${to[0]}, ${to[1]})`);
      inverse(nextX + h, nextY, after);
      assert(Math.hypot((after[0] - to[0]) / h - to[2], (after[1] - to[1]) / h - to[4]) < 1e-3 * (1 + Math.abs(to[4])), `${name} derivative by x`);
      inverse(nextX, nextY + h, after);
      assert(Math.hypot((after[0] - to[0]) / h - to[3], (after[1] - to[1]) / h - to[5]) < 1e-3 * (1 + Math.abs(to[5])), `${name} derivative by y`);
      assert(Math.abs(Math.log(Math.abs(to[2] * to[5] - to[3] * to[4])) - to[6]) < 2e-3, `${name} change of area`);
    }
  }
});

test('the maps drawn backward are bright where their orbits go, also in enlarged views', async () => {
  const [x, y] = [0.6313544770895048, 0.18940634312685142], zoom = 6, width = 64, height = 60;
  for (const [name, spotX, spotY] of [['henon', x, y], ['ikeda', 1.05, 0.25]]) {
    const size = diagrams[name].span / 2 ** zoom, step = size / height;
    const pixels = await render({ name, view: viewAt(spotX, spotY, zoom) });
    const visits = new Float64Array(width * height), orbits = createOrbits(name, 512, 8);
    for (let k = 0; k < 20000; k++) {
      const { x: xs, y: ys } = orbits();
      for (let i = 0; i < 512; i++) {
        const column = Math.floor((xs[i] - spotX) / step + width / 2), row = Math.floor((spotY - ys[i]) / step + height / 2);
        if (column >= 0 && column < width && row >= 0 && row < height) visits[row * width + column]++;
      }
    }
    const usual = visits.reduce((sum, count) => sum + count, 0) / visits.filter((count) => count).length;
    const means = [(count) => count > usual, (count) => count === 0].map((chosen) => {
      let sum = 0, count = 0;
      visits.forEach((value, index) => {
        if (!chosen(value)) return;
        count++;
        sum += pixels[4 * index] + pixels[4 * index + 1] + pixels[4 * index + 2];
      });
      return sum / count / 3;
    });
    assert(means[0] > 2 * means[1], `${name}: ${means[0]} on the strands, ${means[1]} beside them`);
  }
});

test('maps drawn backward are as bright in small pictures as in large ones', async () => {
  for (const name of ['henon', 'ikeda', 'gumowskiMira']) {
    const [small, large] = [await render({ name, width: 48, height: 48 }), await render({ name, width: 96, height: 96 })].map(brightness);
    near(small, large, 0.04, name);
  }
});

test('views beside the figure are drawn without an error', async () => {
  for (const name of ['fern', 'flame', 'dejong', 'tinkerbell', 'buddha', 'henon', 'ikeda']) {
    for (const [x, y, zoom] of [[30, 30, 0], [1.4, 1.3, Number(diagrams[name].maxLevel)]]) {
      const pixels = await render({ name, view: viewAt(x, y, zoom), pass: 0, width: 24, height: 20 });
      assert.equal(pixels.length, 4 * 24 * 20);
      assert(brightness(pixels) < 45, `${name} is bright beside the figure`);
    }
  }
});

test('the automatic zoom ends at a structure with every form of a figure', async () => {
  const choicesOf = (name, key) => Object.keys(diagrams[name].options[key].choices).map(Number);
  const figures = [
    ['fern'], ['henon'], ['ikeda'], ['tinkerbell'], ['flame', 'preset', flames.map((_, preset) => preset)],
    ...[['dejong', 'form'], ['clifford', 'form'], ['gumowskiMira', 'mu'], ['buddha', 'upright']].map(([name, key]) => [name, key, choicesOf(name, key)]),
  ];
  for (const [name, key, choices = [undefined]] of figures) {
    const { maxLevel: level } = diagrams[name];
    for (const choice of choices) {
      const options = key && { [key]: choice }, [x, y] = zoomTarget(name, options);
      const view = { x: x << level, y: y << level, level, phase: 0 };
      const found = contrast(await render({ name, options, view, pass: 1 }));
      // The shells of this form are smooth, however close one looks.
      if (choice !== 0.61) assert(found > 0.015, `${name} ${choice}: ${found}`);
    }
  }
});
