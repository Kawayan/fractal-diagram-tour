// Sandbox estimate of the mass dimension: around particles near the middle of the
// cluster, count how many particles fall inside squares of growing half-width r.
// The slope of log N(r) against log r approximates the fractal dimension.
export const dlaMeasureMinParticles = 100;
const centerLimit = 240;
const sampleCount = 8;

export function measureDlaDimension(points) {
  const grown = points.filter((point) => point[2] > 0);
  if (grown.length < dlaMeasureMinParticles) return;
  let reach = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    reach = Math.max(reach, Math.hypot(x, y));
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const maxRadius = Math.floor(reach * 0.4);
  if (maxRadius < 4) return;
  // A summed-area table answers each square count in constant time.
  const pad = maxRadius + 1;
  const width = maxX - minX + 2 * pad + 1;
  const height = maxY - minY + 2 * pad + 1;
  const table = new Uint32Array((width + 1) * (height + 1));
  for (const [x, y] of grown) table[(y - minY + pad + 1) * (width + 1) + (x - minX + pad + 1)] = 1;
  for (let row = 1; row <= height; row++) {
    let sum = 0;
    for (let column = 1; column <= width; column++) {
      const index = row * (width + 1) + column;
      sum += table[index];
      table[index] = sum + table[index - width - 1];
    }
  }
  const count = (x, y, r) => {
    const left = x - minX + pad - r, right = x - minX + pad + r + 1;
    const top = y - minY + pad - r, bottom = y - minY + pad + r + 1;
    const stride = width + 1;
    return table[bottom * stride + right] - table[top * stride + right] - table[bottom * stride + left] + table[top * stride + left];
  };
  const inner = grown.filter(([x, y]) => Math.hypot(x, y) <= reach * 0.5);
  const step = Math.max(1, Math.floor(inner.length / centerLimit));
  const centers = inner.filter((_, index) => index % step === 0);
  if (!centers.length) return;
  const samples = [];
  let lastRadius = 0;
  for (let k = 0; k < sampleCount; k++) {
    const radius = Math.round(2 * (maxRadius / 2) ** (k / (sampleCount - 1)));
    if (radius <= lastRadius) continue;
    lastRadius = radius;
    let total = 0;
    for (const [x, y] of centers) total += count(x, y, radius);
    samples.push([Math.log(2 * radius + 1), Math.log(total / centers.length)]);
  }
  if (samples.length < 3) return;
  const meanX = samples.reduce((sum, [x]) => sum + x, 0) / samples.length;
  const meanY = samples.reduce((sum, [, y]) => sum + y, 0) / samples.length;
  let covariance = 0, variance = 0;
  for (const [x, y] of samples) {
    covariance += (x - meanX) * (y - meanY);
    variance += (x - meanX) ** 2;
  }
  const dimension = covariance / variance;
  if (!Number.isFinite(dimension)) return;
  return { dimension, intercept: meanY - dimension * meanX, samples };
}
