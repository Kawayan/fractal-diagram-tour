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

const thumbnailPoints = 32000;
const previewPoints = 128000;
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

export async function renderRauzy({ left, top, step }, width, height, preview, palette, isCurrent, thumbnail = false) {
  const count = thumbnail ? thumbnailPoints : preview ? previewPoints : detailPoints;
  if (preview && !detailCloud && (coarseCloud?.word.length ?? 0) < count) coarseCloud = projectTribonacci(count);
  if (!preview) detailCloud ??= projectTribonacci(detailPoints);
  const { word, coordinates } = detailCloud ?? coarseCloud;
  // Use wider footprints while moving to cover the spacing in the smaller point cloud.
  const padding = thumbnail ? 0 : Math.min(24, Math.ceil((preview ? 0.005 : 0.0027) / step));
  const reach = Math.max(1, padding);
  const centering = thumbnail ? 0 : 0.5;
  const stride = Math.ceil(width / 4) * 4;
  const horizontal = new Uint8Array(stride * (height + reach + padding));
  let sliceStart = performance.now();
  for (let index = 0; index < count; index++) {
    const column = Math.floor((coordinates[2 * index] - left) / step + centering);
    const row = Math.floor((top - coordinates[2 * index + 1]) / step + centering);
    if (column >= -reach && column < width + padding && row >= -reach && row < height + padding) {
      const region = 1 << word[index];
      const offset = (row + reach) * stride;
      const first = offset + Math.max(0, column - padding);
      const last = offset + Math.min(width - 1, column + reach);
      for (let pixel = first; pixel <= last; pixel++) horizontal[pixel] |= region;
    }
    if ((index & 8191) === 0 && performance.now() - sliceStart >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      sliceStart = performance.now();
    }
  }
  const colors = regionColors(palette);
  const pixels = new Uint32Array(width * height);
  // A square footprint is a horizontal span followed by a vertical span.
  // Each word joins four independent region masks at once.
  const words = new Uint32Array(horizontal.buffer);
  const rowMasks = new Uint8Array(stride);
  const rowWords = new Uint32Array(rowMasks.buffer);
  const wordStride = rowWords.length;
  for (let y = 0; y < height; y++) {
    const start = y * wordStride;
    rowWords.set(words.subarray(start, start + wordStride));
    for (let dy = 1; dy <= reach + padding; dy++) {
      const source = start + dy * wordStride;
      for (let x = 0; x < wordStride; x++) rowWords[x] |= words[source + x];
    }
    const offset = y * width;
    for (let x = 0; x < width; x++) pixels[offset + x] = colors[rowMasks[x]];
    if ((y & 31) === 0 && performance.now() - sliceStart >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      sliceStart = performance.now();
    }
  }
  return pixels.buffer;
}
