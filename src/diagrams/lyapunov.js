// One AB period uses the horizontal parameter A, then the vertical parameter B.
export function alternatingLyapunov(a, b, preview) {
  let x = 0.42;
  const warmupPairs = preview ? 8 : 48;
  for (let pair = 0; pair < warmupPairs; pair++) {
    x = a * x * (1 - x);
    x = b * x * (1 - x);
  }

  let sum = 0;
  const batches = preview ? 4 : 24;
  for (let batch = 0; batch < batches; batch++) {
    // Add one logarithm per eight steps. Reset the product to keep it in range.
    let product = 1;
    for (let pair = 0; pair < 4; pair++) {
      product *= a * (1 - 2 * x);
      x = a * x * (1 - x);
      product *= b * (1 - 2 * x);
      x = b * x * (1 - x);
    }
    if (product === 0) return -Infinity;
    sum += Math.log(Math.abs(product));
  }
  return sum / (8 * batches);
}

export async function renderLyapunov({ left, top, step }, width, height, preview, colors, isCurrent) {
  const pixels = new Uint32Array(width * height);
  const bands = colors.length - 1;
  let sliceStart = performance.now();
  for (let row = 0; row < height; row++) {
    const b = top - row * step;
    for (let column = 0; column < width; column++) {
      const a = left + column * step;
      let color = bands;
      if (a >= 0 && a <= 4 && b >= 0 && b <= 4) {
        const exponent = alternatingLyapunov(a, b, preview);
        const tone = exponent < 0
          ? 0.32 + 0.24 * Math.min(1, Math.sqrt(-exponent))
          : 0.04 + 0.14 * (1 - Math.min(1, exponent / Math.LN2));
        color = Math.floor(bands * tone);
      }
      pixels[row * width + column] = colors[color];
    }
    if (performance.now() - sliceStart >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      sliceStart = performance.now();
    }
  }
  return pixels.buffer;
}
