import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buddhabrotPoints } from '../src/diagrams/buddhabrot.js';
import { allLight, buddhabrotMiddle, followOrbit, longestOrbit } from '../src/diagrams/buddhabrot-orbits.js';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { exhibitRandom } from '../src/diagrams/random.js';
import { createBatch } from '../src/rendering/raster/density-cells.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { always, brightness, lightInside, near, render } from './density-support.mjs';

test('Buddhabrot orbits follow z² + c until they leave the circle of radius 2', () => {
  assert.equal(followOrbit(-0.1, 0.1), 0);
  assert.equal(followOrbit(-1, 0.05), 0);
  // Inside a small copy of the set, which has no closed form.
  assert.equal(followOrbit(-1.7549, 0), 0);
  const random = exhibitRandom(12);
  for (let k = 0; k < 500; k++) {
    const cx = -2 + 2.5 * random(), cy = 1.2 * random();
    let x = 0, y = 0, steps = 0;
    while (steps < longestOrbit) {
      [x, y] = [x * x - y * y + cx, 2 * x * y + cy];
      if (x * x + y * y > 4) break;
      steps++;
    }
    assert.equal(followOrbit(cx, cy), steps === longestOrbit ? 0 : steps);
  }
});

test('the light of the Buddhabrot adds up to its known sum, evenly on both sides', async () => {
  const viewport = { left: -2.5, top: 2, step: 0.01 }, next = (await buddhabrotPoints(viewport, 500, 500, 1, { pause: always }))(0), batch = createBatch();
  let light = 0, total = 0;
  for (let k = 0; k < 15000; k++) {
    total += next(batch);
    for (let i = 0; i < batch.count; i++) light += batch.weights[i];
    if (k % 1000 === 0) for (let i = 0; i < batch.count; i += 2) assert(Math.abs(batch.columns[i] + batch.columns[i + 1] - 500) < 1e-3);
  }
  // `total` counts all light as one.
  near(light / total, 1, 0.05, `light of ${allLight}`);
});

test('the two ways to sample the Buddhabrot agree about enlarged views', async () => {
  const spot = { x: 0.1, y: 0.05, size: 0.4 };
  const points = (viewport, columns, rows) => buddhabrotPoints(viewport, columns, rows, 1, { pause: always });
  // A larger picture around the spot is sampled directly.
  const direct = await lightInside(async (viewport, side) => {
    const { left, top, step } = viewport;
    const next = await buddhabrotPoints({ left: left - side * step, top: top + side * step, step }, 3 * side, 3 * side, 1, { pause: always });
    return (stream) => {
      const inner = next(stream);
      return (batch) => {
        const total = inner(batch);
        for (let i = 0; i < batch.count; i++) {
          batch.columns[i] -= side;
          batch.rows[i] -= side;
        }
        return total;
      };
    };
  }, spot, 24000);
  near(await lightInside(points, spot, 12000), direct, 0.12, 'light');
});

test('a higher exposure makes the Buddhabrot brighter, and turning it over mirrors it', async () => {
  const lightAt = async (samples) => brightness(await render({ name: 'buddha', options: { samples } }));
  const dim = await lightAt(4000), usual = await lightAt(48000), bright = await lightAt(144000);
  assert(dim < 0.7 * usual && usual < 0.9 * bright, `${dim}, ${usual}, ${bright}`);
  assert(Math.abs(buddhabrotMiddle - Number(diagrams.buddha.centerY) / Number(toViewFixed(1))) < 1e-9);
  const width = 64, height = 60, upright = await render({ name: 'buddha' }), turned = await render({ name: 'buddha', options: { upright: 0 } });
  let difference = 0;
  for (let row = 0; row < height; row++) {
    for (let index = 0; index < 4 * width; index++) difference += Math.abs(upright[4 * width * row + index] - turned[4 * width * (height - 1 - row) + index]);
  }
  assert(difference / upright.length < 4, `${difference / upright.length} levels apart`);
});
