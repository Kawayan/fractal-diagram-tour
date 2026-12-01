async function renderMandelbrot({ view, scale, palette, width, height }, isCurrent) {
  const pixels = new Uint32Array(width * height);
  const colors = new Uint32Array(768);
  // ImageData expects RGBA bytes, irrespective of the platform's byte order.
  const bytes = new Uint8Array(colors.buffer);
  for (let index = 0; index < colors.length; index++) {
    const angle = palette[0] + palette[1] * index / colors.length;
    const light = 0.19 + 0.68 * (0.5 - 0.5 * Math.cos(2 * Math.PI * index / colors.length));
    const amplitude = 0.72 * Math.min(light, 1 - light);
    for (let channel = 0; channel < 3; channel++) {
      bytes[4 * index + channel] = Math.round(255 * (light + amplitude * Math.cos((angle + 120 * channel) * Math.PI / 180)));
    }
    bytes[4 * index + 3] = 255;
  }
  const interior = new Uint32Array(new Uint8Array([8, 10, 23, 255]).buffer)[0];
  const iterations = Math.min(640, Math.round(135 + 12 * Math.max(0, view.zoom)));
  const step = scale / height;
  const left = view.x - (width - 1) * step / 2;
  const top = view.y + (height - 1) * step / 2;
  let sliceStart = performance.now();

  for (let row = 0; row < height; row++) {
    const cy = top - row * step;
    const cy2 = cy * cy;
    for (let column = 0; column < width; column++) {
      const cx = left + column * step;
      const offset = cx - 0.25;
      const q = offset * offset + cy2;
      let color = interior;
      if (q * (q + offset) > cy2 * 0.25 && (cx + 1) ** 2 + cy2 > 0.0625) {
        let x = 0;
        let y = 0;
        for (let i = 0; i < iterations; i++) {
          const xx = x * x;
          const yy = y * y;
          if (xx + yy > 16) {
            const smooth = i + 1 - Math.log2(Math.log2(xx + yy) / 2);
            color = colors[Math.floor(Math.log1p(Math.max(0, smooth)) * 215) % colors.length];
            break;
          }
          y = 2 * x * y + cy;
          x = xx - yy + cx;
        }
      }
      pixels[row * width + column] = color;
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
  const source = `${renderMandelbrot}\n(${runMandelbrotWorker})();`;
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
