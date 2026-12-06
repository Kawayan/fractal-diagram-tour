import { viewUnit } from '../../view/classic-view.js';
import { timeSlicer } from '../../diagrams/yield-task.js';

export const deepMandelbrotLevel = 36n;
const perturbationLimit = 900n;

export function mandelbrotPixelBudget(level, preview, dragging = false) {
  // Shorter drag jobs let the worker finish a newer view before the next move.
  if (preview && dragging) {
    if (level < deepMandelbrotLevel) return 60000;
    if (level < perturbationLimit) return 16000;
  }
  if (level < deepMandelbrotLevel) return preview ? 95000 : 1400000;
  if (level < perturbationLimit) return preview ? 26000 : 360000;
  return Math.max(preview ? 96 : 256, Math.floor((preview ? 450000 : 2400000) / Number(level)));
}

function smoothEscape(iteration, magnitude) {
  return iteration + 1 - Math.log2(Math.log2(magnitude) / 2);
}

function fixedParameter({ x, y, level }, precision) {
  const shift = precision - level;
  return [(x << shift) / viewUnit, (y << shift) / viewUnit];
}

function createDeepSampler(view, scale, width, height, iterations, julia) {
  const guardBits = 64n;
  const precision = view.level + guardBits;
  const one = 1n << precision;
  const bulbRadius = 1n << (2n * precision - 4n);
  const [parameterX, parameterY] = julia ? fixedParameter(julia, precision) : [0n, 0n];
  const absolute = (value) => value < 0n ? -value : value;
  const parameterBound = absolute(parameterX) + absolute(parameterY);
  const radius = julia && parameterBound > 3n * one ? parameterBound + one : 4n * one;
  const escapeRadius = radius * radius;
  const centerX = (view.x << guardBits) / viewUnit;
  const centerY = (view.y << guardBits) / viewUnit;
  const step = BigInt(Math.round(scale * 2 ** Number(guardBits) / height));
  const quarterStep = step >> 2n;
  const left = centerX - BigInt(width - 1) * step / 2n;
  const top = centerY + BigInt(height - 1) * step / 2n;
  const pixelOffset = (index, quarter) => BigInt(index) * step + (quarter ? BigInt(quarter) * quarterStep : 0n);

  function isKnownInterior(cx, cy) {
    // Test the main cardioid and period-two bulb without rounding to doubles.
    const cy2 = cy * cy;
    const bulbX = cx + one;
    if (bulbX * bulbX + cy2 <= bulbRadius) return true;
    const offset = cx - (one >> 2n);
    const q = offset * offset + cy2;
    return q * (q + offset * one) <= (cy2 << (2n * precision - 2n));
  }

  function exactEscape(px, py) {
    if (!julia && isKnownInterior(px, py)) return null;
    const cx = julia ? parameterX : px;
    const cy = julia ? parameterY : py;
    let x = julia ? px : 0n;
    let y = julia ? py : 0n;
    for (let i = 0; i < iterations; i++) {
      const xx = x * x;
      const yy = y * y;
      const magnitude = xx + yy;
      if (magnitude > escapeRadius) {
        return smoothEscape(i, Number(magnitude >> (2n * precision - 32n)) / 2 ** 32);
      }
      y = (x * y >> (precision - 1n)) + cy;
      x = ((xx - yy) >> precision) + cx;
    }
    return null;
  }

  if (view.level >= perturbationLimit || (!julia && isKnownInterior(centerX, centerY))) {
    return (column, row, dx = 0, dy = 0) => exactEscape(left + pixelOffset(column, dx), top - pixelOffset(row, dy));
  }

  // Nearby pixels follow the high-precision reference orbit in doubles.
  // Around the exact landmark c = i, the reference stays bounded.
  const reach = step * BigInt(Math.max(width, height));
  const nearLandmark = !julia && centerX >= -reach && centerX <= reach && centerY >= one - reach && centerY <= one + reach;
  const refX = nearLandmark ? 0n : centerX;
  const refY = nearLandmark ? one : centerY;
  const floatScale = 2 ** Number(precision);
  const orbitX = new Float64Array(iterations);
  const orbitY = new Float64Array(iterations);
  const orbitMagnitude = new Float64Array(iterations);
  let orbitLength = 0;
  let x = julia ? refX : 0n;
  let y = julia ? refY : 0n;
  const cx = julia ? parameterX : refX;
  const cy = julia ? parameterY : refY;
  const bailout = Number(escapeRadius >> (2n * precision - 32n)) / 2 ** 32;
  for (let i = 0; i < iterations; i++) {
    const rx = Number(x) / floatScale;
    const ry = Number(y) / floatScale;
    orbitX[i] = rx;
    orbitY[i] = ry;
    orbitMagnitude[i] = rx * rx + ry * ry;
    orbitLength++;
    const xx = x * x;
    const yy = y * y;
    if (xx + yy > escapeRadius) break;
    y = (x * y >> (precision - 1n)) + cy;
    x = ((xx - yy) >> precision) + cx;
  }

  // Only problematic pixels need BigInt coordinates. Compute perturbation
  // deltas directly in doubles after subtracting the reference in fixed point.
  const deltaLeft = Number(left - refX) / floatScale;
  const deltaTop = Number(top - refY) / floatScale;
  const deltaStep = Number(step) / floatScale;
  const deltaQuarter = Number(quarterStep) / floatScale;
  return (column, row, sampleX = 0, sampleY = 0) => {
    const offsetX = deltaLeft + column * deltaStep + sampleX * deltaQuarter;
    const offsetY = deltaTop - row * deltaStep - sampleY * deltaQuarter;
    const dcX = julia ? 0 : offsetX;
    const dcY = julia ? 0 : offsetY;
    let dx = julia ? offsetX : 0;
    let dy = julia ? offsetY : 0;
    for (let i = 0; i < orbitLength; i++) {
      const rx = orbitX[i];
      const ry = orbitY[i];
      const px = rx + dx;
      const py = ry + dy;
      const magnitude = px * px + py * py;
      if (magnitude > bailout) return smoothEscape(i, magnitude);
      // Cancellation near a critical point can invalidate a perturbation.
      if (magnitude < 1e-8 * orbitMagnitude[i]) {
        return exactEscape(left + pixelOffset(column, sampleX), top - pixelOffset(row, sampleY));
      }
      const nextX = (2 * rx + dx) * dx - (2 * ry + dy) * dy + dcX;
      dy = 2 * (rx * dy + ry * dx + dx * dy) + dcY;
      dx = nextX;
    }
    return orbitLength < iterations
      ? exactEscape(left + pixelOffset(column, sampleX), top - pixelOffset(row, sampleY))
      : null;
  };
}

// Builds the color ramp of a palette as RGBA words. The last entry is the interior color.
export function makeColorRamp(palette) {
  const bands = 4096;
  const colors = new Uint32Array(bands + 1);
  // ImageData expects RGBA bytes, irrespective of the platform's byte order.
  const bytes = new Uint8Array(colors.buffer);
  if (Array.isArray(palette)) {
    const [hue, hueRange, saturation = 0.72] = palette;
    for (let index = 0; index < bands; index++) {
      const wave = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / bands);
      const angle = hue + hueRange * wave;
      const light = 0.19 + 0.68 * wave;
      const amplitude = saturation * Math.min(light, 1 - light);
      for (let channel = 0; channel < 3; channel++) {
        bytes[4 * index + channel] = Math.round(255 * (light + amplitude * Math.cos((angle + 120 * channel) * Math.PI / 180)));
      }
      bytes[4 * index + 3] = 255;
    }
    bytes.set(saturation === 0 ? [10, 10, 10, 255] : [8, 10, 23, 255], bands * 4);
  } else {
    const stops = palette.stops;
    let upper = 1;
    for (let index = 0; index < bands; index++) {
      const position = index / bands;
      while (position > stops[upper][0]) upper++;
      const [left, from] = stops[upper - 1];
      const [right, to] = stops[upper];
      const span = (position - left) / (right - left);
      const mix = span * span * (3 - 2 * span);
      for (let channel = 0; channel < 3; channel++) {
        const shift = 16 - 8 * channel;
        const start = (from >> shift) & 255;
        const end = (to >> shift) & 255;
        bytes[4 * index + channel] = Math.round(start + (end - start) * mix);
      }
      bytes[4 * index + 3] = 255;
    }
    bytes.set([2, 3, 10, 255], bands * 4);
  }
  return colors;
}

export function shallowViewport(view, scale, width, height) {
  const level = Number(view.level);
  const zoomScale = 2 ** -level;
  const step = scale * zoomScale / height;
  const left = Number(view.x) / Number(viewUnit) * zoomScale - (width - 1) * step / 2;
  const top = Number(view.y) / Number(viewUnit) * zoomScale + (height - 1) * step / 2;
  return { left, top, step };
}

function createShallowSampler(view, scale, width, height, iterations) {
  const { left, top, step } = shallowViewport(view, scale, width, height);

  return (column, row, dx = 0, dy = 0) => {
    const cx = left + (column + dx / 4) * step;
    const cy = top - (row + dy / 4) * step;
    const cy2 = cy * cy;
    const offset = cx - 0.25;
    const q = offset * offset + cy2;
    if (q * (q + offset) <= cy2 * 0.25 || (cx + 1) ** 2 + cy2 <= 0.0625) return null;
    let x = 0;
    let y = 0;
    for (let i = 0; i < iterations; i++) {
      const xx = x * x;
      const yy = y * y;
      if (xx + yy > 16) return smoothEscape(i, xx + yy);
      y = 2 * x * y + cy;
      x = xx - yy + cx;
    }
    return null;
  };
}

function createJuliaSampler(view, scale, width, height, iterations, parameter) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  const [cx, cy] = fixedParameter(parameter, 64n).map((value) => Number(value) / 2 ** 64);
  const bailout = Math.max(4, Math.hypot(cx, cy) + 1) ** 2;
  return (column, row, dx = 0, dy = 0) => {
    let x = left + (column + dx / 4) * step;
    let y = top - (row + dy / 4) * step;
    for (let i = 0; i < iterations; i++) {
      const xx = x * x;
      const yy = y * y;
      const magnitude = xx + yy;
      if (magnitude > bailout) return smoothEscape(i, magnitude);
      y = 2 * x * y + cy;
      x = xx - yy + cx;
    }
    return null;
  };
}

function createShipSampler(view, scale, width, height, iterations) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  return (column, row, dx = 0, dy = 0) => {
    const cx = left + (column + dx / 4) * step;
    const cy = top - (row + dy / 4) * step;
    let x = 0;
    let y = 0;
    for (let i = 0; i < iterations; i++) {
      const xx = x * x;
      const yy = y * y;
      const magnitude = xx + yy;
      if (magnitude > 16) return smoothEscape(i, magnitude);
      // Reflect the imaginary axis so the usual ship silhouette points upwards.
      y = cy - 2 * Math.abs(x * y);
      x = xx - yy + cx;
    }
    return null;
  };
}

// The quadratic variants that differ from the Mandelbrot set in one step of the loop:
//   multibrot   z ↦ z^power + c
//   tricorn     z ↦ conj(z)² + c
//   phoenix     z ↦ z² + 0.5667 − 0.5 z₋₁, started from the pixel
//   celtic      z ↦ |Re z²| + i Im z² + c
//   buffalo     z ↦ |Re z²| − i |Im z²| + c, reflected like the Burning Ship
//   lambda      z ↦ λ z (1 − z), with λ the pixel and z started at the critical point 1/2
function createComplexVariant(name, view, scale, width, height, iterations, options) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  const power = options?.power ?? 2;
  if (name === 'lambda') return (column, row, dx = 0, dy = 0) => {
    const lx = left + (column + dx / 4) * step;
    const ly = top - (row + dy / 4) * step;
    let x = 0.5, y = 0;
    for (let i = 0; i < iterations; i++) {
      const magnitude = x * x + y * y;
      if (magnitude > 16) return smoothEscape(i, magnitude);
      const re = x - x * x + y * y, im = y - 2 * x * y;
      [x, y] = [lx * re - ly * im, lx * im + ly * re];
    }
    return null;
  };
  return (column, row, dx = 0, dy = 0) => {
    const px = left + (column + dx / 4) * step;
    const py = top - (row + dy / 4) * step;
    let x = name === 'phoenix' ? px : 0;
    let y = name === 'phoenix' ? py : 0;
    let previousX = 0, previousY = 0;
    for (let i = 0; i < iterations; i++) {
      const xx = x * x, yy = y * y;
      const magnitude = xx + yy;
      if (magnitude > 16) return smoothEscape(i, magnitude);
      let re = xx - yy, im = 2 * x * y;
      for (let degree = 2; degree < power; degree++) [re, im] = [re * x - im * y, re * y + im * x];
      if (name === 'phoenix') {
        [x, y, previousX, previousY] = [re + 0.5667 - 0.5 * previousX, im - 0.5 * previousY, x, y];
      } else {
        x = (name === 'celtic' || name === 'buffalo' ? Math.abs(re) : re) + px;
        y = (name === 'tricorn' ? -im : name === 'buffalo' ? -Math.abs(im) : im) + py;
      }
    }
    return null;
  };
}

function createNewtonSampler(view, scale, width, height, iterations, degree) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  const limit = Math.min(iterations, 120);
  const sector = 2 * Math.PI / degree;
  const roots = Array.from({ length: degree }, (_, index) => [Math.cos(index * sector), Math.sin(index * sector)]);
  return (column, row, dx = 0, dy = 0) => {
    let x = left + (column + dx / 4) * step;
    let y = top - (row + dy / 4) * step;
    for (let i = 0; i < limit; i++) {
      const xx = x * x;
      const yy = y * y;
      const magnitude = xx + yy;
      if (magnitude === 0 || !Number.isFinite(magnitude)) return null;
      if (Math.abs(magnitude - 1) < 3e-6) {
        const root = (degree + Math.round(Math.atan2(y, x) / sector)) % degree;
        const [rx, ry] = roots[root];
        if ((x - rx) ** 2 + (y - ry) ** 2 < 1e-12) return root + 0.85 / (1 + i * 0.08);
      }
      let re = xx - yy, im = 2 * x * y;
      for (let exponent = 2; exponent < degree - 1; exponent++) [re, im] = [re * x - im * y, re * y + im * x];
      const denominator = degree * (re * re + im * im);
      y = (degree - 1) * y / degree - im / denominator;
      x = (degree - 1) * x / degree + re / denominator;
    }
    return null;
  };
}

// Nova: Newton's method for z³ = 1 with c added after each step, started at the critical point z = 1.
// Colors count the steps until the orbit settles; orbits that never settle stay dark.
function createNovaSampler(view, scale, width, height, iterations) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  const limit = Math.min(iterations, 400);
  const tolerance = 1e-12;
  return (column, row, dx = 0, dy = 0) => {
    const cx = left + (column + dx / 4) * step;
    const cy = top - (row + dy / 4) * step;
    let x = 1;
    let y = 0;
    for (let i = 0; i < limit; i++) {
      const xx = x * x, yy = y * y;
      const r2 = xx + yy;
      if (r2 === 0 || r2 > 1e12) return null;
      // (z³ − 1) / (3z²) = z / 3 − 1 / (3z²)
      const inverseX = (xx - yy) / (r2 * r2), inverseY = -2 * x * y / (r2 * r2);
      const nextX = x - (x / 3 - inverseX / 3) + cx;
      const nextY = y - (y / 3 - inverseY / 3) + cy;
      const moved = (nextX - x) ** 2 + (nextY - y) ** 2;
      x = nextX;
      y = nextY;
      // Quadratic convergence squares the step, so the fractional part follows log log of the last move.
      if (moved < tolerance) return i + 1 - Math.log2(Math.max(1, Math.log(moved) / Math.log(tolerance)));
    }
    return null;
  };
}

// Magnet I: the renormalization map of the Ising model on a hierarchical lattice. Orbits
// that escape are colored like the Mandelbrot set; those that settle at z = 1 stay dark.
function createMagnetSampler(view, scale, width, height, iterations) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  return (column, row, dx = 0, dy = 0) => {
    const cx = left + (column + dx / 4) * step;
    const cy = top - (row + dy / 4) * step;
    let x = 0;
    let y = 0;
    for (let i = 0; i < iterations; i++) {
      const magnitude = x * x + y * y;
      if (magnitude > 1e4) return smoothEscape(i, magnitude);
      if ((x - 1) ** 2 + y * y < 1e-10) return null;
      const numeratorX = x * x - y * y + cx - 1, numeratorY = 2 * x * y + cy;
      const denominatorX = 2 * x + cx - 2, denominatorY = 2 * y + cy;
      const norm = denominatorX * denominatorX + denominatorY * denominatorY;
      if (norm === 0) return null;
      const qx = (numeratorX * denominatorX + numeratorY * denominatorY) / norm;
      const qy = (numeratorY * denominatorX - numeratorX * denominatorY) / norm;
      x = qx * qx - qy * qy;
      y = 2 * qx * qy;
    }
    return null;
  };
}

async function renderMandelbrotWasm(kernel, { view, scale, palette, width, height, preview }, iterations, colors, isCurrent) {
  const { left, top, step } = shallowViewport(view, scale, width, height);
  const frame = kernel.mandelbrot_frame(
    width, height, iterations, preview ? 0 : 1, left, top, step,
    palette.frequency ?? 0.28, palette.offset ?? 0, colors.length,
  );
  try {
    new Uint32Array(kernel.memory.buffer, kernel.mandelbrot_colors(frame), colors.length).set(colors);
    const rowsPerCall = Math.max(1, Math.min(8, Math.floor(4096 / width)));
    const pause = timeSlicer(isCurrent, 8);
    for (let refine = 0; refine < (preview ? 1 : 2); refine++) {
      for (let row = 0; row < height; row += rowsPerCall) {
        kernel.mandelbrot_rows(frame, row, Math.min(row + rowsPerCall, height), refine);
        if (!(await pause())) return;
      }
    }
    return new Uint8Array(kernel.memory.buffer, kernel.mandelbrot_pixels(frame), width * height * 4).slice().buffer;
  } finally {
    kernel.mandelbrot_free(frame);
  }
}

const variantSampler = (view, scale, width, height, iterations, { name, options }) =>
  createComplexVariant(name, view, scale, width, height, iterations, options);
// The samplers at ordinary zoom levels, by exhibit name.
const samplers = {
  mandelbrot: createShallowSampler,
  julia: (view, scale, width, height, iterations, { options }) => options
    ? createJuliaSampler(view, scale, width, height, iterations, options)
    : createShallowSampler(view, scale, width, height, iterations),
  ship: createShipSampler,
  newton: (view, scale, width, height, iterations, { options }) =>
    createNewtonSampler(view, scale, width, height, iterations, options?.degree ?? 3),
  nova: createNovaSampler,
  magnet: createMagnetSampler,
  multibrot: variantSampler,
  tricorn: variantSampler,
  phoenix: variantSampler,
  celtic: variantSampler,
  buffalo: variantSampler,
  lambda: variantSampler,
};

// Renders an exhibit that colors each point by how fast its orbit escapes or converges.
export async function renderEscapeTime({ name = 'mandelbrot', options, view, scale, palette, width, height, preview }, isCurrent, kernel, onKernelError) {
  const quadratic = name === 'mandelbrot' || name === 'julia';
  const deep = quadratic && view.level >= deepMandelbrotLevel;
  const level = Number(view.level);
  const iterations = deep ? Math.max(640, Math.ceil(135 + 3 * level)) : Math.round(135 + 12 * Math.max(0, level + view.phase));
  const newtonDegree = options?.degree ?? 3;
  const colors = makeColorRamp(palette);
  if (name === 'mandelbrot' && !deep && kernel) {
    try {
      return await renderMandelbrotWasm(kernel, { view, scale, palette, width, height, preview }, iterations, colors, isCurrent);
    } catch {
      onKernelError?.();
      if (!isCurrent()) return;
    }
  }
  const pixels = new Uint32Array(width * height);
  const sample = deep
    ? createDeepSampler(view, scale, width, height, iterations, name === 'julia' ? options : undefined)
    : (samplers[name] ?? createShallowSampler)(view, scale, width, height, iterations, { name, options });
  const bands = colors.length - 1;
  const frequency = palette.frequency ?? 0.28;
  const offset = palette.offset ?? 0;
  const tones = !preview && view.level < perturbationLimit ? new Float32Array(pixels.length) : null;
  // The logarithmic ramp softens broad early bands. Blend in a linear
  // component over several zoom levels so very deep filaments keep contrast.
  const detail = Math.max(0, Math.min(1, (level - Number(deepMandelbrotLevel)) / 24)) * 0.047;
  const tone = (value) => {
    if (value === null) return -1;
    if (name === 'newton') return value;
    const escape = Math.max(0, value);
    return Math.log1p(escape) + detail * escape;
  };
  const colorIndex = (value) => {
    if (value === -1) return bands;
    if (name === 'newton') {
      const root = Math.floor(value);
      return Math.floor(bands * (0.02 + (root + (value - root) * 0.8) * 0.45 / newtonDegree));
    }
    const phase = value * frequency + offset;
    return Math.min(bands - 1, Math.floor((phase - Math.floor(phase)) * bands));
  };
  const pause = timeSlicer(isCurrent, 8);

  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const index = row * width + column;
      const value = tone(sample(column, row));
      pixels[index] = colors[colorIndex(value)];
      if (tones) tones[index] = value;
      if (deep && column % 8 === 0 && !(await pause())) return;
    }
    if (!(await pause())) return;
  }

  if (tones) {
    const output = new Uint8Array(pixels.buffer);
    const ramp = new Uint8Array(colors.buffer);
    // Take extra samples across silhouettes and sharply changing bands.
    const differs = (a, b) => Math.abs(a - b) > 0.14;
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const index = row * width + column;
        const value = tones[index];
        const acrossX = (column > 0 && differs(value, tones[index - 1])) ||
          (column + 1 < width && differs(value, tones[index + 1]));
        const acrossY = (row > 0 && differs(value, tones[index - width])) ||
          (row + 1 < height && differs(value, tones[index + width]));
        if (acrossX || acrossY) {
          const dx = acrossX ? 1 : 0;
          const diagonal = (column + row) % 2 === 0 ? 1 : -1;
          const dy = acrossY ? diagonal : 0;
          const a = 4 * colorIndex(tone(sample(column, row, -dx, -dy)));
          const b = 4 * colorIndex(tone(sample(column, row, dx, dy)));
          for (let channel = 0; channel < 3; channel++) {
            const address = index * 4 + channel;
            output[address] = (2 * output[address] + ramp[a + channel] + ramp[b + channel] + 2) >> 2;
          }
        }
        if (deep && column % 8 === 0 && !(await pause())) return;
      }
      if (!(await pause())) return;
    }
  }
  return pixels.buffer;
}
