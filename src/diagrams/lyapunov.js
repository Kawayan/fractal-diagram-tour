import { linearCycleRamp, rampSize } from '../rendering/color-ramp.js';
import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { createAdder, halfDirection, lightDirection } from '../rendering/raster/shading.js';
import { advance, findCycle, measure } from './logistic-orbits.js';
import { smooth } from './smooth.js';

// The factor of the logistic map takes the values A and B in the order of a sequence. The
// Lyapunov exponent is the mean logarithm of the stretching along an orbit: below zero
// neighboring orbits meet in a stable cycle, above zero they part (chaos).
export const lyapunovSequences = ['AB', 'AABB', 'AABAB', 'ABBB', 'AAAAABBBBB', 'BBBBBBAAAAAA'];

// Every stable cycle attracts an orbit that starts at the critical point x = 1/2 in some
// phase of the sequence. The orbit from the first letter comes first. Those from the first
// other letter and from the letters after these two find nearly all cycles that pass behind
// it, and those of factors above 4.
const orders = lyapunovSequences.map((sequence) => {
  const letters = Array.from(sequence, (letter) => Number(letter === 'B')), { length } = letters;
  const turn = letters.indexOf(1 - letters[0]);
  const phases = new Set([0, turn, 1, turn + 1].map((phase) => phase % length));
  return [...phases].map((phase) => Uint8Array.from(letters, (_, index) => letters[(index + phase) % length]));
});

// The exponent for A and B from the orbit of the critical point.
export function lyapunovExponent(a, b, sequence = 'AB', steps = 4800) {
  const letters = orders[lyapunovSequences.indexOf(sequence)][0];
  const points = { a: [a], b: [b], u: [0] }, exponent = [0];
  advance(letters, points, [0], 1, Math.ceil(1200 / letters.length));
  measure(letters, points, exponent, [0], 1, steps);
  return exponent[0];
}

const batch = 128; // the largest number of points evaluated at once

export function renderLyapunov(job, { left, top, step }, isCurrent) {
  const layers = orders[job.options.sequence];
  const { length } = layers[0];
  const inRounds = (steps) => Math.max(2, Math.ceil(steps / length));

  // Closer views show narrower windows with longer cycles, which take longer to settle.
  const growth = 2 ** Math.max(0, (Math.log2(0.002 / step) - 5) / 6);
  const effort = 1 + (growth - 1) * Math.max(1, length / 6);
  const settlingRounds = effort > 1 ? inRounds(288 * (effort - 1)) : 0;
  const steps = 192, lateSteps = 96 * Math.round(Math.sqrt(effort));
  const longestCycle = inRounds(Math.max(64, 12 * length) * growth);
  // A window as wide as a pixel holds its orbit within a distance of about √step.
  const near = Math.min(1e-3, 6 * Math.sqrt(step));

  const a = new Float64Array(batch), b = new Float64Array(batch), u = new Float64Array(batch);
  const points = { a, b, u };
  const exponent = new Float64Array(batch), lateExponent = new Float64Array(batch);
  const cycle = { period: 0, multiplier: 0, gradientA: 0, gradientB: 0 };
  // The points that are not covered yet, and those of them whose orbit is still open.
  const list = new Uint8Array(batch), open = new Uint8Array(batch);
  let count, waiting, kept;
  const clear = new Float64Array(batch); // the share of a point that its cycles so far leave open
  const edge = new Float64Array(batch); // how much of that is the dark edge of a window
  const chaos = new Float64Array(batch); // the exponent of an orbit without a cycle, or NaN
  const besideA = new Float64Array(batch), besideB = new Float64Array(batch); // a point next to a thin window

  const ramp = linearCycleRamp(job.palette), { peak } = job.palette;
  // Chaos has the tones at the far end of the gradient, and stays dark in every palette.
  const far = 3 * Math.floor(0.925 * rampSize);
  const dim = Math.min(1, 0.024 / (0.2126 * ramp[far] + 0.7152 * ramp[far + 1] + 0.0722 * ramp[far + 2]));
  let light, first;

  const addColor = createAdder(ramp), add = (point, position, amount) => addColor(light, 3 * (first + point), position, amount);

  // A window of stable cycles is shaded as a tube. The multiplier runs from −1 to 1 across it,
  // and is 0 on the crest, where the cycle contains the critical point.
  function addCycle(point) {
    const { multiplier, gradientA, gradientB } = cycle;
    const slope = Math.hypot(gradientA, gradientB) || 1e-300, width = 2 / slope;
    const solid = smooth((width / step - 0.5) / 2);
    // Its dark edges let the windows of the other orbits show through.
    const share = clear[point], cover = share * solid * (1 - multiplier ** 8);
    clear[point] -= cover;
    edge[point] = Math.max(edge[point], solid);
    // Beyond the side where the cycle disappears lies the chaos that a thin window is set in.
    besideA[point] = a[point] + 2.5 * width * gradientA / slope;
    besideB[point] = b[point] + 2.5 * width * gradientB / slope;

    const nx = multiplier * gradientA / slope, ny = multiplier * gradientB / slope;
    const nz = Math.sqrt(Math.max(0, 1 - multiplier * multiplier));
    const lit = 0.5 + 0.5 * (nx * lightDirection[0] + ny * lightDirection[1] + nz * lightDirection[2]);
    const shine = Math.max(0, nx * halfDirection[0] + ny * halfDirection[1] + nz * halfDirection[2]) ** 60;
    // The stretching over one round shades a window at any depth like the widest one.
    const stability = -Math.log(Math.abs(multiplier) + 1e-300) / (2 * (length / 2) ** 0.7);
    const body = 1 - Math.exp(-1.2 * stability), crest = 1 - Math.exp(-0.22 * stability);
    const bright = 0.05 + 0.92 * body * (0.1 + 1.05 * lit * lit) + 0.5 * crest * crest;
    const tone = bright < 0.7 ? bright : 1 - 0.3 * Math.exp((0.7 - bright) / 0.3);
    add(point, tone * peak * Math.sqrt(share), cover * (0.25 + lit * lit));
    add(point, 0.9 * peak, cover * 0.5 * shine * body * body);
  }

  // Adds the cycles up to a length that the open orbits have reached. Only orbits whose
  // latest steps did not stretch by more than `limit` in all are worth the search.
  function search(letters, longest, limit = Infinity) {
    let still = 0;
    for (let index = 0; index < waiting; index++) {
      const point = open[index];
      if (!(Math.abs(u[point]) < 2)) list[kept++] = point;
      else if ((limit === Infinity || lateExponent[point] * lateSteps < limit)
        && findCycle(letters, a[point], b[point], u[point], longest, cycle, near)) {
        addCycle(point);
        if (clear[point] > 0.004) list[kept++] = point;
      } else open[still++] = point;
    }
    waiting = still;
  }

  // Follows the orbits from the critical point and adds the windows they show.
  function addLayer(letters, isFirst) {
    waiting = count;
    kept = 0;
    for (let index = 0; index < count; index++) u[open[index] = list[index]] = 0;
    advance(letters, points, open, waiting, inRounds(32));
    search(letters, inRounds(8));
    advance(letters, points, open, waiting, inRounds(64));
    search(letters, inRounds(24));
    advance(letters, points, open, waiting, settlingRounds);
    if (isFirst) measure(letters, points, exponent, open, waiting, steps);
    else advance(letters, points, open, waiting, inRounds(steps));
    measure(letters, points, lateExponent, open, waiting, lateSteps);
    search(letters, longestCycle, 1);
    for (let index = 0; index < waiting; index++) {
      const point = open[index];
      if (isFirst) chaos[point] = (steps * exponent[point] + lateSteps * lateExponent[point]) / (steps + lateSteps);
      list[kept++] = point;
    }
    count = kept;
  }

  function addChaos() {
    // A window too thin to cover its pixel stands in chaos whose exponent is not known yet.
    waiting = 0;
    for (let index = 0; index < count; index++) {
      const point = list[index];
      if (edge[point] === 1 || !Number.isNaN(chaos[point]) || Number.isNaN(besideA[point])) continue;
      a[point] = besideA[point];
      b[point] = besideB[point];
      u[point] = 0;
      open[waiting++] = point;
    }
    advance(layers[0], points, open, waiting, inRounds(96));
    measure(layers[0], points, chaos, open, waiting, steps);

    for (let index = 0; index < count; index++) {
      const point = list[index], disorder = Number.isNaN(chaos[point]) ? 0.45 : Math.max(0, chaos[point]);
      add(point, 0.02, 0.6 * clear[point] * edge[point]);
      // A factor above 4 throws orbits out of [0, 1], the sooner the larger it is.
      const outside = Math.sqrt(Math.max(0, 1 - 4 / a[point])) + Math.sqrt(Math.max(0, 1 - 4 / b[point]));
      const share = clear[point] * (1 - edge[point]), inside = share * Math.exp(-12 * outside);
      add(point, 0.9999 - 0.055 * (1 - Math.exp(-disorder / 0.12)) - 0.025 * smooth(disorder / 0.75), dim * inside);
      add(point, 1, share - inside);
    }
  }

  function evaluate(columns, rows, from, to, colors) {
    count = to - from;
    first = from;
    light = colors;
    light.fill(0, 3 * from, 3 * to);
    for (let index = 0; index < count; index++) {
      a[index] = left + columns[from + index] * step;
      b[index] = top - rows[from + index] * step;
      clear[index] = 1;
      edge[index] = 0;
      chaos[index] = NaN;
      besideA[index] = NaN;
      list[index] = index;
    }
    for (const letters of layers) addLayer(letters, letters === layers[0]);
    addChaos();
  }

  return renderPixels(job, evaluate, isCurrent);
}
