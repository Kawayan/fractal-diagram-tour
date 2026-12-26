// Stand-ins for the browser, for tests of the raster engine: canvases in memory, a clock that
// the test moves, and pools and workers that work when they are told to.
import { mock } from 'node:test';
import { viewUnit } from '../src/view/classic-view.js';

// A 2D context with what the engine uses. Scaled pictures are read at the nearest pixel.
function createContext(canvas) {
  let pixels = new Float32Array(4 * canvas.width * canvas.height);
  canvas.onResize = () => { pixels = new Float32Array(4 * canvas.width * canvas.height); };
  const blend = (at, red, green, blue, alpha) => {
    pixels[at] += alpha * (red - pixels[at]);
    pixels[at + 1] += alpha * (green - pixels[at + 1]);
    pixels[at + 2] += alpha * (blue - pixels[at + 2]);
    pixels[at + 3] += alpha * (255 - pixels[at + 3]);
  };
  let path, clip;
  const saved = [];
  const context = {
    beginPath() {},
    rect(x, y, width, height) {
      path = [x, y, x + width, y + height];
    },
    clip() {
      clip = path;
    },
    save() {
      saved.push(clip);
    },
    restore() {
      clip = saved.pop();
    },
    canvas, globalAlpha: 1, fillStyle: '#000000', imageSmoothingEnabled: true,
    get pixels() {
      return pixels;
    },
    fillRect(x, y, width, height) {
      const color = [1, 3, 5].map((start) => parseInt(context.fillStyle.slice(start, start + 2), 16));
      for (let row = Math.max(0, y); row < Math.min(canvas.height, y + height); row++) {
        for (let column = Math.max(0, x); column < Math.min(canvas.width, x + width); column++) blend(4 * (row * canvas.width + column), ...color, context.globalAlpha);
      }
    },
    putImageData({ data, width }, x, y, left = 0, top = 0, columns = width, rows = data.length / 4 / width) {
      const first = Math.max(left, -x), last = Math.min(left + columns, canvas.width - x);
      for (let row = Math.max(top, -y); row < Math.min(top + rows, canvas.height - y); row++) {
        pixels.set(data.subarray(4 * (row * width + first), 4 * (row * width + last)), 4 * ((y + row) * canvas.width + x + first));
      }
    },
    drawImage(source, ...numbers) {
      const [sx, sy, sWidth, sHeight, x, y, width, height] = numbers.length > 4 ? numbers : [0, 0, source.width, source.height, ...numbers, source.width, source.height];
      const from = source.getContext().pixels, across = source.width, down = source.height, wide = canvas.width;
      const [minX, minY, maxX, maxY] = clip ?? [0, 0, wide, canvas.height];
      const left = Math.max(minX, Math.round(x)), right = Math.min(maxX, Math.round(x + width));
      for (let row = Math.max(minY, Math.round(y)); row < Math.min(maxY, Math.round(y + height)); row++) {
        const sourceRow = Math.floor(sy + (row + 0.5 - y) * sHeight / height);
        if (sourceRow < 0 || sourceRow >= down) continue;
        for (let column = left; column < right; column++) {
          const sourceColumn = Math.floor(sx + (column + 0.5 - x) * sWidth / width);
          if (sourceColumn < 0 || sourceColumn >= across) continue;
          const at = 4 * (sourceRow * across + sourceColumn), alpha = context.globalAlpha * from[at + 3] / 255;
          if (alpha) blend(4 * (row * wide + column), from[at], from[at + 1], from[at + 2], alpha);
        }
      }
    },
  };
  return context;
}

export function createCanvas(width = 300, height = 150, isConnected = false) {
  let context;
  const size = { width, height };
  const canvas = {
    isConnected, onResize() {},
    getContext: () => context ??= createContext(canvas),
  };
  for (const side of ['width', 'height']) {
    Object.defineProperty(canvas, side, {
      get: () => size[side],
      set(value) {
        size[side] = value;
        canvas.onResize();
      },
    });
  }
  return canvas;
}

// Replaces the clock, the timers and the parts of the page that the engine uses. pass(ms) lets
// time go by.
export function installPage(t) {
  let now = 1000;
  const saved = Object.fromEntries(['document', 'ImageData', 'requestAnimationFrame', 'cancelAnimationFrame', 'window'].map((name) => [name, globalThis[name]]));
  mock.timers.enable({ apis: ['setTimeout'] });
  mock.method(performance, 'now', () => now);
  const surfaces = [];
  Object.assign(globalThis, {
    document: {
      hidden: false,
      createElement() {
        const canvas = createCanvas();
        surfaces.push(canvas);
        return canvas;
      },
    },
    ImageData: class {
      constructor(data, width) {
        Object.assign(this, { data, width });
      }
    },
    requestAnimationFrame: (callback) => setTimeout(callback, 16),
    cancelAnimationFrame: (timer) => clearTimeout(timer),
  });
  t.after(() => {
    mock.timers.reset();
    mock.restoreAll();
    Object.assign(globalThis, saved);
  });
  return {
    surfaces,
    pass(ms) {
      for (let left = ms; left > 0; left -= 4) {
        now += Math.min(4, left);
        mock.timers.tick(Math.min(4, left));
      }
    },
  };
}

// Colors for all points near an origin, however deep: slow waves, `size` world units wide at the
// level of the origin. Returns a function that writes the color of a pixel of a frame.
export function createPlane(origin, size) {
  const unit = Number(viewUnit), depth = 80n;
  const distance = (value, level, from) => {
    const place = (each, itsLevel) => each << (depth + origin.level - itsLevel);
    return Number(place(value, level) - place(from, origin.level)) / 2 ** Number(depth) / unit / size;
  };
  return ({ view, scale, width, height }, color) => {
    const x = distance(view.x, view.level, origin.x), y = distance(view.y, view.level, origin.y);
    const step = scale / height * 2 ** Number(origin.level - view.level) / size;
    return (column, row) => {
      const u = x + (column - (width - 1) / 2) * step, v = y - (row - (height - 1) / 2) * step;
      color[0] = 128 + 100 * Math.sin(3 * u + v);
      color[1] = 128 + 100 * Math.sin(2 * v - u);
      color[2] = 128 + 100 * Math.cos(2.5 * u);
    };
  };
}

export function paintJob(job, plane) {
  const { width, height, rows: [from, to] = [0, height] } = job;
  const color = [0, 0, 0], colorAt = plane(job, color), data = new Uint8ClampedArray(4 * width * (to - from)).fill(255);
  for (let row = from, at = 0; row < to; row++) {
    for (let column = 0; column < width; column++, at += 4) {
      colorAt(column, row);
      for (let channel = 0; channel < 3; channel++) data[at + channel] = color[channel];
    }
  }
  return data.buffer;
}

// A pool that carries out its tasks one by one when work() is called.
export function createFakePool({ size = 4, plane, speed = 1e-4 } = {}) {
  const tasks = [];
  return {
    size, up: true, tasks,
    run(task) {
      tasks.push(task);
      return {
        cancel() {
          if (tasks.includes(task)) tasks.splice(tasks.indexOf(task), 1);
        },
      };
    },
    work(count = Infinity) {
      for (let done = 0; done < count && tasks.length; done++) {
        tasks.sort((a, b) => a.rank - b.rank || (a.order ?? 0) - (b.order ?? 0));
        const task = tasks.shift(), pixels = paintJob(task.job, plane);
        task.onPixels(pixels, { final: true, time: speed * pixels.byteLength / 4, lane: 0, parts: 1 });
      }
    },
  };
}

// Workers that keep their messages until the test answers them.
export function createFakeWorkers() {
  const workers = [];
  return {
    workers,
    create() {
      const worker = {
        messages: [], closed: false,
        postMessage: (message) => worker.messages.push(message),
        terminate() {
          worker.closed = true;
        },
        say: (data) => worker.onmessage({ data }),
        // What it has been asked to render and not to stop.
        get jobs() {
          const stopped = new Set(worker.messages.map(({ stop }) => stop));
          return worker.messages.filter(({ id, job }) => job && !stopped.has(id) && !worker.done?.has(id));
        },
        finish({ id }, pixels = new ArrayBuffer(4)) {
          (worker.done ??= new Set()).add(id);
          worker.say({ id, pixels, final: true, time: 1, free: true });
        },
      };
      workers.push(worker);
      return worker;
    },
  };
}
