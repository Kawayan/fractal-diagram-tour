export function harperBands(p, q) {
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

const butterflyCache = new Map();

export async function renderButterfly(viewport, width, height, preview, colors, isCurrent) {
  const { left, top, step } = viewport;
  const denominatorLimit = preview ? 27 : 64;
  const pixels = new Uint32Array(width * height).fill(colors.at(-1));
  const right = left + (width - 1) * step;
  const toRow = (energy) => Math.round((top - energy) / step);
  const toColumn = (flux) => Math.round((7 * (flux - 0.5) - left) / step);
  const grid = colors[Math.floor(colors.length * 0.08)];
  for (const energy of [-4, -2, 0, 2, 4]) {
    const row = toRow(energy);
    if (row >= 0 && row < height) {
      const from = Math.min(width, Math.max(0, toColumn(0)));
      const to = Math.min(width, Math.max(0, toColumn(1) + 1));
      pixels.fill(grid, row * width + from, row * width + to);
    }
  }
  const coprime = (a, b) => {
    while (b) [a, b] = [b, a % b];
    return a === 1;
  };
  let slice = performance.now();
  // Plot large denominators first so the wider coarse bands stay visible.
  for (let q = denominatorLimit; q >= 1; q--) {
    const first = Math.max(0, Math.ceil(q * (0.5 + (left - step) / 7)));
    const last = Math.min(q, Math.floor(q * (0.5 + (right + step) / 7)));
    for (let p = first; p <= last; p++) {
      if (!coprime(p, q)) continue;
      const col = toColumn(p / q);
      if (col < 0 || col >= width) continue;
      const key = `${Math.min(p, q - p)}/${q}`;
      if (!butterflyCache.has(key)) butterflyCache.set(key, harperBands(Math.min(p, q - p), q));
      for (const [low, high] of butterflyCache.get(key)) {
        const color = colors[Math.min(colors.length - 2, Math.floor(colors.length * (0.21 + 0.24 * (low + high + 8) / 16)))];
        for (let row = Math.max(0, toRow(high)); row <= Math.min(height - 1, toRow(low)); row++) pixels[row * width + col] = color;
      }
      if (performance.now() - slice > 8) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!isCurrent()) return;
        slice = performance.now();
      }
    }
  }
  return pixels.buffer;
}
