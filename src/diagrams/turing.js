// Turing patterns from the Gray–Scott reaction–diffusion model. Two substances spread at
// different rates; one feeds on the other (A + 2B → 3B) while A is refilled and B decays.
// Depending on the feed and kill rates, B settles into spots or into a maze of stripes.
//
// The screen patterns mirror one quarter of a tile into a whole tile. Simulating that
// quarter with no flow across its edges (each edge mirrors its neighbor row) makes the
// mirrored copies meet without seams.

// The screen pattern index of the first kind; the others follow it.
export const turingPattern = 6;

export const turingKinds = [
  { label: '斑点', feed: 0.0367, kill: 0.0649, density: 0.015, gain: 0.86 },
  { label: '迷路', feed: 0.0545, kill: 0.062, density: 0.006, gain: 0.5 },
];

// The pattern features are about eight cells wide, so a 96-cell quarter holds about
// a dozen of them, and 5,000 steps let them fill the tile and settle.
export const turingSize = 96;
const turingSteps = 5000;
const tiles = new Map();

export function simulateTuring({ feed, kill, density }, size = turingSize, steps = turingSteps, seed = 1) {
  const cells = size * size;
  let a = new Float32Array(cells).fill(1);
  let b = new Float32Array(cells);
  let nextA = new Float32Array(cells);
  let nextB = new Float32Array(cells);
  // A fixed seed keeps the pattern the same in every visit and in shared links.
  let state = seed;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const clamp = (value) => Math.min(size - 1, Math.max(0, value));
  for (let index = 0; index < cells; index++) {
    if (random() >= density) continue;
    const x = index % size, y = Math.floor(index / size);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cell = clamp(y + dy) * size + clamp(x + dx);
        a[cell] = 0.5;
        b[cell] = 0.25;
      }
    }
  }
  for (let step = 0; step < steps; step++) {
    for (let y = 0; y < size; y++) {
      const up = (y ? y - 1 : 1) * size, row = y * size, down = (y < size - 1 ? y + 1 : size - 2) * size;
      for (let x = 0; x < size; x++) {
        const left = x ? x - 1 : 1, right = x < size - 1 ? x + 1 : size - 2;
        const index = row + x;
        const laplaceA = 0.2 * (a[row + left] + a[row + right] + a[up + x] + a[down + x])
          + 0.05 * (a[up + left] + a[up + right] + a[down + left] + a[down + right]) - a[index];
        const laplaceB = 0.2 * (b[row + left] + b[row + right] + b[up + x] + b[down + x])
          + 0.05 * (b[up + left] + b[up + right] + b[down + left] + b[down + right]) - b[index];
        const reaction = a[index] * b[index] * b[index];
        nextA[index] = a[index] + laplaceA - reaction + feed * (1 - a[index]);
        nextB[index] = b[index] + 0.5 * laplaceB + reaction - (kill + feed) * b[index];
      }
    }
    [a, nextA] = [nextA, a];
    [b, nextB] = [nextB, b];
  }
  return { a, b };
}

// The light and hue of one kind as a size × size grid over the quarter tile, cached after
// the first request. Light follows B; hue follows A, which dips around each feature. The
// maze covers about half the tile, so it gets less light than the sparse spots.
export function turingTile(kind) {
  let tile = tiles.get(kind);
  if (!tile) {
    const settings = turingKinds[kind] ?? turingKinds[0];
    const { a, b } = simulateTuring(settings);
    let high = 0, low = 1;
    for (const value of b) high = Math.max(high, value);
    for (const value of a) low = Math.min(low, value);
    const light = new Float32Array(b.length);
    const hue = new Float32Array(b.length);
    for (let index = 0; index < b.length; index++) {
      const level = b[index] / high;
      light[index] = 0.08 + settings.gain * level * level * (3 - 2 * level);
      hue[index] = (1 - a[index]) / (1 - low);
    }
    tile = { size: turingSize, light, hue };
    tiles.set(kind, tile);
  }
  return tile;
}

// Bilinear sample of a tile at (u, v) in [0, 0.5]².
export function sampleTuring({ size, light, hue }, u, v) {
  const x = Math.min(size - 1, Math.max(0, u * 2 * size - 0.5));
  const y = Math.min(size - 1, Math.max(0, v * 2 * size - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1);
  const tx = x - x0, ty = y - y0;
  const blend = (values) => {
    const top = values[y0 * size + x0] * (1 - tx) + values[y0 * size + x1] * tx;
    const bottom = values[y1 * size + x0] * (1 - tx) + values[y1 * size + x1] * tx;
    return top * (1 - ty) + bottom * ty;
  };
  return [blend(light), blend(hue)];
}
