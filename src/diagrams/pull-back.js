import { boxBlur } from '../rendering/raster/density-picture.js';
import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { hueCount, linearToneTable, toneCount } from '../rendering/raster/tone-table.js';
import { fastLog, fastPower } from './fast-math.js';
import { timeSlicer } from './yield-task.js';

// Attractors of invertible maps drawn pixel by pixel, exact at any zoom level.
//
// A map carries the density of its attractor along: the density at a point is the one at its
// earlier place, divided by the change of area. Every step back stretches the neighborhood
// of a point across the strands of the attractor, so after enough steps a pixel is as large
// as a cell of a coarse table of the density, and the table tells which strands pass through
// it. On average the change of area just undoes what strands gain in density by being seen
// more finely. That is why the tones of the table hold at every depth.

export const pointsPerBatch = 512;

// The points per cell, slightly smoothed. Every point is shared among the four nearest cells.
async function addUp({ left, bottom, cell, columns, rows }, points, advance) {
  const sums = new Float32Array(columns * rows), counts = new Float32Array(sums.length);
  const pause = timeSlicer(() => true, 8);
  for (let added = 0; added < points; added += pointsPerBatch) {
    await pause();
    const { x, y } = advance();
    for (let i = 0; i < pointsPerBatch; i++) {
      const column = (x[i] - left) / cell - 0.5, row = (y[i] - bottom) / cell - 0.5;
      if (!(column >= 0 && column < columns - 1 && row >= 0 && row < rows - 1)) continue;
      const across = column - (column | 0), up = row - (row | 0), at = (row | 0) * columns + (column | 0);
      sums[at] += (1 - across) * (1 - up);
      sums[at + 1] += across * (1 - up);
      sums[at + columns] += (1 - across) * up;
      sums[at + columns + 1] += across * up;
    }
  }
  for (let row = 1; row < rows - 1; row++) {
    for (let at = row * columns + 1, end = at + columns - 2; at < end; at++) {
      const sides = sums[at - 1] + sums[at + 1] + sums[at - columns] + sums[at + columns];
      const corners = sums[at - columns - 1] + sums[at - columns + 1] + sums[at + columns - 1] + sums[at + columns + 1];
      counts[at] = (4 * sums[at] + 2 * sides + corners) / 16;
    }
  }
  return counts;
}

// Makes the table of an attractor from `points` points of its orbits. It has two tones for
// each cell center, by the logarithm of the density between `floor` and `white`, in shares of
// all points per unit of area: that of the strands, and that of a haze, the density blurred
// over `radius` cells.
export async function createAtlas(frame, points, advance, strands, haze) {
  const { cell, columns, rows } = frame;
  const counts = await addUp(frame, points, advance);
  const entries = new Float32Array(2 * columns * rows);
  const write = (offset, { floor, white }) => {
    const gain = 1 / (points * cell * cell * floor), range = 1 / Math.log(1 + white / floor);
    // Rounding may leave a blurred count just below 0.
    for (let at = 0; at < counts.length; at++) entries[2 * at + offset] = Math.log(1 + Math.max(0, counts[at]) * gain) * range;
  };
  write(0, strands);
  for (let pass = 0; pass < 3; pass++) boxBlur(counts, columns, rows, haze.radius);
  write(1, haze);
  return { ...frame, entries };
}

// The way back from a point: where it has come to and the derivative there; how much the
// neighborhood is stretched, squared; how much points have piled up lately compared with an
// average place; and the sums of what was seen on the way.
class Way {
  constructor() {
    this.start(0, 0);
  }

  start(x, y) {
    this.x = x;
    this.y = y;
    this.a = this.d = this.stretch = this.weight = 1;
    this.b = this.c = this.stretchLog = this.pile = this.strands = this.haze = this.origin = this.steps = 0;
    this.ended = false;
  }

  // Becomes the way of a point beside the one of `other`, while both still go alike.
  branch(other, right, up) {
    this.x = other.x + other.a * right + other.b * up;
    this.y = other.y + other.c * right + other.d * up;
    this.a = other.a;
    this.b = other.b;
    this.c = other.c;
    this.d = other.d;
    this.stretch = other.stretch;
    this.stretchLog = other.stretchLog;
    this.weight = other.weight;
    this.pile = other.pile;
    this.strands = other.strands;
    this.haze = other.haze;
    this.origin = other.origin;
    this.steps = other.steps;
    this.ended = other.ended;
  }
}

// The distance, in units of the maps, at which the bend of a map between two points counts.
const partingSize = 1e-3;

// Renders the rows of a picture of an attractor.
//   inverse(x, y, to)  writes the point that the map moves to (x, y) into `to`, followed by
//                      its derivatives d(x)/dx, d(x)/dy, d(y)/dx and d(y)/dy and the logarithm
//                      of the change of area of the step back
//   atlas              from createAtlas()
//   detail             how much finer strands outweigh the wide ones around them. At 0 all
//                      sizes count the same, from the cells of the atlas to one pixel
//   growth             the power of the resolution by which strands get denser: 2 minus the
//                      dimension of the attractor
//   folds              how much brighter the strands are where they turn back and points
//                      pile up
//   shade(seen, to)    turns what a point shows, {strands, haze, origin}, into tone and hue:
//                      the two tones, and the x that its strands came from. x and y of
//                      `seen` are the point itself, and step the size of a usual pixel
export function renderPullBack(job, { left, top, step }, isCurrent, { inverse, atlas, detail, growth, folds, shade }) {
  const { left: atlasLeft, bottom, cell, columns: atlasColumns, rows: atlasRows, entries } = atlas;
  const colors = linearToneTable(job.palette);
  const weigh = fastPower(detail / 2);
  // How much the neighborhood of a point has to be stretched, squared: until a pixel of a view
  // of the usual height spans a few cells of the atlas. The table then no longer blurs what is
  // seen, and pictures of all sizes agree about the light of a point.
  const usualStep = step * (job.viewHeight ?? job.height) / 900;
  const goal = Math.max(1.01, (4 * cell / usualStep) ** 2);
  const goalWeight = goal ** (detail / 2), share = 1 / (goalWeight - 1);
  // Some places are hardly stretched. They are given up after twice the usual number of steps.
  // A lower limit while the view moves would let them jump in brightness when it stops.
  const mostSteps = Math.ceil(8 + 3 * Math.log2(goal));
  const to = new Float64Array(7), color = new Float64Array(2), seen = { x: 0, y: 0, step: usualStep, strands: 0, haze: 0, origin: 0 };
  const alone = new Way(), together = new Way();
  let groupColumn = -Infinity, groupRow = 0;

  // The samples of a finished picture lie less than a pixel apart. They go back together until
  // the bend of the map between them could show, which in deep views is most of the way.
  function beginWay(column, row) {
    if (job.pass !== 2 || step > partingSize / 4) return alone.start(left + column * step, top - row * step);
    if (Math.abs(column - groupColumn) + Math.abs(row - groupRow) > 1) {
      groupColumn = column;
      groupRow = row;
      together.start(left + column * step, top - row * step);
      follow(together, (partingSize / step) ** 2);
    }
    alone.branch(together, (column - groupColumn) * step, (groupRow - row) * step);
  }

  // Goes on along a way back. It ends where the neighborhood is stretched enough. That of a
  // group stops at the stretch, squared, at which its points part.
  function follow(way, parting) {
    let { x, y, a, b, c, d, stretch, stretchLog, weight, pile, strands, haze, origin, steps } = way;
    way.ended = true;
    for (; steps < mostSteps; steps++) {
      const column = (x - atlasLeft) / cell - 0.5, row = (y - bottom) / cell - 0.5;
      // Points that have left the surroundings of the attractor do not come back.
      if (!(column >= 0 && column < atlasColumns - 1 && row >= 0 && row < atlasRows - 1)) break;
      const across = column - (column | 0), up = row - (row | 0);
      const lowRight = across * (1 - up), lowLeft = 1 - up - lowRight, highRight = across * up, highLeft = up - highRight;
      const at = 2 * ((row | 0) * atlasColumns + (column | 0)), above = at + 2 * atlasColumns;
      const tone = (lowLeft * entries[at] + lowRight * entries[at + 2] + highLeft * entries[above] + highRight * entries[above + 2])
        * Math.max(0, Math.min(1.6, 1 + folds * pile));
      const mist = lowLeft * entries[at + 1] + lowRight * entries[at + 3] + highLeft * entries[above + 1] + highRight * entries[above + 3];

      inverse(x, y, to);
      x = to[0];
      y = to[1];
      const nextA = to[2] * a + to[3] * c, nextB = to[2] * b + to[3] * d;
      c = to[4] * a + to[5] * c;
      d = to[4] * b + to[5] * d;
      a = nextA;
      b = nextB;
      const square = (a * a + b * b + c * c + d * d) / 2, squareLog = fastLog(square);
      pile = 0.7 * pile + to[6] - growth / 2 * (squareLog - stretchLog);
      stretchLog = squareLog;
      // What this step shows counts for all sizes up to that of the next one.
      stretch = Math.max(stretch, square);
      const nextWeight = stretch < goal ? weigh(stretch) : goalWeight, part = (nextWeight - weight) * tone;
      strands += part;
      origin += part * x;
      haze += (nextWeight - weight) * mist;
      weight = nextWeight;
      if (stretch >= goal) break;
      if (steps === mostSteps - 1) {
        // The average of what was seen stands for the sizes that were not reached. The last view
        // alone would change with every step.
        const rest = (goalWeight - weight) / (weight - 0.9);
        strands += rest * (strands + 0.1 * tone);
        origin += rest * (origin + 0.1 * tone * x);
        haze += rest * (haze + 0.1 * mist);
      } else if (stretch >= parting) {
        way.ended = false;
        steps++;
        break;
      }
    }
    way.x = x;
    way.y = y;
    way.a = a;
    way.b = b;
    way.c = c;
    way.d = d;
    way.stretch = stretch;
    way.stretchLog = stretchLog;
    way.weight = weight;
    way.pile = pile;
    way.strands = strands;
    way.haze = haze;
    way.origin = origin;
    way.steps = steps;
  }

  return renderPixels(job, (columns, rows, start, end, light) => {
    for (let index = start; index < end; index++) {
      beginWay(columns[index], rows[index]);
      if (!alone.ended) follow(alone, Infinity);
      seen.x = left + columns[index] * step;
      seen.y = top - rows[index] * step;
      seen.strands = alone.strands * share;
      seen.haze = alone.haze * share;
      seen.origin = alone.strands > 0 ? alone.origin / alone.strands : 0;
      shade(seen, color);
      // The brightest tones come close to the lightest color without reaching it.
      const bright = color[0] > 0.75 ? 1 - 0.25 * Math.exp((0.75 - color[0]) / 0.25) : Math.max(0, color[0]);
      const tone = bright * (toneCount - 1) | 0;
      const hue = Math.max(0, Math.min(0.9999, color[1])) * (hueCount - 1), hueShare = hue - (hue | 0);
      const from = 3 * ((hue | 0) * toneCount + tone), next = from + 3 * toneCount;
      for (let channel = 0; channel < 3; channel++) {
        light[3 * index + channel] = colors[from + channel] + hueShare * (colors[next + channel] - colors[from + channel]);
      }
    }
  }, isCurrent);
}
