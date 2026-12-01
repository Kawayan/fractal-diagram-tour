import { viewUnit } from './classic-view.js';

const deepMandelbrotLevel = 36n;
const perturbationLimit = 900n;

export function mandelbrotPixelBudget(level, preview) {
  if (level < deepMandelbrotLevel) return preview ? 60000 : 440000;
  if (level < perturbationLimit) return preview ? 16000 : 100000;
  const budget = Math.max(256, Math.floor(1800000 / Number(level)));
  return preview ? Math.max(96, Math.floor(budget / 4)) : budget;
}

function smoothEscape(iteration, magnitude) {
  return iteration + 1 - Math.log2(Math.log2(magnitude) / 2);
}

function createDeepSampler(view, scale, width, height, iterations) {
  const guardBits = 64n;
  const precision = view.level + guardBits;
  const one = 1n << precision;
  const bulbRadius = 1n << (2n * precision - 4n);
  const escapeRadius = 16n << (2n * precision);
  const centerX = (view.x << guardBits) / viewUnit;
  const centerY = (view.y << guardBits) / viewUnit;
  const step = BigInt(Math.round(scale * 2 ** Number(guardBits) / height));
  const left = centerX - BigInt(width - 1) * step / 2n;
  const top = centerY + BigInt(height - 1) * step / 2n;

  function isKnownInterior(cx, cy) {
    // Test the main cardioid and period-two bulb without rounding to doubles.
    const cy2 = cy * cy;
    const bulbX = cx + one;
    if (bulbX * bulbX + cy2 <= bulbRadius) return true;
    const offset = cx - (one >> 2n);
    const q = offset * offset + cy2;
    return q * (q + offset * one) <= (cy2 << (2n * precision - 2n));
  }

  function exactEscape(cx, cy) {
    if (isKnownInterior(cx, cy)) return null;
    let x = 0n;
    let y = 0n;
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

  if (view.level >= perturbationLimit || isKnownInterior(centerX, centerY)) {
    return (column, row) => exactEscape(left + BigInt(column) * step, top - BigInt(row) * step);
  }

  // Nearby pixels follow the high-precision reference orbit in doubles.
  // Around the exact landmark c = i, the reference stays bounded.
  const reach = step * BigInt(Math.max(width, height));
  const nearLandmark = centerX >= -reach && centerX <= reach && centerY >= one - reach && centerY <= one + reach;
  const refX = nearLandmark ? 0n : centerX;
  const refY = nearLandmark ? one : centerY;
  const floatScale = 2 ** Number(precision);
  const orbit = [];
  let x = 0n;
  let y = 0n;
  for (let i = 0; i < iterations; i++) {
    orbit.push([Number(x) / floatScale, Number(y) / floatScale]);
    const xx = x * x;
    const yy = y * y;
    if (xx + yy > escapeRadius) break;
    y = (x * y >> (precision - 1n)) + refY;
    x = ((xx - yy) >> precision) + refX;
  }

  return (column, row) => {
    const cx = left + BigInt(column) * step;
    const cy = top - BigInt(row) * step;
    const dcX = Number(cx - refX) / floatScale;
    const dcY = Number(cy - refY) / floatScale;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < orbit.length; i++) {
      const [rx, ry] = orbit[i];
      const px = rx + dx;
      const py = ry + dy;
      const magnitude = px * px + py * py;
      if (magnitude > 16) return smoothEscape(i, magnitude);
      // Cancellation near a critical point can invalidate a perturbation.
      if (magnitude < 1e-8 * (rx * rx + ry * ry)) return exactEscape(cx, cy);
      const nextX = (2 * rx + dx) * dx - (2 * ry + dy) * dy + dcX;
      dy = 2 * (rx * dy + ry * dx + dx * dy) + dcY;
      dx = nextX;
    }
    return orbit.length < iterations ? exactEscape(cx, cy) : null;
  };
}

async function renderMandelbrot({ view, scale, palette, width, height }, isCurrent) {
  const [hue, hueRange, saturation = 0.72] = palette;
  const pixels = new Uint32Array(width * height);
  const colors = new Uint32Array(768);
  // ImageData expects RGBA bytes, irrespective of the platform's byte order.
  const bytes = new Uint8Array(colors.buffer);
  for (let index = 0; index < colors.length; index++) {
    const angle = hue + hueRange * index / colors.length;
    const light = 0.19 + 0.68 * (0.5 - 0.5 * Math.cos(2 * Math.PI * index / colors.length));
    const amplitude = saturation * Math.min(light, 1 - light);
    for (let channel = 0; channel < 3; channel++) {
      bytes[4 * index + channel] = Math.round(255 * (light + amplitude * Math.cos((angle + 120 * channel) * Math.PI / 180)));
    }
    bytes[4 * index + 3] = 255;
  }
  const interiorColor = saturation === 0 ? [10, 10, 10, 255] : [8, 10, 23, 255];
  const interior = new Uint32Array(new Uint8Array(interiorColor).buffer)[0];
  const level = Number(view.level);
  const deep = view.level >= deepMandelbrotLevel;
  const iterations = deep ? Math.max(640, Math.ceil(135 + 3 * level)) : Math.round(135 + 12 * Math.max(0, level + view.phase));
  const sampleDeep = deep ? createDeepSampler(view, scale, width, height, iterations) : null;
  const zoomScale = deep ? 0 : 2 ** -level;
  const step = scale * zoomScale / height;
  const left = Number(view.x) / Number(viewUnit) * zoomScale - (width - 1) * step / 2;
  const top = Number(view.y) / Number(viewUnit) * zoomScale + (height - 1) * step / 2;
  let sliceStart = performance.now();

  for (let row = 0; row < height; row++) {
    const cy = top - row * step;
    const cy2 = cy * cy;
    for (let column = 0; column < width; column++) {
      const cx = left + column * step;
      const offset = cx - 0.25;
      const q = offset * offset + cy2;
      let smooth = null;
      if (sampleDeep) {
        smooth = sampleDeep(column, row);
      } else if (q * (q + offset) > cy2 * 0.25 && (cx + 1) ** 2 + cy2 > 0.0625) {
        let x = 0;
        let y = 0;
        for (let i = 0; i < iterations; i++) {
          const xx = x * x;
          const yy = y * y;
          if (xx + yy > 16) {
            smooth = smoothEscape(i, xx + yy);
            break;
          }
          y = 2 * x * y + cy;
          x = xx - yy + cx;
        }
      }
      let color = interior;
      if (smooth !== null) {
        const escapeTime = Math.max(0, smooth);
        const band = deep ? 10 * escapeTime : 215 * Math.log1p(escapeTime);
        color = colors[Math.floor(band) % colors.length];
      }
      pixels[row * width + column] = color;
      if (sampleDeep && column % 8 === 0 && performance.now() - sliceStart >= 8) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!isCurrent()) return;
        sliceStart = performance.now();
      }
    }
    if (performance.now() - sliceStart >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      sliceStart = performance.now();
    }
  }
  return pixels.buffer;
}

function runMandelbrotWorker() {
  let current;
  self.onmessage = async ({ data: job }) => {
    current = job;
    if (!job) return;
    try {
      const result = await renderMandelbrot(job, () => current === job);
      if (result && current === job) self.postMessage({ id: job.id, result }, [result]);
    } catch {
      if (current === job) self.postMessage({ id: job.id });
    }
  };
}

export function createMandelbrotRenderer(present, onError) {
  let worker;
  let pending;
  let active;
  let nextId = 0;

  function finish(id, result) {
    if (active?.id !== id) return;
    const job = active;
    active = undefined;
    try {
      if (!result) throw new Error('Mandelbrot rendering failed');
      present(job, new ImageData(new Uint8ClampedArray(result), job.width, job.height));
      if (pending) send(pending);
    } catch (error) {
      pending = undefined;
      onError(error);
    }
  }

  function send(job) {
    active = job;
    pending = undefined;
    if (worker) {
      worker.postMessage(job);
    } else {
      renderMandelbrot(job, () => active === job).then(
        (result) => finish(job.id, result),
        () => finish(job.id),
      );
    }
  }

  // The same worker source also runs from the standalone HTML opened from disk.
  const source = `
    const viewUnit = ${viewUnit}n;
    const deepMandelbrotLevel = ${deepMandelbrotLevel}n;
    const perturbationLimit = ${perturbationLimit}n;
    ${smoothEscape}
    ${createDeepSampler}
    ${renderMandelbrot}
    (${runMandelbrotWorker})();
  `;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    worker = new Worker(url);
    worker.onmessage = ({ data }) => finish(data.id, data.result);
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      worker = undefined;
      const latest = pending ?? active;
      if (latest) send(latest);
    };
  } catch {
    // Some embedded browsers disallow workers. Compute in short slices instead.
  } finally {
    URL.revokeObjectURL(url);
  }

  return {
    draw(job) {
      job.id = ++nextId;
      // Keep the newest view queued while a preview is rendering.
      if (active?.preview) pending = job;
      else send(job);
    },
    cancel() {
      active = pending = undefined;
      worker?.postMessage(null);
    },
    dispose() {
      active = pending = undefined;
      worker?.terminate();
    },
  };
}
