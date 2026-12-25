import { logisticColumn, logisticShare } from './logistic-density.js';

// The density of the orbits grows without limit where the images of the turning point gather,
// so close views need a shorter exposure. It must not depend on what else is in sight: the
// parts of a picture are drawn apart, and a move brings new ones beside the old. So the
// typical density is taken at the nodes of nets that lie still in the plane, with meshes of
// 2^level, and the exposure at a place comes from the nodes around it. Between two levels it
// changes smoothly with the zoom.
const across = 6, down = 8; // samples per mesh
const kept = new Map();

// The sums of log2(density) and of its weights around the column of samples at r.
function sampleColumn(level, index) {
  const key = `${level} ${index}`;
  let samples = kept.get(key);
  if (samples) return samples;
  if (kept.size > 4000) kept.clear();
  const mesh = 2 ** level, pixel = mesh / 900, r = index * mesh / across;
  samples = { rows: new Map(), column: undefined };
  if (r > 0 && r <= 4) samples.column = logisticColumn(r, pixel / 2, 8000);
  if (samples.column?.cycle) samples.column = undefined;
  kept.set(key, samples);
  samples.at = (row) => {
    let density = samples.rows.get(row);
    if (density === undefined) {
      density = samples.column ? logisticShare(samples.column, r, pixel / 2, (row + 0.5) * mesh / down - pixel / 2, pixel, 5) / pixel : 0;
      samples.rows.set(row, density);
    }
    return density;
  };
  return samples;
}

// The typical density on the square of two meshes around a node.
function nodeAt(level, column, row) {
  const key = `${level} ${column} ${row} node`;
  let node = kept.get(key);
  if (node) return node;
  let sum = 0, weight = 0;
  for (let i = 1 - across; i < across; i++) {
    const samples = sampleColumn(level, column * across + i);
    for (let j = -down; j < down && samples.column; j++) {
      const density = samples.at(row * down + j);
      if (density <= 0) continue;
      const share = Math.min(1, density);
      sum += share * Math.log2(density);
      weight += share;
    }
  }
  const count = (2 * across - 1) * 2 * down;
  kept.set(key, node = [sum / count, weight / count]);
  return node;
}

// The exposure (as its logarithm) at one level, interpolated between four nodes.
function logarithmAt(level, r, x) {
  const at = r / 2 ** level, to = x / 2 ** level, column = Math.floor(at), row = Math.floor(to);
  let sum = 0, weight = 0;
  for (let corner = 0; corner < 4; corner++) {
    const right = corner & 1, above = corner >> 1;
    const share = Math.abs(1 - right - (at - column)) * Math.abs(1 - above - (to - row));
    if (!share) continue;
    const node = nodeAt(level, column + right, row + above);
    sum += share * node[0];
    weight += share * node[1];
  }
  // Never much longer than for a density of 1, or stray light beside the figure would show.
  return Math.min(0.5, -sum / (weight + 0.05));
}

// Returns the exposure at a place of a view with this height.
export function logisticExposure(viewHeight) {
  const zoom = Math.log2(viewHeight), level = Math.floor(zoom), part = zoom - level;
  return (r, x) => 2 ** ((1 - part) * logarithmAt(level, r, x) + part * logarithmAt(level + 1, r, x));
}
