const tribonacci = 1.839286755214161;
const real = (1 - tribonacci) / 2;
const imaginary = Math.sqrt(1 / tribonacci - real ** 2);
// These letter vectors form a left eigenvector of the substitution matrix
// for the contracting root α: (1, α − 1, 1/α).
const steps = [[1, 0], [real - 1, imaginary], [tribonacci * real, -tribonacci * imaginary]];

export function tribonacciPrefix(length) {
  let word = new Uint8Array(length);
  let next = new Uint8Array(length);
  for (let size = 1; size < length;) {
    let written = 0;
    for (let i = 0; i < size && written < length; i++) {
      const letter = word[i];
      next[written++] = 0;
      if (letter < 2 && written < length) next[written++] = letter + 1;
    }
    [word, next] = [next, word];
    size = written;
  }
  return word;
}

export function projectTribonacci(length) {
  const word = tribonacciPrefix(length);
  const coordinates = new Float32Array(2 * word.length);
  let x = 0, y = 0;
  for (const [index, letter] of word.entries()) {
    coordinates[2 * index] = x;
    coordinates[2 * index + 1] = y;
    const [dx, dy] = steps[letter];
    x += dx;
    y += dy;
  }
  return { word, coordinates };
}

const previewPoints = 32000;
const detailPoints = 480000;
let coarseCloud;
let detailCloud;

function regionColors(palette) {
  const colors = new Uint32Array(8);
  const bytes = new Uint8Array(colors.buffer);
  const rgb = palette.map((hex) => [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)));
  bytes.set([...rgb[0], 255]);
  for (let mask = 1; mask < colors.length; mask++) {
    const regions = rgb.slice(1, 4).filter((_, index) => mask & (1 << index));
    for (let channel = 0; channel < 3; channel++) {
      bytes[4 * mask + channel] = Math.round(regions.reduce((sum, color) => sum + color[channel], 0) / regions.length);
    }
    bytes[4 * mask + 3] = 255;
  }
  return colors;
}

export async function renderRauzy({ left, top, step }, width, height, preview, palette, isCurrent) {
  if (preview && !detailCloud) coarseCloud ??= projectTribonacci(previewPoints);
  if (!preview) detailCloud ??= projectTribonacci(detailPoints);
  const { word, coordinates } = detailCloud ?? coarseCloud;
  const coverage = new Uint8Array(width * height);
  const count = preview ? previewPoints : detailPoints;
  // Widen the detailed footprint as the projected spacing between points grows.
  const padding = preview ? 0 : Math.min(3, Math.ceil(0.0015 / step));
  const reach = Math.max(1, padding);
  const centering = preview ? 0 : 0.5;
  let sliceStart = performance.now();
  for (let index = 0; index < count; index++) {
    const column = Math.floor((coordinates[2 * index] - left) / step + centering);
    const row = Math.floor((top - coordinates[2 * index + 1]) / step + centering);
    if (column >= -reach && column < width + padding && row >= -reach && row < height + padding) {
      const region = 1 << word[index];
      const firstX = Math.max(0, column - padding), lastX = Math.min(width - 1, column + reach);
      const firstY = Math.max(0, row - padding), lastY = Math.min(height - 1, row + reach);
      for (let y = firstY; y <= lastY; y++) {
        const offset = y * width;
        for (let x = firstX; x <= lastX; x++) coverage[offset + x] |= region;
      }
    }
    if ((index & 8191) === 0 && performance.now() - sliceStart >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      sliceStart = performance.now();
    }
  }
  const colors = regionColors(palette);
  const pixels = new Uint32Array(coverage.length);
  for (let i = 0; i < coverage.length; i++) pixels[i] = colors[coverage[i]];
  return pixels.buffer;
}
