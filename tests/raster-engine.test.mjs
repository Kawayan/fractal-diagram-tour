import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { compose, fills } from '../src/rendering/raster/compositor.js';
import { alignFrame, cutFrame, placeFrame } from '../src/rendering/raster/frames.js';
import { learnCost } from '../src/rendering/raster/pace.js';
import { createRasterRenderer } from '../src/rendering/raster/raster-renderer.js';
import { areaOf, createRegion } from '../src/rendering/raster/regions.js';
import { createTaskRunner } from '../src/rendering/raster/task-runner.js';
import { createWorkerPool } from '../src/rendering/raster/worker-pool.js';
import { viewUnit } from '../src/view/classic-view.js';
import { createCanvas, createFakePool, createFakeWorkers, createPlane, installPage } from './raster-fakes.mjs';

const settle = async (turns = 6) => {
  for (let turn = 0; turn < turns; turn++) await new Promise(setImmediate);
};

// A view 2^2000 deep, whose numbers are far outside the range of a double.
const deepLevel = 2000n;
const deepView = { x: (viewUnit * 7n << deepLevel) / 10n + 12345n, y: (viewUnit << deepLevel) / 3n, level: deepLevel, phase: 0.25 };
const width = 160, height = 120;
const frameOf = (view, size = { width, height }) => ({ view, scale: 3 * 2 ** -view.phase, ...size });

test('a frame is placed on another one exactly at 2^2000', () => {
  const frame = frameOf(deepView);
  // 100 pixels to the right and 30 up, and half as large.
  const step = frame.scale / height, toFixed = (pixels) => BigInt(Math.round(pixels * step * Number(viewUnit)));
  const near = { ...frame, view: { ...deepView, x: deepView.x + toFixed(100), y: deepView.y + toFixed(30) } };
  const inside = { ...near, view: { ...near.view, x: near.view.x * 2n, y: near.view.y * 2n, level: deepLevel + 1n } };
  const shifted = placeFrame(near, frame), half = placeFrame(inside, frame);
  assert.deepEqual([shifted.ratio, shifted.x, shifted.y].map((value) => +value.toFixed(6)), [1, 100, -30]);
  assert.deepEqual([half.ratio, half.x, half.y].map((value) => +value.toFixed(6)), [0.5, 100 + width / 4, -30 + height / 4]);
  const back = placeFrame(frame, inside);
  assert(Math.abs(back.ratio - 2) < 1e-9 && Math.abs(back.x + 2 * half.x) < 1e-6 && Math.abs(back.y + 2 * half.y) < 1e-6);
  assert.equal(placeFrame({ ...frame, view: { x: 0n, y: 0n, level: 0n, phase: 0 } }, frame), undefined, 'nothing to see of a view this far away');
});

test('parts cut from a frame lie on its grid of pixels', () => {
  const frame = frameOf(deepView);
  for (const rect of [{ x: 0, y: 0, width, height }, { x: 17, y: 5, width: 31, height: 64 }, { x: -300, y: 500, width: 1001, height: 3 }]) {
    const part = cutFrame(frame, rect), corner = alignFrame(part, frame);
    assert.deepEqual([corner.x, corner.y, part.width, part.height], [rect.x, rect.y, rect.width, rect.height]);
    const place = placeFrame(part, frame);
    assert(Math.abs(place.x - rect.x) < 1e-6 && Math.abs(place.y - rect.y) < 1e-6);
  }
  const zoomed = { ...frame, scale: frame.scale * 1.01 };
  assert.equal(alignFrame(zoomed, frame), undefined, 'pixels of another size are not on the grid');
  const almost = { ...cutFrame(frame, { x: -width, y: -height, width: 3 * width, height: 3 * height }) };
  almost.scale *= 1 + 1 / 2 / width;
  assert.deepEqual(alignFrame(almost, frame), { x: -width, y: -height }, 'a larger frame needs to fit only where the other one is');
});

test('regions join their parts and tell what is missing', () => {
  const region = createRegion();
  for (const x of [0, 20, 10]) region.add({ x, y: 0, width: 10, height: 30 });
  assert.deepEqual(region.rects, [{ x: 0, y: 0, width: 30, height: 30 }]);
  region.add({ x: 10, y: 10, width: 40, height: 40 });
  assert.equal(areaOf(region.rects), 900 + 1600 - 400);
  assert.equal(areaOf(region.missing({ x: 0, y: 0, width: 50, height: 50 })), 2500 - 2100);
  assert(region.has(29, 0) && !region.has(30, 0));
  const parts = [[0, 0, 9, 4], [3, 2, 9, 9], [12, 0, 5, 7], [1, 8, 2, 5]].map(([x, y, width, height]) => ({ x, y, width, height }));
  assert.deepEqual(createRegion([...parts].reverse()).rects, createRegion(parts).rects, 'the order of the parts does not matter');
});

// How the canvas differs from the truth at the worst pixel.
function worstPixel(canvas, frame, plane) {
  const color = [0, 0, 0], colorAt = plane(frame, color), { pixels } = canvas.getContext();
  let worst = 0;
  for (let row = 0, at = 0; row < frame.height; row++) {
    for (let column = 0; column < frame.width; column++, at += 4) {
      colorAt(column, row);
      for (let channel = 0; channel < 3; channel++) worst = Math.max(worst, Math.abs(pixels[at + channel] - color[channel]));
    }
  }
  return worst;
}

function setUp(t, { kind = 'pixels', connected = true, pool: settings, ...callbacks } = {}) {
  const page = installPage(t);
  const last = diagrams.mandelbrot.raster;
  diagrams.mandelbrot.raster = kind;
  // The engine knows the speed from earlier pictures.
  const speed = 2e-3;
  for (let round = 0; round < 12; round++) for (const pass of [0, 1, 2, 'all']) learnCost('mandelbrot', pass, 1e6, speed * 1e6);
  const plane = createPlane(deepView, 1), pool = createFakePool({ plane, speed, ...settings });
  const canvas = createCanvas(width, height, connected), events = [];
  const note = (name) => (value) => events.push([name, value]);
  const renderer = createRasterRenderer(canvas.getContext(), {
    pool, onError: note('error'), onProgress: note('progress'), onFrame: () => events.push(['frame', renderer.settled]), ...callbacks,
  });
  t.after(() => {
    renderer.clear();
    diagrams.mandelbrot.raster = last;
  });
  const [{ ink, ...palette }] = palettes;
  const draw = (view, { moving = false, ahead, options, name = 'mandelbrot', look = 0 } = {}) =>
    renderer.draw({ name, options, look, palette, ink: '#000000', frame: frameOf(view), dot: 1, moving, ahead });
  const finish = () => {
    for (let round = 0; round < 40 && !renderer.settled; round++) {
      pool.work();
      page.pass(16);
    }
    assert(renderer.settled, 'the picture gets finished');
  };
  return { page, plane, pool, canvas, renderer, events, draw, finish };
}

const at = (levels, x = 0, y = 0) => {
  const zoom = deepView.phase + levels, whole = Math.floor(zoom), shift = BigInt(Math.abs(whole));
  const place = (value, by) => (whole >= 0 ? value << shift : value >> shift) + BigInt(Math.round(by * 2 ** whole * 2 ** 40)) * (viewUnit >> 40n);
  return { x: place(deepView.x, x), y: place(deepView.y, y), level: deepLevel + BigInt(whole), phase: zoom - whole };
};

test('a picture at rest comes from the center to the edges, is refined, and is then settled', (t) => {
  const { page, pool, canvas, draw, renderer, events, plane } = setUp(t);
  draw(deepView);
  const jobs = [...pool.tasks].filter(({ job }) => job.pass === 1).sort((a, b) => a.order - b.order);
  const middle = ({ job: { rows: [from, to] } }) => Math.abs((from + to) / 2 - height / 2);
  assert(jobs.length > 3);
  assert(jobs.every((task, index) => !index || middle(jobs[index - 1]) <= middle(task)));
  assert.equal(renderer.settled, false);
  while (pool.tasks.length) {
    assert.equal(renderer.settled, false);
    pool.work(1);
    page.pass(16);
  }
  page.pass(300);
  assert.equal(renderer.settled, true);
  assert.deepEqual(events.at(-1), ['frame', true], 'the last picture is reported as the finished one');
  assert(worstPixel(canvas, frameOf(deepView), plane) <= 1);
});

test('after a move only the new edge is computed, and going back needs nothing', (t) => {
  const { page, pool, canvas, draw, finish, plane, renderer } = setUp(t);
  draw(deepView);
  finish();
  const moved = at(0, 20 * 3 * 2 ** -deepView.phase / height);
  draw(moved);
  const sizes = pool.tasks.map(({ job }) => job.width * (job.rows[1] - job.rows[0]));
  assert(sizes.length && sizes.reduce((sum, size) => sum + size) < 23 * (height + 2), 'only a strip of 20 columns is missing');
  assert(sizes.every((size) => size < width * height / 4));
  assert(pool.tasks.every(({ job }) => job.viewHeight === height), 'its colors match those of the rest');
  finish();
  assert(worstPixel(canvas, frameOf(moved), plane) <= 1);
  page.pass(400);
  pool.tasks.length = 0;
  draw(deepView);
  assert.equal(renderer.settled, true, 'a finished picture comes back within draw()');
  assert(worstPixel(canvas, frameOf(deepView), plane) <= 1);
});

test('every draw() of a zoom and a move shows the right place at once', (t) => {
  const { page, pool, canvas, draw, finish, plane } = setUp(t);
  draw(deepView);
  finish();
  page.pass(400);
  pool.work();
  // In, sideways, and out again, with few of the pictures done in time.
  const path = (ms) => ms < 600 ? at(ms / 400, ms / 4000) : ms < 1200 ? at(1.5, ms / 4000, (ms - 600) / 5000) : at(1.5 - (ms - 1200) / 600, 0.3, 0.12);
  for (const known of [true, false]) {
    for (let ms = 0; ms < 2100; ms += 32) {
      const view = path(ms);
      draw(view, { moving: true, ahead: known ? (later) => path(Math.min(2100, ms + later)) : undefined });
      const error = worstPixel(canvas, frameOf(view), plane);
      assert(error < 40, `the picture is ${error} off after ${ms} ms`);
      pool.work(3);
      page.pass(32);
    }
  }
  draw(path(2100));
  finish();
  // A picture may lie up to half a pixel beside the view, so that it need not be blurred.
  const error = worstPixel(canvas, frameOf(path(2100)), plane);
  assert(error <= 5, `the finished picture is ${error} off`);
});

test('new views end the work for old ones', (t) => {
  const { pool, draw, renderer } = setUp(t);
  draw(deepView);
  const first = [...pool.tasks];
  draw(at(6, 2, 2));
  assert(first.length && first.every((task) => !pool.tasks.includes(task)));
  renderer.cancel();
  assert.equal(pool.tasks.length, 0);
});

test('another exhibit replaces the last one only when there is something to see of it', (t) => {
  const { page, pool, canvas, draw, finish, events } = setUp(t);
  draw(deepView);
  finish();
  const { pixels } = canvas.getContext(), before = pixels.slice();
  events.length = 0;
  draw(deepView, { name: 'julia', options: { x: 1n, y: 2n, level: 0n } });
  page.pass(500);
  assert.deepEqual(canvas.getContext().pixels, before);
  assert(!events.some(([name]) => name === 'frame'));
  finish();
  assert(events.some(([name]) => name === 'frame'));
});

test('a picture with a gap, however narrow, does not fill the view', () => {
  const frame = frameOf(deepView), whole = { x: 0, y: 0, width, height };
  const pictureOf = (parts) => {
    const known = createRegion(parts);
    return { frame, whole, canvas: {}, grain: 0, covers: known.covers };
  };
  const torn = pictureOf([{ ...whole, height: 20 }, { ...whole, y: 22, height: height - 22 }]);
  assert.equal(fills([torn], frame), false);
  assert.equal(fills([torn, pictureOf([whole])], frame), true);
});

test('a finished picture is not hidden by one with finer pixels that lacks the antialiasing', () => {
  const pictureOf = (color, scale, fine) => {
    const canvas = createCanvas(width, height), context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
    return {
      canvas, frame: { ...frameOf(deepView), scale }, whole: { x: 0, y: 0, width, height }, grain: 0, born: -Infinity,
      covers: () => true, isFine: () => fine,
    };
  };
  const onto = frameOf(deepView), canvas = createCanvas(width, height), context = canvas.getContext('2d');
  // The finer one is as large in the view, since it has more pixels.
  const other = pictureOf('#ffffff', onto.scale, false), large = createCanvas(2 * width, 2 * height);
  large.getContext('2d').drawImage(other.canvas, 0, 0, 2 * width, 2 * height);
  Object.assign(other, { canvas: large, frame: { ...other.frame, width: 2 * width, height: 2 * height }, whole: { x: 0, y: 0, width: 2 * width, height: 2 * height } });
  const draw = (pictures) => {
    compose(context, pictures, onto, { ink: '#ff0000', now: 5000, fade: false });
    return canvas.getContext('2d').pixels[4 * (width * 60 + 80)];
  };
  assert.equal(draw([pictureOf('#404040', onto.scale, true), other]), 0x40, 'the finished picture shows');
  assert.equal(draw([pictureOf('#404040', onto.scale, false), other]), 0xff, 'while it is not finished, the finer one does');
});

test('while the options change with every picture, those that were begun are shown', (t) => {
  const seen = [];
  const { page, pool, draw, renderer } = setUp(t, { kind: 'whole', drawOverlay: ({ options }) => seen.push(options.value) });
  for (let value = 0; value < 30; value++) {
    draw(deepView, { moving: true, options: { value } });
    page.pass(16);
    if (value % 5 === 4) pool.work(1);
  }
  const values = [...new Set(seen)];
  assert(values.length >= 4, `only ${values} were seen`);
  assert(values.every((value, index) => !index || value > values[index - 1]), 'never back to older options');
  draw(deepView, { options: { value: 30 } });
  for (let round = 0; round < 30; round++) {
    page.pass(20);
    pool.work();
  }
  assert.equal(seen.at(-1), 30);
  assert.equal(renderer.settled, true);
});

test('progress is told for slow pictures only, never falls, and ends with undefined', (t) => {
  const { page, pool, events, draw } = setUp(t);
  const shares = () => events.filter(([name]) => name === 'progress').map(([, share]) => share);
  draw(deepView);
  pool.work();
  page.pass(30);
  pool.work();
  page.pass(400);
  assert.deepEqual(shares(), []);
  draw(at(3));
  while (pool.tasks.length) {
    page.pass(60);
    pool.work(1);
  }
  page.pass(400);
  const told = shares();
  assert(told.length > 3);
  assert.equal(told.pop(), undefined);
  assert(told.every((share, index) => share >= (told[index - 1] ?? 0) && share <= 1));
});

test('an error is told once for a picture, and the next draw() tries again', (t) => {
  const { pool, events, draw, finish } = setUp(t);
  draw(deepView);
  for (const task of [...pool.tasks]) task.onError(new Error('no luck'));
  assert.equal(events.filter(([name]) => name === 'error').length, 1);
  assert.equal(pool.tasks.length, 0);
  draw(deepView);
  finish();
});

test('a resized canvas keeps its picture', (t) => {
  const { canvas, draw, finish, renderer, plane } = setUp(t);
  draw(deepView);
  finish();
  canvas.width = 150;
  canvas.height = 110;
  const size = { width: 150, height: 110 };
  renderer.resize((name, view) => ({ ...frameOf(view), ...size, scale: 3 * 2 ** -view.phase * 110 / height }));
  assert(worstPixel(canvas, { ...frameOf(deepView), ...size, scale: 3 * 2 ** -deepView.phase * 110 / height }, plane) < 6);
});

test('a canvas outside the page gets the finished picture only, behind the work for the page', (t) => {
  const { pool, draw, renderer, events } = setUp(t, { connected: false });
  draw(deepView);
  assert(pool.tasks.length && pool.tasks.every(({ background, job }) => background && job.pass > 0));
  pool.work();
  assert.equal(renderer.settled, true);
  assert.deepEqual(events.filter(([name]) => name === 'frame').at(-1), ['frame', true]);
});

test('old pictures are released', (t) => {
  const { page, pool, draw, finish, renderer } = setUp(t);
  for (let step = 0; step < 24; step++) {
    draw(at(step / 2));
    finish();
    page.pass(200);
    pool.work();
  }
  const kept = page.surfaces.filter((surface) => surface.width);
  assert(kept.length <= 12, `${kept.length} canvases are kept`);
  renderer.clear();
  assert.equal(page.surfaces.filter((surface) => surface.width).length, 0);
});

function setUpPool(settings) {
  const fake = createFakeWorkers();
  const pool = createWorkerPool({ size: 4, createWorker: fake.create, ...settings });
  const results = [];
  const run = (name, task = {}) => pool.run({
    job: { name }, onPixels: (pixels, { final, lane }) => results.push([name, final, lane]), onError: (error) => results.push([name, error.message]), ...task,
  });
  const start = async () => {
    await settle(1);
    fake.workers[0].say({ ready: true });
    for (const worker of fake.workers.slice(1)) worker.say({ ready: true });
    await settle(1);
  };
  return { ...fake, pool, run, results, start, running: () => fake.workers.flatMap(({ jobs }) => jobs.map(({ job }) => job.name)) };
}

test('the first worker starts alone, and all share one kernel', async () => {
  const { workers, run, start, pool } = setUpPool();
  assert.equal(workers.length, 0, 'no worker before the first job');
  run('a');
  await settle(1);
  assert.equal(workers.length, 1);
  assert.equal(pool.up, false);
  await start();
  assert.equal(workers.length, 4);
  assert.equal(pool.up, true);
  assert.deepEqual(workers.map(({ messages }) => messages.filter(({ loadKernel }) => loadKernel).length), [1, 0, 0, 0]);
  workers[0].say({ kernel: 'module' });
  assert(workers.slice(1).every(({ messages }) => messages.some(({ kernel }) => kernel === 'module')));
});

test('a single worker gets the kernel too, and another one if it is lost before', async (t) => {
  t.mock.method(console, 'error', () => {});
  const single = setUpPool({ size: 1 });
  single.run('a');
  await single.start();
  assert(single.workers[0].messages.some(({ loadKernel }) => loadKernel));

  const { workers, run, start } = setUpPool({ size: 2 });
  run('a');
  await start();
  workers[0].onerror({});
  assert(workers[1].messages.some(({ loadKernel }) => loadKernel));
  workers[1].say({ kernel: null });
  workers[1].onerror({});
  await settle();
});

test('tasks start by rank and order, the second pass goes to the worker of the first', async () => {
  const { workers, run, start, running } = setUpPool({ size: 1 });
  run('first');
  await start();
  for (const [name, rank, order] of [['later', 1, 5], ['refine', 3, 0], ['center', 1, 0], ['preview', 0, 9]]) run(name, { rank, order });
  const seen = [];
  for (let round = 0; round < 5; round++) {
    await settle(1);
    seen.push(running()[0]);
    workers[0].finish(workers[0].jobs[0]);
  }
  assert.deepEqual(seen, ['first', 'preview', 'center', 'later', 'refine']);

  const wide = setUpPool();
  wide.run('warm');
  await wide.start();
  wide.run('second pass', { home: 2 });
  await settle(1);
  assert.deepEqual(wide.workers[2].jobs.map(({ job }) => job.name), ['second pass']);
});

test('a canceled task is stopped, and what it still sends is ignored', async () => {
  const { workers, run, start, results } = setUpPool({ size: 1 });
  const task = run('stale');
  await start();
  const [{ id }] = workers[0].jobs;
  task.cancel();
  assert(workers[0].messages.some(({ stop }) => stop === id));
  run('fresh');
  await settle(1);
  workers[0].say({ id, pixels: new ArrayBuffer(4), final: true });
  workers[0].say({ id, free: true });
  await settle(1);
  workers[0].finish(workers[0].jobs[0]);
  assert.deepEqual(results, [['fresh', true, 0]]);
});

test('the parts of a picture run at the same time and are connected', async () => {
  const { workers, run, start } = setUpPool();
  run('warm');
  await start();
  workers[0].finish(workers[0].jobs[0]);
  run('sums', { parts: 8, long: true });
  await settle(1);
  const parts = workers.map(({ jobs }) => jobs[0]);
  assert.deepEqual(parts.map(({ job }) => [job.part, job.parts]), [[0, 4], [1, 4], [2, 4], [3, 4]]);
  assert.deepEqual(parts.map(({ ports }) => ports.length), [3, 1, 1, 1]);
  for (const { ports } of parts) for (const port of ports) port.close();
});

test('the main thread takes over from workers that never answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = [];
  const loadRunner = async () => ({ createTaskRunner: () => ({ job }) => job && seen.push(job.name) });
  const { workers, run } = setUpPool({ loadRunner });
  run('a');
  await settle(1);
  t.mock.timers.tick(30000);
  await settle();
  assert(workers.every(({ closed }) => closed));
  assert.deepEqual(seen, ['a']);
});

test('a lost worker is replaced by the others, and the main thread takes over from the last one', async () => {
  const local = [];
  const loadRunner = async () => ({
    createTaskRunner: (post) => ({ id, job }) => {
      if (!job) return;
      local.push(job.name);
      post({ id, pixels: new ArrayBuffer(4), final: true, time: 1, free: true });
    },
  });
  const { workers, run, start, results, pool } = setUpPool({ size: 2, loadRunner });
  run('a');
  await start();
  run('b');
  await settle(1);
  workers[0].onerror({});
  await settle(1);
  assert(workers[0].closed);
  assert.equal(pool.size, 1);
  assert.deepEqual(workers[1].jobs.map(({ job }) => job.name).sort(), ['a', 'b']);
  workers[1].onerror({});
  await settle();
  assert.deepEqual(local.sort(), ['a', 'b']);
  assert.deepEqual(results.map(([name, final]) => [name, final]).sort(), [['a', true], ['b', true]]);
});

test('without workers, jobs and computations run on the main thread', async (t) => {
  t.mock.method(console, 'error', () => {});
  const pool = createWorkerPool({
    createWorker() {
      throw new Error('not allowed');
    },
  });
  const view = { x: 0n, y: 0n, level: 0n, phase: 0 };
  const [{ cycle, peak, ink }] = palettes;
  const job = { name: 'mandelbrot', view, scale: 3.45, width: 24, height: 16, dot: 1, pass: 1, rows: [0, 16], palette: { cycle, peak, ink } };
  const pixels = await new Promise((resolve, reject) => {
    pool.run({ job, onPixels: resolve, onError: reject });
  });
  assert.equal(new Uint8Array(pixels).filter((value, index) => index % 4 === 3 && value === 255).length, 24 * 16);
  await assert.rejects(pool.compute('unknown'));
});

test('work for a picture outside the page waits, but does not wait forever', async () => {
  const { workers, run, start, running } = setUpPool();
  run('warm');
  await start();
  workers[0].finish(workers[0].jobs[0]);
  for (let index = 0; index < 6; index++) run('export', { background: true });
  for (let index = 0; index < 6; index++) run('page');
  await settle(1);
  const names = running();
  assert.equal(names.filter((name) => name === 'export').length, 1, 'one of four workers is left for it');
  assert.equal(names.filter((name) => name === 'page').length, 6);
});

test('a job that ends without a picture is an error', async () => {
  const { workers, run, start, results } = setUpPool({ size: 1 });
  run('a');
  await start();
  workers[0].say({ id: workers[0].jobs[0].id, free: true });
  assert.deepEqual(results, [['a', 'The renderer returned no picture']]);
});

// Two parts add numbers and part 0 collects them, as in renderers of 'samples' exhibits.
async function addUp({ part, rounds }, isCurrent, { emit, gather }) {
  let sum = 0;
  for (let round = 1; round <= rounds; round++) {
    if (part) {
      gather.send(Float64Array.of(10 * part * round).buffer);
      continue;
    }
    const buffers = await gather.receive();
    if (!buffers) return;
    for (const buffer of buffers) sum += new Float64Array(buffer)[0];
    if (round < rounds) emit(Float64Array.of(sum).buffer, round / rounds);
  }
  return part ? undefined : Float64Array.of(sum).buffer;
}

function connectRunners(parts) {
  const messages = [], channels = Array.from({ length: parts - 1 }, () => new MessageChannel());
  const runners = Array.from({ length: parts }, () => createTaskRunner((message) => messages.push(message), addUp));
  const begin = (part, id = part + 1) => runners[part]({
    id, job: { name: 'sums', part, parts, rounds: 3 }, ports: part ? [channels[part - 1].port2] : channels.map(({ port1 }) => port1),
  });
  const until = async (matches) => {
    while (!messages.some(matches)) await settle(1);
  };
  return { messages, runners, begin, until, ports: channels.map(({ port2 }) => port2) };
}

test('part 0 collects the sums of the others step by step', async () => {
  const { messages, begin, until } = connectRunners(3);
  for (const part of [0, 2, 1]) begin(part);
  await until(({ final }) => final);
  const sums = messages.filter(({ pixels }) => pixels).map(({ pixels, share, final }) => [new Float64Array(pixels)[0], final ?? +share.toFixed(2)]);
  assert.deepEqual(sums, [[30, 0.33], [90, 0.67], [180, true]]);
  await until(({ id, free }) => id === 3 && free);
});

test('part 0 does not wait for parts that have ended, nor after a stop', async () => {
  const { messages, runners, begin, until } = connectRunners(3);
  begin(0);
  begin(1);
  await settle();
  runners[0]({ stop: 1 });
  await until(({ id, free }) => id === 1 && free);
  assert(!messages.some(({ id, final }) => id === 1 && final));

  // The other part sends two of three sums.
  const early = connectRunners(2), [port] = [...early.ports];
  early.begin(0);
  for (const buffer of [Float64Array.of(1).buffer, Float64Array.of(2).buffer, null]) port.postMessage(buffer);
  await early.until(({ final }) => final);
  assert.equal(new Float64Array(early.messages.find(({ final }) => final).pixels)[0], 3);
});

test('a long export gets a turn despite continuous animation on one worker', async (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const { workers, run, start, running } = setUpPool({ size: 1 });
  run('export', { background: true, long: true });
  await start();
  now = 500;
  run('animation', { pinned: 'dla', long: true });
  await settle(1);
  assert.deepEqual(running(), ['export']);
  assert(!workers[0].messages.some(({ stop }) => stop));
  workers[0].finish(workers[0].jobs[0]);
  await settle(1);
  assert.deepEqual(running(), ['animation']);
});
