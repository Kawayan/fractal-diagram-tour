// Regular tilings {p, q} of the Poincaré disk: p-gons meeting q at each vertex. Each
// p-gon splits into 2p right triangles with angles π/p at its center and π/q at a vertex.
// A point is folded into the triangle at the disk center by rotating it into one wedge,
// reflecting it across the real axis, and inverting it in the circle that carries the
// polygon edge. The number of inversions tells how many edges lie between the point and
// the central polygon, and the parity of all reflections tells which half of a pair of
// mirrored triangles it lies in.

export const hyperbolicTilings = [
  { label: '七角形 {7,3}', p: 7, q: 3 },
  { label: '五角形 {5,4}', p: 5, q: 4 },
  { label: '四角形 {4,6}', p: 4, q: 6 },
];

// The edge circle is orthogonal to the unit circle (d² = 1 + r²) and meets the line at
// angle π/p from the center at angle π/q: d sin(π/p) = r cos(π/q).
export function edgeCircle(p, q) {
  const sinP = Math.sin(Math.PI / p);
  const cosQ = Math.cos(Math.PI / q);
  const center = cosQ / Math.sqrt(cosQ * cosQ - sinP * sinP);
  return { center, radius: center * sinP / cosQ };
}

// Returns the number of inversions, the reflection parity, the folded point and how much
// the folding magnified lengths near the point, or null outside the disk.
export function foldHyperbolic(x, y, p, { center, radius }, limit = 400) {
  if (x * x + y * y >= 1) return null;
  const wedge = 2 * Math.PI / p;
  const radius2 = radius * radius;
  let inversions = 0;
  let parity = 0;
  let stretch = 1;
  for (let step = 0; step < limit; step++) {
    // Rotations by whole wedges preserve orientation, so they do not change the parity.
    const turns = Math.round(Math.atan2(y, x) / wedge);
    if (turns !== 0) {
      const cos = Math.cos(turns * wedge), sin = Math.sin(turns * wedge);
      [x, y] = [x * cos + y * sin, y * cos - x * sin];
    }
    if (y < 0) {
      y = -y;
      parity ^= 1;
    }
    const dx = x - center;
    const distance2 = dx * dx + y * y;
    if (distance2 >= radius2) break;
    const factor = radius2 / distance2;
    x = center + dx * factor;
    y *= factor;
    stretch *= factor;
    inversions++;
    parity ^= 1;
  }
  return { inversions, parity, x, y, stretch };
}

export async function renderHyperbolic({ left, top, step }, width, height, preview, tiling, colors, isCurrent) {
  const { p, q } = hyperbolicTilings[tiling] ?? hyperbolicTilings[0];
  const circle = edgeCircle(p, q);
  const bands = colors.length - 1;
  const ramp = new Uint8Array(colors.buffer);
  const half = Math.PI / p;
  const spokeSin = Math.sin(half), spokeCos = Math.cos(half);
  const pixels = new Uint32Array(width * height);
  const output = new Uint8Array(pixels.buffer);
  // Two by two samples per pixel after the view settles smooth the arcs.
  const grid = preview ? 1 : 2;
  const shade = [0, 0, 0];
  const background = 4 * bands;

  function sample(x, y) {
    const folded = foldHyperbolic(x, y, p, circle);
    if (!folded) return background;
    const { inversions, parity, x: fx, y: fy, stretch } = folded;
    // Distances in the folded triangle shrink back by the accumulated stretch.
    const edge = (Math.hypot(fx - circle.center, fy) - circle.radius) / stretch;
    if (edge < 0.9 * step) return 4 * Math.floor(bands * 0.97);
    const spoke = Math.min(fy, Math.abs(fx * spokeSin - fy * spokeCos)) / stretch;
    const position = (0.18 + 0.137 * inversions) % 1;
    let index = Math.floor(bands * (0.12 + 0.7 * position));
    if (parity) index = Math.floor(index * 0.72);
    if (spoke < 0.45 * step) index = Math.floor(index * 0.55);
    return 4 * index;
  }

  let sliceStart = performance.now();
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      shade[0] = shade[1] = shade[2] = 0;
      for (let sy = 0; sy < grid; sy++) {
        for (let sx = 0; sx < grid; sx++) {
          const x = left + (column + (sx + 0.5) / grid - 0.5) * step;
          const y = top - (row + (sy + 0.5) / grid - 0.5) * step;
          const address = sample(x, y);
          for (let channel = 0; channel < 3; channel++) shade[channel] += ramp[address + channel];
        }
      }
      const index = 4 * (row * width + column);
      for (let channel = 0; channel < 3; channel++) output[index + channel] = Math.round(shade[channel] / (grid * grid));
      output[index + 3] = 255;
    }
    if (performance.now() - sliceStart >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      sliceStart = performance.now();
    }
  }
  return pixels.buffer;
}
