import { linearCycleRamp } from '../rendering/color-ramp.js';
import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { createAdder } from '../rendering/raster/shading.js';
import { smooth } from './smooth.js';

// World units per unit of flux.
const fluxWidth = 7;

// The fraction with the smallest denominator from low to high, as [p, q].
export function simplestFraction(low, high) {
  let p0 = 0, q0 = 1, p1 = 1, q1 = 0;
  for (;;) {
    const whole = Math.ceil(low);
    if (whole <= high) return [whole * p1 + p0, whole * q1 + q0];
    const part = whole - 1;
    [p0, p1] = [p1, part * p1 + p0];
    [q0, q1] = [q1, part * q1 + q0];
    [low, high] = [1 / (high - part), 1 / (low - part)];
  }
}

function inverse(p, q) {
  let a = ((p % q) + q) % q, b = q, x = 1, y = 0;
  while (b) {
    const times = Math.floor(a / b);
    [a, b] = [b, a - times * b];
    [x, y] = [y, x - times * y];
  }
  return ((x % q) + q) % q;
}

// The mean of log|k + 2 cos x + 2 cos y| is log k plus this correction, tabulated over
// 4/k from 0 to 1. Its derivative in log k is a complete elliptic integral.
const correctionSteps = 1024;
let corrections;

function meanSlope(k) {
  let a = 1, b = Math.sqrt(1 - 16 / (k * k));
  for (let i = 0; i < 5; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  return 1 / a;
}

function meanLogarithm(k) {
  if (!corrections) {
    corrections = new Float64Array(correctionSteps + 1);
    for (let i = 0; i < correctionSteps; i++) {
      const ratio = (i + 0.5) / correctionSteps;
      corrections[i + 1] = corrections[i] - (meanSlope(4 / ratio) - 1) / (i + 0.5);
    }
  }
  const at = 4 / k * correctionSteps, index = Math.min(correctionSteps - 1, Math.floor(at));
  return Math.log(k) + corrections[index] + (at - index) * (corrections[index + 1] - corrections[index]);
}

// Values of the recurrence are scaled down when they exceed this.
const huge = 1e100;

// The squared hopping amplitudes along one magnetic cell at flux p/q.
export function harperChain(p, q) {
  const links = new Float64Array(q);
  for (let n = 1; n < q; n++) links[n] = 4 * Math.sin(Math.PI * ((n * p) % q) / q) ** 2;
  return { q, links, inverse: q > 1 ? inverse(p, q) : 0 };
}

// Finds where four energies lie in the spectrum of Harper's equation. For each it leaves
// three numbers in found: the Chern number of the gap around it, or NaN inside a band; the
// inverse localization length there, averaged over both momenta; and its derivative.
//
// In a gauge without phases the characteristic polynomial is P(E) − 2 cos x − 2 cos y with
// P from a three-term recurrence. The energy is in a band exactly if |P| ≤ 4, and the sign
// changes of the recurrence count the bands above it (Sturm). With r of the q bands below
// a gap, its Chern number t solves r ≡ t p modulo q with the smallest |t|.
//
// Each step waits for the one before, so a processor takes four energies side by side
// almost as fast as one.
export function locateEnergies(chain, energies, found) {
  const { q, links } = chain;
  const energy0 = energies[0];
  let before0 = 1, value0 = energy0, slopeBefore0 = 0, slope0 = 1, above0 = Number(value0 < 0), scale0 = 0;
  const energy1 = energies[1];
  let before1 = 1, value1 = energy1, slopeBefore1 = 0, slope1 = 1, above1 = Number(value1 < 0), scale1 = 0;
  const energy2 = energies[2];
  let before2 = 1, value2 = energy2, slopeBefore2 = 0, slope2 = 1, above2 = Number(value2 < 0), scale2 = 0;
  const energy3 = energies[3];
  let before3 = 1, value3 = energy3, slopeBefore3 = 0, slope3 = 1, above3 = Number(value3 < 0), scale3 = 0;
  for (let n = 1; n < q;) {
    const pause = Math.min(q, n + 32);
    for (; n < pause; n++) {
      const link = links[n];
      const next0 = energy0 * value0 - link * before0;
      const nextSlope0 = value0 + energy0 * slope0 - link * slopeBefore0;
      above0 = above0 + Number(next0 * value0 < 0) | 0;
      before0 = value0;
      value0 = next0;
      slopeBefore0 = slope0;
      slope0 = nextSlope0;
      const next1 = energy1 * value1 - link * before1;
      const nextSlope1 = value1 + energy1 * slope1 - link * slopeBefore1;
      above1 = above1 + Number(next1 * value1 < 0) | 0;
      before1 = value1;
      value1 = next1;
      slopeBefore1 = slope1;
      slope1 = nextSlope1;
      const next2 = energy2 * value2 - link * before2;
      const nextSlope2 = value2 + energy2 * slope2 - link * slopeBefore2;
      above2 = above2 + Number(next2 * value2 < 0) | 0;
      before2 = value2;
      value2 = next2;
      slopeBefore2 = slope2;
      slope2 = nextSlope2;
      const next3 = energy3 * value3 - link * before3;
      const nextSlope3 = value3 + energy3 * slope3 - link * slopeBefore3;
      above3 = above3 + Number(next3 * value3 < 0) | 0;
      before3 = value3;
      value3 = next3;
      slopeBefore3 = slope3;
      slope3 = nextSlope3;
    }
    if (value0 > huge || value0 < -huge) {
      before0 /= huge;
      value0 /= huge;
      slopeBefore0 /= huge;
      slope0 /= huge;
      scale0++;
    }
    if (value1 > huge || value1 < -huge) {
      before1 /= huge;
      value1 /= huge;
      slopeBefore1 /= huge;
      slope1 /= huge;
      scale1++;
    }
    if (value2 > huge || value2 < -huge) {
      before2 /= huge;
      value2 /= huge;
      slopeBefore2 /= huge;
      slope2 /= huge;
      scale2++;
    }
    if (value3 > huge || value3 < -huge) {
      before3 /= huge;
      value3 /= huge;
      slopeBefore3 /= huge;
      slope3 /= huge;
      scale3++;
    }
  }
  describe(chain, value0, slope0, above0, scale0, found, 0);
  describe(chain, value1, slope1, above1, scale1, found, 3);
  describe(chain, value2, slope2, above2, scale2, found, 6);
  describe(chain, value3, slope3, above3, scale3, found, 9);
}

function describe({ q, inverse: factor }, value, slope, above, scale, found, at) {
  const size = Math.abs(value);
  if (!scale && size <= 4) {
    found[at] = NaN;
    found[at + 1] = found[at + 2] = 0;
    return;
  }
  const chern = ((q - above) * factor) % q, large = scale || size > 1e7;
  found[at] = 2 * chern > q ? chern - q : chern;
  found[at + 1] = ((large ? Math.log(size) : meanLogarithm(size)) + scale * Math.log(huge)) / q;
  found[at + 2] = slope / value * (large ? 1 : meanSlope(size)) / q;
}

// The rows of a column are divided into cells of this height. Where a cell lies in one gap,
// the relief is smooth enough to interpolate it.
const cellRows = 8;

// Whether two samples lie in one gap, with nearly the same slope.
const alike = (samples, a, b) => samples[3 * a] === samples[3 * b] && Math.abs(samples[3 * a + 2] - samples[3 * b + 2]) < 0.15;

// Light from below for the relief of the gaps, and the direction of its reflection.
const light = [-0.7192, 0.6947], shine = [-0.3625, 0.932];

export function renderButterfly(job, { left, top, step }, isCurrent) {
  const { palette, height } = job;
  const ramp = linearCycleRamp(palette), { peak } = palette;
  const half = 0.5 * step / fluxWidth;
  const chains = new Map(), columnsSeen = [];
  const energies = new Float64Array(4), sampled = new Float64Array(12), found = new Float64Array(3);
  // One more cell above and below the picture, for samples between pixels at its edges.
  const cells = Math.ceil(height / cellRows) + 2;

  function chainAt(column) {
    const seen = columnsSeen[column];
    if (seen) return seen;
    const flux = (left + column * step) / fluxWidth + 0.5;
    const [p, q] = simplestFraction(flux - half, flux + half);
    const own = ((p % q) + q) % q, key = q * 1048576 + own;
    let chain = chains.get(key);
    if (!chain) {
      chain = harperChain(own, q);
      chain.edges = new Float64Array(3 * (cells + 5)).fill(Infinity);
      chain.cells = [];
      chains.set(key, chain);
    }
    const outside = Math.max(-flux, flux - 1);
    const entry = { chain, strength: outside > half ? 0.24 * Math.exp(-outside * 3.2) : 1 };
    if (Number.isInteger(column) && column >= 0) columnsSeen[column] = entry;
    return entry;
  }

  // Samples the upper edge of a cell, and of the three below it.
  function sampleEdges(chain, cell) {
    if (chain.edges[3 * cell] !== Infinity) return;
    for (let i = 0; i < 4; i++) energies[i] = top - (cell - 1 + i) * cellRows * step;
    locateEnergies(chain, energies, sampled);
    chain.edges.set(sampled, 3 * cell);
  }

  // The samples at the nine rows of a cell, or only its two edges if it is smooth.
  function cellAt(chain, cell) {
    if (chain.cells[cell]) return chain.cells[cell];
    sampleEdges(chain, cell);
    sampleEdges(chain, cell + 1);
    const { edges } = chain;
    let samples;
    if (alike(edges, cell, cell + 1)) samples = edges.slice(3 * cell, 3 * cell + 6);
    else {
      samples = new Float64Array(3 * (cellRows + 1));
      samples.set(edges.subarray(3 * cell, 3 * cell + 3));
      samples.set(edges.subarray(3 * cell + 3, 3 * cell + 6), 3 * cellRows);
      for (const rows of [[1, 3, 5, 7], [2, 4, 6, 6]]) {
        for (let i = 0; i < 4; i++) energies[i] = top - ((cell - 1) * cellRows + rows[i]) * step;
        locateEnergies(chain, energies, sampled);
        for (let i = 0; i < 4; i++) samples.set(sampled.subarray(3 * i, 3 * i + 3), 3 * rows[i]);
      }
    }
    chain.cells[cell] = samples;
    return samples;
  }

  // Leaves the gap at a row in `found`.
  function locate(chain, row) {
    const cell = Math.floor(row / cellRows) + 1;
    if (cell >= 0 && cell < cells) {
      const samples = cellAt(chain, cell);
      const rows = samples.length === 6 ? cellRows : 1, position = (row - (cell - 1) * cellRows) / rows;
      const index = Math.floor(position), t = position - index, u = 1 - t;
      const a = 3 * index, b = a + 3;
      if (t === 0 || alike(samples, index, index + 1)) {
        const length = -rows * step;
        found[0] = samples[a];
        found[1] = t === 0 ? samples[a + 1] : u * u * (1 + 2 * t) * samples[a + 1] + t * t * (3 - 2 * t) * samples[b + 1]
          + t * u * length * (u * samples[a + 2] - t * samples[b + 2]);
        found[2] = t === 0 ? samples[a + 2] : u * samples[a + 2] + t * samples[b + 2];
        return;
      }
    }
    energies.fill(top - row * step);
    locateEnergies(chain, energies, sampled);
    for (let i = 0; i < 3; i++) found[i] = sampled[i];
  }

  const addColor = createAdder(ramp), add = (out, at, tone, strength) => addColor(out, at, Math.max(0, Math.min(1, tone)), strength);

  function evaluate(columns, rows, start, end, out) {
    for (let index = start; index < end; index++) {
      const at = 3 * index;
      out[at] = out[at + 1] = out[at + 2] = 0;
      const { chain, strength } = chainAt(columns[index]);
      locate(chain, rows[index]);
      const chern = found[0], gapHeight = found[1];
      if (chern === 0 || 2 * Math.abs(chern) === chain.q) {
        // Outside the spectrum only a faint glow remains around it.
        const glow = chern === 0 ? 0.3 * Math.exp(-3 * gapHeight) : 0;
        add(out, at, peak * glow * strength, 0.6 + glow);
        continue;
      }
      // Gaps too thin for the pixels fade into dark lace, with the bands between them.
      const visible = chern ? smooth(Math.log2(2 * gapHeight / step) / 3) : 0;
      if (visible === 0) {
        add(out, at, 1, strength);
        continue;
      }
      const slope = 1.3 * found[2], up = 1 / Math.sqrt(1 + slope * slope);
      const lit = Math.max(0, up * (light[1] - slope * light[0]));
      let gloss = Math.max(0, up * (shine[1] - slope * shine[0]));
      gloss *= gloss;
      gloss *= gloss;
      gloss *= gloss;
      gloss *= gloss * gloss;
      const order = Math.abs(chern) * 0.6180339887498949 % 1;
      const bright = Math.min(1, (0.3 + 0.52 * order) * (0.62 + 0.56 * lit));
      const tone = chern > 0 ? peak * bright : 1 - (1 - peak) * bright;
      add(out, at, tone, strength * visible * (0.3 + 0.85 * lit));
      add(out, at, peak, strength * visible * 0.16 * gloss);
      add(out, at, 1, strength * (1 - visible));
    }
  }

  return renderPixels(job, evaluate, isCurrent);
}
