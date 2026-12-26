import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { harperChain, locateEnergies, simplestFraction } from '../src/diagrams/hofstadter.js';
import { findCycle } from '../src/diagrams/logistic-orbits.js';
import { lyapunovExponent, lyapunovSequences } from '../src/diagrams/lyapunov.js';
import { logisticColumn, logisticRows, logisticShare } from '../src/diagrams/logistic-density.js';
import { rauzyRegion } from '../src/diagrams/rauzy-copies.js';
import { flows, flowTrajectory, lorenzDerivative, rungeKuttaStep } from '../src/diagrams/flows.js';
import { gumowskiMiraOrbits, gumowskiMiraParameters, gumowskiMiraStep } from '../src/diagrams/gumowski-mira.js';
import { getExhibitPath } from '../src/diagrams/curves.js';
import { toViewFixed } from '../src/view/classic-view.js';
import { dlaPanels } from '../src/view/dla-layout.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';
import { palettes } from '../src/rendering/palettes.js';
import { growDla, measureDla } from '../src/diagrams/dla.js';
import { cellAt } from '../src/diagrams/automaton.js';
import { dlaMeasureMinParticles, measureDlaDimension } from '../src/diagrams/dla-dimension.js';
import { advanceCca, ccaBox, ccaParticles, createCcaState } from '../src/diagrams/cca.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

test('logistic map reaches a fixed point, period doubling and the period-three window', () => {
  for (const [r, period] of [[2.8, 1], [3.2, 2], [3.5, 4], [3.83, 3], [3, 1]]) {
    const { cycle } = logisticColumn(r, 1e-6, 1000);
    if (r === 3) {
      // The branch turns into two exactly here, which no finite orbit settles.
      assert(cycle.length === 4 || cycle.length === 8);
      continue;
    }
    assert.equal(cycle.length, 4 * period, `r = ${r}`);
    const later = logisticColumn(r + 1e-6, 1e-6, 1000).cycle;
    for (let i = 0; i < period; i++) {
      const x = cycle[4 * i];
      assert(Math.abs(r * x * (1 - x) - cycle[4 * ((i + 1) % period)]) < 1e-10);
      let nearest = Infinity;
      for (let j = 0; j < period; j++) nearest = Math.min(nearest, Math.abs(later[4 * j] - x - 1e-6 * cycle[4 * i + 1]));
      assert(nearest < 1e-9);
    }
    if (period === 1) assert(Math.abs(cycle[0] - (1 - 1 / r)) < 1e-10);
  }
});

test('logistic branches part at each fork without a gap, however close the look', () => {
  // The branch of period 2 of x → r x (1 − x) is ((r + 1) ± √((r + 1)(r − 3))) / 2r.
  for (const step of [1e-3, 1e-5, 1e-7, 4e-9]) {
    let last = 2 / 3;
    for (const since of [0.3, 1.3, 2.3, 3.3]) {
      const r = 3 + since * step, { cycle } = logisticColumn(r, step / 2, 1000);
      assert.equal(cycle.length, 8, `${since} steps of ${step}`);
      const i = cycle[0] > cycle[4] ? 0 : 4, exact = (r + 1 + Math.sqrt((r + 1) * (r - 3))) / (2 * r);
      assert(Math.abs(cycle[i] - exact) < 0.02 * (exact - 2 / 3), `${cycle[i]} ${exact}`);
      const open = cycle[i + 2] < cycle[i + 3], half = 1.25 * cycle[i + 1] * step;
      const [from, to] = open ? [cycle[i + 2], cycle[i + 3]] : [cycle[i] - half, cycle[i] + half];
      assert(from <= last + 0.02 * (exact - 2 / 3) && to > exact);
      last = to;
    }
  }
});

test('logistic densities agree with the exact one at r = 4 and with long orbits elsewhere', () => {
  const full = logisticColumn(4, 1e-9, 48000);
  for (const [low, width] of [[0, 0.01], [0.1, 0.002], [0.499, 0.002], [0.7, 1e-5], [0.99, 0.01]]) {
    const exact = 2 / Math.PI * (Math.asin(Math.sqrt(Math.min(1, low + width))) - Math.asin(Math.sqrt(low)));
    assert(Math.abs(logisticShare(full, 4, 1e-9, low, width, 8) / exact - 1) < 0.08);
  }
  for (const r of [3.62, 3.7, 3.9]) {
    const column = logisticColumn(r, 1e-7, 48000), counts = new Float64Array(100), steps = 4000000;
    if (column.cycle) continue;
    let x = 0.42;
    for (let i = -1000; i < steps; i++) {
      x = r * x * (1 - x);
      if (i >= 0) counts[Math.floor(100 * x)]++;
    }
    for (let i = 0; i < 100; i++) assert(Math.abs(logisticShare(column, r, 1e-7, i / 100, 0.01, 8) - counts[i] / steps) < 0.007);
  }
});

test('logistic densities average over the factors of a column', () => {
  const step = 4e-4, parts = 200;
  for (const r of [3.7, 3.76, 3.9]) {
    const column = logisticColumn(r, step / 2, 48000);
    let error = 0, total = 0;
    for (let i = 0; i < 100; i++) {
      const x = 0.5 + i * step;
      let mean = 0;
      for (let k = 0; k < parts; k++) mean += logisticShare(column, r + ((k + 0.5) / parts - 0.5) * step, 0, x, step, 5) / parts;
      error += Math.abs(logisticShare(column, r, step / 2, x, step, 5) - mean);
      total += mean;
    }
    assert(error < 0.04 * total, `${r}: ${error / total}`);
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

test('every μ of the Gumowski–Mira map gives a distinct, reproducible, bounded figure', () => {
  const fingerprints = gumowskiMiraParameters.map((mu) => {
    const first = gumowskiMiraOrbits(mu, 100, 1), repeat = gumowskiMiraOrbits(mu, 100, 1);
    const bins = new Set();
    for (let step = 0; step < 1300; step++) {
      const { x, y } = first();
      if (step < 20) assert.deepEqual({ x, y }, (({ x, y }) => ({ x, y }))(repeat()));
      for (let i = 0; i < x.length; i++) {
        assert(Math.abs(x[i]) < 24 && Math.abs(y[i]) < 24);
        if (step >= 1100) bins.add(`${Math.floor(x[i] * 4)},${Math.floor(y[i] * 4)}`);
      }
    }
    assert(bins.size > 250, `μ = ${mu} should still spread after a long orbit`);
    return [...bins].sort().join(';');
  });
  assert.equal(new Set(fingerprints).size, gumowskiMiraParameters.length);
});

test('Lorenz integration agrees over short times when the step is halved', () => {
  assert.deepEqual(lorenzDerivative([1, 1, 1]), [0, 26, 1 - 8 / 3]);
  const iterate = (initial, dt) => {
    let point = initial;
    for (let i = 0; i < Math.round(1 / dt); i++) point = rungeKuttaStep(lorenzDerivative, point, dt);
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
  const vertices = flowTrajectory('lorenz');
  let left = 0, right = 0;
  assert.equal(vertices.length, 3 * (flows.lorenz.duration / flows.lorenz.step + 1));
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
    // With the renderer's scale, the orbit remains in front of the closest camera.
    assert(Math.hypot(x, y, z - 26) < 36);
    if (x > 10) right++;
    if (x < -10) left++;
  }
  assert(left > 300 && right > 300);
});

test('Rauzy regions contain the projected prefixes before their letter', () => {
  let word = [0];
  while (word.length < 20000) word = word.flatMap((letter) => letter < 2 ? [0, letter + 1] : [0]);
  assert.equal(word.slice(0, 13).join(''), '0102010010201');
  // The projections 1, α − 1 and 1/α of the letters, for the root α of x³ = x² + x + 1.
  const beta = 1.839286755214161, real = (1 - beta) / 2, imaginary = Math.sqrt(1 / beta - real ** 2);
  assert(Math.hypot(real ** 3 - 3 * real * imaginary ** 2 - (real ** 2 - imaginary ** 2) - real - 1,
    3 * real ** 2 * imaginary - imaginary ** 3 - 2 * real * imaginary - imaginary) < 1e-14);
  const steps = [[1, 0], [real - 1, imaginary], [beta * real, -beta * imaginary]];
  let x = 0, y = 0;
  for (const letter of word) {
    assert.equal(rauzyRegion(x, y), letter);
    x += steps[letter][0];
    y += steps[letter][1];
  }
});

test('Rauzy regions have areas in the ratios of the letters and tile the plane', () => {
  const beta = 1.839286755214161, real = (1 - beta) / 2, imaginary = Math.sqrt(1 / beta - real ** 2);
  const shifts = [[2 - real, -imaginary], [1 - beta * real, beta * imaginary]];
  const counts = [0, 0, 0], size = 160;
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      const u = (i + 0.5) / size, v = (j + 0.5) / size;
      const x = u * shifts[0][0] + v * shifts[1][0], y = u * shifts[0][1] + v * shifts[1][1];
      const found = [];
      for (let a = -3; a <= 3; a++) {
        for (let b = -3; b <= 3; b++) {
          const region = rauzyRegion(x - a * shifts[0][0] - b * shifts[1][0], y - a * shifts[0][1] - b * shifts[1][1]);
          if (region >= 0) found.push(region);
        }
      }
      assert.equal(found.length, 1);
      counts[found[0]]++;
    }
  }
  for (let region = 0; region < 3; region++) assert(Math.abs(counts[region] / size ** 2 - beta ** -(region + 1)) < 0.005);
});

test('three Rauzy regions meet at the focus at every zoom level', async () => {
  const [x, y] = diagrams.rauzy.focus;
  for (const level of [3n, 14n, diagrams.rauzy.maxLevel]) {
    const width = 48, height = 40, scale = 2.65, step = scale / height / 2 ** Number(level);
    const found = new Set();
    for (let i = 0; i < width * height; i++) {
      found.add(rauzyRegion(0.5957439419765597 + (i % width - 24) * step, 0.2544258894163699 + (Math.floor(i / width) - 20) * step, 30 + 2 * Number(level)));
    }
    assert.deepEqual([...found].sort(), [0, 1, 2]);
    const pixels = new Uint32Array(await renderRaster({ name: 'rauzy', view: { x: x << level, y: y << level, level, phase: 0 },
      palette: palettes[0], scale, width, height, pass: 1 }, () => true));
    assert(new Set(pixels).size > width * height / 4);
  }
});

test('every diagram has a readable default shared view, including new option choices', () => {
  assert.equal(Object.keys(diagrams).length, 73);
  const camera = { x: 0n, y: 0n, level: 0n, phase: 0 };
  for (const name of Object.keys(diagrams)) {
    const options = initialExhibitOptions(name);
    const decoded = decodeSharedView(encodeSharedView(name, 0, camera, options), diagrams, palettes.length);
    assert.equal(decoded?.diagram, name);
    assert.deepEqual(decoded?.options, options);
  }
});

test('the Lyapunov exponent is the mean logarithm of the stretching along the sequence', () => {
  assert(Math.abs(lyapunovExponent(2.8, 2.8) - Math.log(0.8)) < 1e-9);
  for (const sequence of lyapunovSequences) {
    let x = 0.5, sum = 0;
    for (let step = 0; step < 60000 * sequence.length; step++) {
      const r = sequence[step % sequence.length] === 'A' ? 3.31 : 3.76;
      if (step >= 1200) sum += Math.log(Math.abs(r * (1 - 2 * x)));
      x = r * x * (1 - x);
    }
    assert(Math.abs(lyapunovExponent(3.31, 3.76, sequence, 240000) - sum / (60000 * sequence.length - 1200)) < 5e-3);
  }
});

test('close views next to the end of the period doubling agree with long orbits', () => {
  const r = 3.5722, top = 0.89375, step = 5e-6, rows = 800, near = 20;
  const density = logisticRows(r, step / 2, 120000, top, step, rows);
  const visits = new Float64Array(rows / near), length = 1e4, factors = 101;
  for (let k = 0; k < factors; k++) {
    const factor = r + ((k + 0.5) / factors - 0.5) * step;
    let x = 0.3;
    for (let i = -1000; i < length; i++) {
      x = factor * x * (1 - x);
      const row = (top - x) / step + 0.5;
      if (i >= 0 && row >= 0 && row < rows) visits[Math.floor(row / near)] += 1 / factors;
    }
  }
  let difference = 0, total = 0;
  for (let i = 0; i < visits.length; i++) {
    let sum = 0;
    for (let row = i * near; row < (i + 1) * near; row++) sum += density[row] * step;
    difference += Math.abs(sum - visits[i] / length);
    total += visits[i] / length;
  }
  assert.ok(total > 0.05 && difference < 0.06 * total, `${difference} of ${total}`);
  assert.equal(logisticRows(3.9, step / 2, 120000, top, step, rows), undefined);
});

test('stable cycles of the alternating logistic map have their exact multiplier and its slope', () => {
  const letters = [0, 1], cycle = {};
  const settled = (a, b, rounds) => {
    let u = 0;
    for (let step = 0; step < 2 * rounds; step++) u = 1 - (step % 2 ? b : a) / 2 * (1 - u * u);
    return u;
  };
  // The critical point belongs to the cycle of period three at this factor.
  const superstable = 3.8318740552833157;
  assert(findCycle(letters, superstable, superstable, settled(superstable, superstable, 300), 16, cycle));
  assert.equal(cycle.period, 3);
  assert(Math.abs(cycle.multiplier) < 1e-10);

  for (const [a, b] of [[2.9, 3.1], [3.47, 3.565], [3.836, 3.84], [2.85, 3.8]]) {
    const start = settled(a, b, 20000);
    assert(findCycle(letters, a, b, start, 32, cycle));
    const { period, multiplier, gradientA, gradientB } = cycle;
    assert(Math.abs(multiplier) < 1);
    // Its logarithm per step is the exponent of the orbit that has settled.
    assert(Math.abs(Math.log(Math.abs(multiplier)) / (2 * period) - lyapunovExponent(a, b, 'AB', 96000)) < 2e-3);
    const h = 1e-7, at = (x, y) => (findCycle(letters, x, y, start, 32, cycle), cycle.multiplier);
    assert(Math.abs((at(a + h, b) - at(a - h, b)) / (2 * h) / gradientA - 1) < 1e-4);
    assert(Math.abs((at(a, b + h) - at(a, b - h)) / (2 * h) / gradientB - 1) < 1e-4);
  }
  assert(!findCycle(letters, 4, 4, 0.3, 8, cycle));
});

// The bands from the eigenvalues of the periodic Harper matrix, independent of the recurrence that draws them.
function harperBands(p, q) {
  if (q === 1) return [[-4, 4]];
  const extremum = (phase, twist) => {
    const diagonal = Array.from({ length: q }, (_, index) => 2 * Math.cos(2 * Math.PI * p * index / q + phase));
    // Count eigenvalues below an energy by eliminating the real cyclic tridiagonal matrix.
    const countBelow = (energy) => {
      let count = 0;
      let pivot = diagonal[0] - energy;
      let last = diagonal[q - 1] - energy;
      let link = q === 2 ? 1 + twist : twist;
      for (let i = 0; i < q - 1; i++) {
        if (Math.abs(pivot) < 1e-12) pivot = -1e-12;
        if (pivot < 0) count++;
        last -= link * link / pivot;
        if (i === q - 2) break;
        link = (i === q - 3 ? 1 : 0) - link / pivot;
        pivot = diagonal[i + 1] - energy - 1 / pivot;
      }
      return count + Number(last < 0);
    };
    return diagonal.map((_, index) => {
      let low = -4.01;
      let high = 4.01;
      for (let i = 0; i < 23; i++) {
        const middle = (low + high) / 2;
        if (countBelow(middle) > index) high = middle;
        else low = middle;
      }
      return (low + high) / 2;
    });
  };
  // The two extremal values of cos(q kx) + cos(q ky) give all band edges.
  const a = extremum(0, 1);
  const b = extremum(Math.PI / q, -1);
  return a.map((value, i) => [Math.min(value, b[i]), Math.max(value, b[i])]);
}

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

const gapsAt = (p, q, energies) => {
  const chain = harperChain(p, q), found = new Float64Array(12);
  return energies.map((energy) => {
    locateEnergies(chain, Float64Array.of(energy, -energy, energy, energy + 1e-6), found);
    return { chern: found[0], mirrored: found[3], height: found[1], slope: found[2], nextHeight: found[10] };
  });
};

test('butterfly gaps lie between the bands and carry the Chern numbers of the Diophantine equation', () => {
  let gaps = 0;
  for (let q = 2; q <= 25; q++) {
    for (let p = 1; p < q; p++) {
      if (simplestFraction(p / q, p / q + 1e-9)[1] !== q) continue;
      const bands = harperBands(p, q);
      for (let r = 1; r < q; r++) {
        const low = bands[r - 1][1], high = bands[r][0];
        const [below, above] = bands[r];
        if (above - below > 1e-4) assert(Number.isNaN(gapsAt(p, q, [(below + above) / 2])[0].chern));
        if (high - low < 1e-4) continue;
        const [{ chern, mirrored, height, slope, nextHeight }] = gapsAt(p, q, [low + 0.4 * (high - low)]);
        assert(Number.isInteger((r - chern * p) / q) && 2 * Math.abs(chern) < q);
        assert.equal(mirrored, -chern);
        assert(height > 0 && Math.abs((nextHeight - height) / 1e-6 - slope) < 0.2 * (1 + Math.abs(slope)));
        gaps++;
      }
    }
  }
  assert(gaps > 1500);
});

test('a butterfly gap keeps its Chern number and its height varies continuously with the flux', () => {
  let last;
  for (let i = 0; i <= 200; i++) {
    const [p, q] = simplestFraction(0.27 + i * 1e-4, 0.2700001 + i * 1e-4);
    const [gap] = gapsAt(p, q, [1.4]);
    assert.equal(gap.chern, -1);
    if (last !== undefined) assert(Math.abs(gap.height - last) < 0.007);
    last = gap.height;
  }
});

test('the fixed Julia parameter keeps both sides of the unit circle distinct at 2^40', async () => {
  const level = 40n;
  const view = { x: toViewFixed(1) << level, y: 0n, level, phase: 0 };
  const image = await renderRaster({ name: 'julia', options: { x: 0n, y: 0n, level: 0n }, view,
    scale: 2, palette: palettes[0], width: 9, height: 1, pass: 0 }, () => true);
  // Noise below one level hides the steps of gradients, so equal tones may differ by one.
  const pixels = new Uint8Array(image);
  const contrast = (a, b) => Math.max(...[0, 1, 2].map((channel) => Math.abs(pixels[4 * a + channel] - pixels[4 * b + channel])));
  assert(contrast(0, 3) <= 1);
  assert(contrast(3, 5) > 8);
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
    scale, palette: palettes[7], options,
  };
  const render = async (changes) => new Uint32Array(await renderRaster({ ...job, ...changes }, () => true));
  for (const [width, height] of [[360, 180], [180, 360]]) {
    const comparison = await render({ width, height });
    for (const panel of dlaPanels(width, height)) {
      const single = await render({ width: panel.width, height: panel.height,
        scale: scale * panel.height / Math.min(panel.width, panel.height),
        options: { ...options, compare: 0, shape: panel.shape } });
      const plain = await render({ width: panel.width, height: panel.height,
        scale: scale * panel.height / Math.min(panel.width, panel.height),
        options: { ...options, compare: 0, shape: panel.shape, highlightFrom: undefined } });
      assert.notDeepEqual(single, plain);
      // The glow fades near the seams between the panels.
      const seam = 28;
      for (let row = seam; row < panel.height - seam; row++) {
        const start = (panel.y + row) * width + panel.x;
        assert.deepEqual(comparison.subarray(start + seam, start + panel.width - seam),
          single.subarray(row * panel.width + seam, (row + 1) * panel.width - seam));
      }
    }
    const seedOnly = await render({ width, height, options: { ...options, particles: 1, highlightFrom: undefined } });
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

test('DLA color modes differ, and a cluster that grew in steps looks like one drawn at once', async () => {
  const job = {
    name: 'dla', view: { x: 0n, y: 0n, level: 0n, phase: 0 }, width: 120, height: 100,
    scale: 0.9, palette: palettes[7],
  };
  const render = async (options) => new Uint32Array(await renderRaster({ ...job,
    options: { seed: 9, particles: 400, shape: 0, compare: 0, showRecent: 0, stick: 100, color: 0, ...options } }, () => true));
  const frames = [await render({}), await render({ color: 1 }), await render({ color: 2 })];
  assert.notDeepEqual(frames[1], frames[0]);
  assert.notDeepEqual(frames[2], frames[1]);
  await render({ particles: 40 });
  await render({ particles: 250 });
  assert.deepEqual(await render({}), frames[0]);
  // Far more light comes from the crystal than from the empty corners.
  const brightness = (word) => (word & 255) + (word >> 8 & 255) + (word >> 16 & 255);
  assert(Math.max(...frames[0].map(brightness)) > 400);
  assert(brightness(frames[0][0]) < 160);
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
  const job = { name: 'dla', view: { x: 0n, y: 0n, level: 0n, phase: 0 }, width: 60, height: 40, scale: 3.25, palette: palettes[7] };
  const options = { seed: 5, particles: 1200, shape: 0, compare: 0, showRecent: 0, color: 0, model: 2 };
  const single = new Uint32Array(await renderRaster({ ...job, options }, () => true));
  assert.deepEqual(new Uint32Array(await renderRaster({ ...job, options: { ...options, compare: 1 } }, () => true)), single);
  assert(new Set(single).size > 3);
});

test('cells computed from binary digits match automaton rules 90 and 150', () => {
  const levels = 8, count = 2 ** levels, gap = {};
  for (const rule of [90, 150]) {
    let row = new Uint8Array(2 * count + 1);
    row[count] = 1;
    for (let generation = 0; generation < count; generation++) {
      for (let column = 0; column <= generation; column++) {
        const empty = cellAt(rule, generation, column, levels, gap);
        assert.equal(empty, !row[count + column]);
        if (!empty) continue;
        // The gap narrows by one column on each side in every generation, between filled cells.
        const depth = generation - gap.top;
        assert(depth >= 0 && gap.top + gap.width / 2 > generation);
        for (let c = gap.left + depth; c <= gap.left + gap.width - depth; c++) {
          assert.equal(row[count + c], Number(c === gap.left + depth || c === gap.left + gap.width - depth));
        }
      }
      row = row.map((_, i) => (rule >> (4 * (row[i - 1] ?? 0) + 2 * row[i] + (row[i + 1] ?? 0))) & 1);
    }
  }
});
