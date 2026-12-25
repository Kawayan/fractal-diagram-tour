// The grid of cells in which the density figures add up their points. Every point adds to
// the four cells around it, so that thin strands do not break into steps. Where few points
// fell the sums are smoothed over more cells.

// Cells around the picture, so that smoothing takes in the points just outside.
export const margin = 16;
// The grid is a multiple of this in both directions, so that it can be halved six times.
const gridUnit = 64;
// Points handed over at a time, a power of two small enough for the fastest cache.
export const batchSize = 512;

// Points on their way to the grid: pixel positions, hues from 0 to 1 and brightnesses.
export const createBatch = () => ({
  count: batchSize,
  columns: new Float64Array(batchSize), rows: new Float64Array(batchSize),
  hues: new Float32Array(batchSize), weights: new Float32Array(batchSize).fill(1),
});

// The stream of points of a picture that no point meets, see renderDensity().
export function emptyStream(batch) {
  batch.count = 0;
  return batchSize;
}

// Points wait in a queue for the tile of the grid they fall in. Adding many points of one
// tile at a time keeps its cells in the cache and takes less than half the time.
const tileShift = 6;
const queueLength = 1024;

export function createCells(width, height) {
  const columns = Math.ceil((width + 2 * margin) / gridUnit) * gridUnit;
  const rows = Math.ceil((height + 2 * margin) / gridUnit) * gridUnit;
  const tiles = (columns >> tileShift) * (rows >> tileShift);
  return {
    columns, rows,
    // For each cell the sum of the weights and the sum of the hues times the weights.
    data: new Float32Array(2 * columns * rows),
    // The sums of the weights and of their squares over all points of the grid.
    weights: 0, squares: 0,
    // Position, hue and weight of the waiting points of each tile.
    queues: new Float32Array(4 * queueLength * tiles),
    waiting: new Int32Array(tiles),
  };
}

function addQueue({ columns, data, queues }, start, end) {
  for (let i = start; i < end; i += 4) {
    const column = queues[i], row = queues[i + 1], hue = queues[i + 2], weight = queues[i + 3];
    const left = column | 0, top = row | 0;
    const right = column - left, lower = weight * (row - top), upper = weight - lower;
    let share = upper * right, rest = upper - share, at = 2 * (top * columns + left);
    data[at] += rest;
    data[at + 1] += rest * hue;
    data[at + 2] += share;
    data[at + 3] += share * hue;
    share = lower * right;
    rest = lower - share;
    at += 2 * columns;
    data[at] += rest;
    data[at + 1] += rest * hue;
    data[at + 2] += share;
    data[at + 3] += share * hue;
  }
}

// Adds points at fractional pixel positions, each shared among the four nearest cells.
export function addBatch(cells, batch) {
  const { columns, rows, queues, waiting } = cells;
  const { count, columns: x, rows: y, hues, weights } = batch;
  const lastColumn = columns - 1, lastRow = rows - 1, tilesAcross = columns >> tileShift;
  let sum = 0, squares = 0;
  for (let i = 0; i < count; i++) {
    const column = x[i] + margin, row = y[i] + margin;
    if (!(column >= 0 && column < lastColumn && row >= 0 && row < lastRow)) continue;
    const tile = ((row | 0) >> tileShift) * tilesAcross + ((column | 0) >> tileShift);
    const start = 4 * queueLength * tile, at = start + 4 * waiting[tile], weight = weights[i];
    queues[at] = column;
    queues[at + 1] = row;
    queues[at + 2] = hues[i];
    queues[at + 3] = weight;
    sum += weight;
    squares += weight * weight;
    if (++waiting[tile] === queueLength) {
      addQueue(cells, start, start + 4 * queueLength);
      waiting[tile] = 0;
    }
  }
  cells.weights += sum;
  cells.squares += squares;
}

// Adds the points that still wait.
export function settleCells(cells) {
  cells.waiting.forEach((count, tile) => {
    if (count) addQueue(cells, 4 * queueLength * tile, 4 * (queueLength * tile + count));
  });
  cells.waiting.fill(0);
}

// The same sums at half the resolution, as means per cell of the finest grid. Each cell
// takes in 4 by 4 cells with the weights 1 3 3 1 of a quadratic B-spline.
async function halve({ columns, rows, data }, pause) {
  const halfColumns = columns >> 1, halfRows = rows >> 1;
  const result = new Float32Array(2 * halfColumns * halfRows);
  const line = new Float32Array(2 * halfColumns);
  for (let row = 0; row < rows; row++) {
    if (!(await pause())) return;
    const start = 2 * row * columns;
    for (let column = 0; column < halfColumns; column++) {
      const inner = start + 4 * column;
      const before = column ? inner - 2 : inner, after = column < halfColumns - 1 ? inner + 4 : inner + 2;
      line[2 * column] = (data[before] + data[after] + 3 * (data[inner] + data[inner + 2])) / 64;
      line[2 * column + 1] = (data[before + 1] + data[after + 1] + 3 * (data[inner + 1] + data[inner + 3])) / 64;
    }
    const near = row >> 1;
    const far = Math.max(0, Math.min(halfRows - 1, near + (row & 1 ? 1 : -1)));
    for (let index = 0, a = 2 * near * halfColumns, b = 2 * far * halfColumns; index < line.length; index++, a++, b++) {
      result[a] += 3 * line[index];
      result[b] += line[index];
    }
  }
  return { columns: halfColumns, rows: halfRows, data: result };
}

// Points that one cell takes in for each point per cell of the finest grid, from the squared
// kernels of the smoothing levels (2.25, 12.2, 51.9, 210.6, ...).
const pointsPerLevel = (level) => 3.3 * 4 ** level - 1;

// Improves an estimate at half the resolution with the sums at this level. Differences
// between the two that the random scatter of the points explains are left out; those that
// are larger, at strands and edges, are kept.
async function refine(coarse, { columns, rows, data }, level, noise, pause) {
  const result = new Float32Array(data.length);
  const scatter = noise / pointsPerLevel(level);
  // A few points that happen to fall next to each other do not make a strand.
  const lone = 2 * scatter / 4 ** level;
  const halfColumns = columns >> 1, halfRows = rows >> 1;
  const wide = [0, 1, 2].map(() => new Float32Array(2 * columns));
  const wideRow = [-1, -1, -1];
  function widen(half) {
    const slot = half % 3, target = wide[slot];
    if (wideRow[slot] === half) return target;
    wideRow[slot] = half;
    const start = 2 * half * halfColumns;
    for (let column = 0; column < halfColumns; column++) {
      const at = start + 2 * column, to = 4 * column;
      const before = column ? at - 2 : at, after = column < halfColumns - 1 ? at + 2 : at;
      target[to] = (3 * coarse[at] + coarse[before]) / 4;
      target[to + 1] = (3 * coarse[at + 1] + coarse[before + 1]) / 4;
      target[to + 2] = (3 * coarse[at] + coarse[after]) / 4;
      target[to + 3] = (3 * coarse[at + 1] + coarse[after + 1]) / 4;
    }
    return target;
  }
  const expected = [0, 1, 2].map(() => new Float32Array(2 * columns));
  const changes = [0, 1, 2].map(() => new Float32Array(columns));
  function prepare(row) {
    const half = row >> 1;
    const near = widen(half), far = widen(Math.max(0, Math.min(halfRows - 1, half + (row & 1 ? 1 : -1))));
    const target = expected[row % 3], squares = changes[row % 3];
    const start = 2 * row * columns;
    for (let column = 0, at = 0; column < columns; column++, at += 2) {
      const mean = (3 * near[at] + far[at]) / 4;
      target[at] = mean;
      target[at + 1] = (3 * near[at + 1] + far[at + 1]) / 4;
      squares[column] = (data[start + at] - mean) ** 2;
    }
  }
  prepare(0);
  for (let row = 0; row < rows; row++) {
    if (!(await pause())) return;
    if (row + 1 < rows) prepare(row + 1);
    const mean = expected[row % 3];
    const above = changes[(row ? row - 1 : row) % 3], here = changes[row % 3], below = changes[(row + 1 < rows ? row + 1 : row) % 3];
    let at = 2 * row * columns;
    let before = above[0] + here[0] + below[0], middle = before;
    for (let column = 0; column < columns; column++, at += 2) {
      const next = column + 1 < columns ? above[column + 1] + here[column + 1] + below[column + 1] : middle;
      const guess = mean[2 * column];
      if (guess > 0) {
        const variance = guess * scatter;
        const signal = Math.max((before + middle + next) / 9 - 1.5 * variance - lone, 0.003 * guess * guess);
        const share = signal / (signal + variance);
        result[at] = guess + share * (data[at] - guess);
        result[at + 1] = mean[2 * column + 1] + share * (data[at + 1] - mean[2 * column + 1]);
      }
      before = middle;
      middle = next;
    }
  }
  return result;
}

// The sums per cell of the grid, smooth where the points are sparse. `clumping` is the number
// of points that tend to fall together, 1 for independent ones. `finest` is the number of
// times the grid is halved for the result; every step less takes four times as long. Returns
// nothing once pause() tells that the picture is not wanted any more.
export async function smoothCells(cells, clumping, finest, pause) {
  // The random scatter of a sum: its variance for each unit of the sum.
  const noise = cells.weights ? clumping * cells.squares / cells.weights : 0;
  const levels = [cells];
  while (levels.length <= Math.log2(gridUnit)) {
    const half = await halve(levels.at(-1), pause);
    if (!half) return;
    levels.push(half);
  }
  let estimate = levels.at(-1).data;
  for (let level = levels.length - 2; estimate && level >= finest; level--) {
    estimate = await refine(estimate, levels[level], level, noise, pause);
  }
  return estimate;
}
