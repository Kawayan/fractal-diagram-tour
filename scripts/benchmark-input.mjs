import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { exhibitNames, isSolidExhibit, runExhibitSmoke, verifySolidFallback } from './verify-exhibits.mjs';

const { values: options } = parseArgs({
  options: {
    chrome: { type: 'string', default: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
    'software-gl': { type: 'boolean', default: false },
    ref: { type: 'string' },
    diagram: { type: 'string', multiple: true },
    seconds: { type: 'string' },
    'wheel-delta': { type: 'string', default: '74' },
    settle: { type: 'boolean', default: false },
    preview: { type: 'boolean', default: false },
    exhibits: { type: 'boolean', default: false },
    highlight: { type: 'string' },
    restart: { type: 'boolean', default: false },
    standalone: { type: 'boolean', default: false },
    playback: { type: 'boolean', default: false },
    runs: { type: 'string', default: '10' },
    record: { type: 'boolean', default: false },
    dpr: { type: 'string', default: '1' },
    viewport: { type: 'string', default: 'desktop' },
    load: { type: 'boolean', default: false },
    'js-only': { type: 'boolean', default: false },
  },
});
const root = new URL('../', import.meta.url);
const pagesPath = '/fractal-diagram-tour/';
const names = ['bloom', 'rosette', 'labyrinth', 'ripples', 'koch', 'triangle', 'carpet', 'mandelbrot'];
const diagrams = options.diagram ?? (options.exhibits ? exhibitNames : names);
const profileLogistic = options.exhibits && diagrams.includes('logisticBifurcation');
const profileRaster = Boolean(options.exhibits && diagrams.some((name) => name === 'dla' || name === 'rauzy'));
assert(diagrams.every((name) => [...names, ...exhibitNames].includes(name)), 'Unknown diagram');
const duration = Number(options.seconds ?? (options.settle ? '0.5' : options.preview || options.exhibits ? '1' : '5')) * 1000;
assert(Number.isFinite(duration) && duration > 0, 'Expected a positive number of seconds per gesture');
const runs = Number(options.runs);
assert(Number.isInteger(runs) && runs > 0, 'Expected a positive repeat count');
const inputDpr = Number(options.dpr);
assert(Number.isFinite(inputDpr) && inputDpr > 0, 'Expected a positive device pixel ratio');
const wheelDelta = Number(options['wheel-delta']);
assert(Number.isFinite(wheelDelta) && wheelDelta > 0, 'Expected a positive wheel delta');
assert(!(options.settle && options.record), 'Use --record with the input benchmark');
assert(!(options.settle && options.preview), 'Choose either --settle or --preview');
assert(!options.restart || options.preview, 'Use --restart with --preview');
assert(!options.standalone || ((options.preview || options.exhibits || options.load) && !options.ref && !options['js-only']), 'Use --standalone with --preview, --exhibits or --load on the working tree');
assert(!options.load || (!options.preview && !options.settle && !options.exhibits && !options.record), 'Use --load on its own');
assert(!options.exhibits || (!options.preview && !options.settle && !options.ref && diagrams.every((name) => exhibitNames.includes(name))), 'Use --exhibits with the working expansion figures');
assert(options.highlight === undefined || (options.exhibits && ['initial', '1', '2'].includes(options.highlight)),
  'Use --highlight initial, 1 or 2 with --exhibits');
assert(!options.playback || (options.preview && options.record), 'Use --playback with --preview --record');
const viewportSizes = { desktop: [1280, 900], mobile: [390, 844] };
const viewportNames = options.viewport === 'all' ? Object.keys(viewportSizes) : [options.viewport];
assert(viewportNames.every((name) => viewportSizes[name]), 'Use --viewport desktop, mobile or all');

const hooks = {
  'explorer.js': [['    const zoomLevel = isPattern()', '    globalThis.benchDraw?.();']],
  'classic-renderer.js': [[['onRasterFrame?.', 'onMandelbrotFrame?.'], 'globalThis.benchImage?.(job);']],
};
if (options.exhibits) {
  hooks['explorer.js'].push(['    const zoomLevel = isPattern()', '    if (!isRaster()) globalThis.exhibitPaint?.(diagram, false);']);
  hooks['classic-renderer.js'].push([['onRasterFrame?.', 'onMandelbrotFrame?.'], 'globalThis.exhibitPaint?.(job.name, job.preview, job);']);
}
if (options.settle || options.preview || profileRaster || profileLogistic) {
  hooks['explorer.js'].push(['    previewTimer = setTimeout(() => {',
    '    previewTimer = setTimeout(() => {\n      globalThis.benchIdle?.();', true]);
  const moduleWorker = !options.ref || Boolean(execFileSync('git', [
    'ls-tree', '-r', options.ref, '--', 'raster-worker.js', 'src/rendering/raster/raster-worker.js',
  ], { cwd: root }).length);
  const workerHooks = [
    [moduleWorker ? ['    const result = await renderRaster(', '    const result = await renderMandelbrot(']
      : '      const result = await renderMandelbrot(',
      '    const benchmarkStart = performance.now();'],
    ['self.postMessage({ id: job.id, result, measures }, [result]);',
      'self.postMessage({ id: job.id, result, measures, benchmarkMs: performance.now() - benchmarkStart }, [result]);', true],
  ];
  const rendererHooks = [
    ['worker.onmessage = ({ data }) => finish(data.id, data.result, data.measures);',
      'worker.onmessage = ({ data }) => { globalThis.benchReady?.(active, data); finish(data.id, data.result, data.measures); };', true],
    ['      job.id = ++nextId;',
      '      globalThis.benchSubmit?.(job);\n      job.id = ++nextId;', true],
    ['    active = job;\n    pending = undefined;',
      '    globalThis.benchDispatch?.(job);'],
  ];
  if (moduleWorker) {
    hooks['raster-worker.js'] = workerHooks;
    hooks['raster-renderer.js'] = rendererHooks;
  } else {
    hooks['mandelbrot.js'] = [...workerHooks, ...rendererHooks];
  }
}
const files = new Map();
function instrument(text, entries) {
  for (const [needles, injection, replace] of entries) {
    // A hook may name the same place in the current and in older sources.
    const needle = [needles].flat().find((candidate) => text.includes(candidate));
    assert(needle !== undefined, `Benchmark hook missing: ${needles}`);
    text = text.replaceAll(needle, replace ? injection : `${injection}\n${needle}`);
  }
  return text;
}

function instrumentSource(path, text) {
  return instrument(text.replace(/\r\n/g, '\n'), hooks[basename(path)] ?? []);
}

async function source(path) {
  if (!files.has(path)) {
    const raw = options.ref
      ? execFileSync('git', ['show', `${options.ref}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 4000000 })
      : await readFile(new URL(path, root), 'utf8');
    files.set(path, instrumentSource(path, raw));
  }
  return files.get(path);
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/favicon.ico') return response.writeHead(204).end();
  if (!pathname.startsWith(pagesPath)) return response.writeHead(404).end();
  const path = pathname.slice(pagesPath.length);
  if (path === 'native/mandelbrot.wasm') {
    if (options['js-only']) return response.writeHead(404).end();
    try {
      const body = options.ref
        ? execFileSync('git', ['show', `${options.ref}:${path}`], { cwd: root })
        : await readFile(new URL(path, root));
      response.writeHead(200, { 'content-type': 'application/wasm' });
      return response.end(body);
    } catch {
      return response.writeHead(404).end();
    }
  }
  if (path && !/^(?:vendor\/three\.[\w.]+\.js|(?:src\/(?:[a-z-]+\/)*)?[a-z-]+\.js)$/.test(path)) {
    return response.writeHead(404).end();
  }
  try {
    const body = await source(path || 'index.html');
    response.writeHead(200, { 'content-type': path ? 'text/javascript' : 'text/html; charset=utf-8' });
    response.end(body);
  } catch (error) {
    console.error(error.message);
    response.writeHead(500).end();
  }
});

function installInputRecorder(measureRecording, measurePreview, wheelDelta, profileRaster, profileLogistic) {
  const pending = [];
  let lastInput = 0;
  let measuring = false;
  let fullImage;
  let frames = 0;
  let idle;
  let detail;
  const timing = new WeakMap();
  let samples;
  let pointerId;
  let recordCopies = 0;
  let copyTimes;
  let previews;
  let matchingInput;
  let drawnInput;
  let lastPreview;
  let firstInput;
  let previewGaps;
  let finalViewMatches;
  let staleFullFrames;
  let dlaZoom;
  let zoomMeasuring;
  let rauzyPaint;
  let logisticInputs;
  let logisticPreviews;
  if (measureRecording) {
    const outputs = new WeakSet();
    const staging = new WeakSet();
    const captureStream = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function (...args) {
      outputs.add(this);
      window.benchRecordingSize = { width: this.width, height: this.height };
      return captureStream.apply(this, args);
    };
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
      if (outputs.has(this.canvas) && source instanceof HTMLCanvasElement && !source.isConnected && source !== this.canvas) {
        staging.add(source);
      }
      const fullCopy = measuring && (outputs.has(this.canvas) || staging.has(this.canvas)) &&
        (args.length !== 8 || args[6] !== 1 || args[7] !== 1);
      if (fullCopy) {
        recordCopies++;
        const before = performance.now();
        const result = drawImage.call(this, source, ...args);
        if (measurePreview) copyTimes.push(performance.now() - before);
        if (zoomMeasuring) {
          dlaZoom.copy.push(performance.now() - before);
          dlaZoom.capture.push(before);
        }
        return result;
      }
      return drawImage.call(this, source, ...args);
    };
  }
  document.addEventListener('pointerdown', (event) => { pointerId = event.pointerId; }, true);
  window.benchDraw = () => {
    if (!measuring) return;
    const now = performance.now();
    for (const { kind, time, dispatched } of pending.splice(0)) {
      samples[kind].push(now - time);
      if (profileRaster && kind === 'zoom') {
        dlaZoom.input.push(dispatched - time);
        dlaZoom.drawWait.push(now - dispatched);
      }
    }
  };
  window.benchIdle = () => { idle = performance.now(); };
  window.benchSubmit = (job) => {
    if (job.preview && matchingInput) matchingInput.view = job.view;
    timing.set(job, { submitted: performance.now(), input: matchingInput,
      logisticInput: job.name === 'logisticBifurcation' && job.preview ? logisticInputs?.at(-1) : undefined });
  };
  window.benchDispatch = (job) => { timing.get(job).dispatched = performance.now(); };
  window.benchReady = (job, data) => {
    if (job?.id === data.id) Object.assign(timing.get(job), { ready: performance.now(), compute: data.benchmarkMs });
  };
  window.benchImage = (job) => {
    const times = timing.get(job);
    const previewInput = times?.logisticInput;
    if (measuring && previewInput) {
      const drawn = performance.now();
      // A newer view incorporates preceding input events coalesced by the worker queue.
      while (logisticInputs[0]?.time <= previewInput.time) {
        const input = logisticInputs.shift();
        logisticPreviews[input.kind].push(drawn - input.time);
      }
    }
    if (measuring && job.name === 'rauzy' && times?.ready && job.preview) {
      const sample = { compute: times.compute, paint: performance.now() - times.ready, width: job.width, height: job.height };
      rauzyPaint.push(sample);
    }
    if (zoomMeasuring && job.name === 'dla') {
      const surface = document.querySelector('#classic-view');
      dlaZoom.nativeResolution &&= job.width === surface.width && job.height === surface.height;
      if (times?.ready) {
        dlaZoom.compute.push(times.compute);
        dlaZoom.handoff.push(times.ready - times.dispatched - times.compute);
        dlaZoom.paint.push(performance.now() - times.ready);
      }
      if (times?.input && times.input !== drawnInput) {
        dlaZoom.frame.push(performance.now() - times.input.time);
        drawnInput = times.input;
      }
    }
    if (job.preview) {
      if (!measurePreview || !measuring || !times?.input || times.input === drawnInput) return;
      const drawn = performance.now();
      previews.push({
        total: drawn - times.input.time,
        toSubmit: times.submitted - times.input.time,
        queue: times.dispatched - times.submitted,
        compute: times.compute,
        handoff: times.ready - times.dispatched - times.compute,
        paint: drawn - times.ready,
      });
      previewGaps.push(drawn - (lastPreview ?? firstInput));
      lastPreview = drawn;
      drawnInput = times.input;
      return;
    }
    frames++;
    if (!measuring || !lastInput) return;
    const drawn = performance.now();
    if (times && times.submitted < lastInput) {
      if (measurePreview) staleFullFrames++;
      return;
    }
    if (measurePreview) {
      const view = matchingInput?.view;
      finalViewMatches = Boolean(view && ['x', 'y', 'level', 'phase'].every((key) => job.view[key] === view[key]));
    }
    fullImage = drawn - lastInput;
    if (times) detail = {
      total: fullImage,
      idle: idle ? idle - lastInput : 0,
      toSubmit: times.submitted - (idle ?? lastInput),
      queue: times.dispatched - times.submitted,
      compute: times.compute,
      handoff: times.ready - times.dispatched - times.compute,
      paint: drawn - times.ready,
    };
  };
  window.benchFrames = () => frames;
  window.benchLastInput = () => lastInput;
  window.benchSettled = () => detail ?? null;
  window.startBench = () => {
    measuring = true;
    pending.length = 0;
    lastInput = 0;
    fullImage = undefined;
    idle = detail = undefined;
    recordCopies = 0;
    copyTimes = [];
    previews = [];
    matchingInput = drawnInput = firstInput = lastPreview = finalViewMatches = undefined;
    previewGaps = [];
    staleFullFrames = 0;
    samples = { drag: [], zoom: [] };
    dlaZoom = { input: [], drawWait: [], frame: [], compute: [], handoff: [], paint: [], copy: [], capture: [], nativeResolution: true };
    rauzyPaint = [];
    logisticInputs = [];
    logisticPreviews = { drag: [], zoom: [] };
    zoomMeasuring = false;
  };
  window.endBench = () => {
    measuring = false;
    zoomMeasuring = false;
    return { ...samples, fullImage, recordCopies, copyTimes, previews, previewGaps, finalViewMatches, staleFullFrames, dlaZoom, rauzyPaint, logisticPreviews,
      lastInputPreviewed: Boolean(matchingInput && matchingInput === drawnInput) };
  };
  window.sendBench = async (kind, duration) => {
    zoomMeasuring = profileRaster && kind === 'zoom';
    const surface = document.querySelector('#view');
    const bounds = surface.getBoundingClientRect();
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (kind === 'drag' && pointerId === undefined) throw Error('No pointer capture for the drag');
    const start = performance.now();
    for (let index = 0; index * 33 < duration; index++) {
      const due = start + index * 33;
      await new Promise((done) => setTimeout(done, Math.max(0, due - performance.now())));
      // A timer can fire before its nominal deadline. Compare paints with the actual input time.
      lastInput = performance.now();
      if (profileLogistic && measuring) logisticInputs.push({ kind, time: lastInput });
      fullImage = undefined;
      idle = detail = undefined;
      pending.push({ kind, time: due, dispatched: lastInput });
      if (kind === 'drag') {
        if (measurePreview) {
          matchingInput = { time: performance.now() };
          firstInput ??= matchingInput.time;
        }
        surface.dispatchEvent(new PointerEvent('pointermove', {
          pointerId, buttons: 1, clientX: x + Math.sin(index / 10) * 52,
          clientY: y + Math.cos(index / 12) * 24, bubbles: true,
        }));
      } else {
        if (zoomMeasuring) matchingInput = { time: lastInput };
        surface.dispatchEvent(new WheelEvent('wheel', {
          deltaY: Math.floor(index / 12) % 2 ? wheelDelta : -wheelDelta,
          clientX: x, clientY: y, bubbles: true, cancelable: true,
        }));
      }
    }
  };
}

function connect(socket, exceptions, consoleErrors) {
  const pending = new Map();
  let nextId = 0;
  socket.addEventListener('close', () => {
    for (const { reject } of pending.values()) reject(new Error('Chrome disconnected'));
    pending.clear();
  });
  socket.addEventListener('message', ({ data }) => {
    const reply = JSON.parse(data);
    if (reply.method === 'Runtime.exceptionThrown') {
      exceptions.push(reply.params.exceptionDetails.exception?.description ?? reply.params.exceptionDetails.text);
    }
    if (reply.method === 'Runtime.consoleAPICalled' && reply.params.type === 'error') {
      consoleErrors.push(reply.params.args.map(({ description, value }) => description ?? value).join(' '));
    }
    if (!reply.id) return;
    const { resolve, reject } = pending.get(reply.id);
    pending.delete(reply.id);
    if (reply.error) reject(new Error(reply.error.message));
    else resolve(reply.result);
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) return reject(new Error('Chrome disconnected'));
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

const roundMs = (value) => +value.toFixed(1);
const p95 = (samples) => samples.length
  ? roundMs(samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1]) : null;

function mandelbrotHash(location) {
  const unit = 3n << 48n;
  const camera = location === 'spiral'
    ? { x: BigInt(Math.round(-0.74331 * Number(unit))) << 10n, y: BigInt(Math.round(0.13118 * Number(unit))) << 10n, level: 10, phase: 0.5 }
    : { x: 0n, y: unit << 40n, level: 40, phase: 0 };
  return `#view=1&diagram=mandelbrot&palette=0&x=${camera.x}&y=${camera.y}&level=${camera.level}&phase=${camera.phase}`;
}

async function verifyPlayback(pattern = false) {
  const video = document.createElement('video');
  video.muted = true;
  video.style.cssText = 'position:fixed;top:0;left:0;width:96px;height:64px;pointer-events:none';
  document.body.append(video);
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 64;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const snapshot = (source) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const difference = (first, second) => first.reduce((sum, value, index) =>
    sum + Math.abs(value - second[index]), 0) / first.length;
  const expected = snapshot(document.querySelector(pattern ? '#view' : '#classic-view'));
  const on = (event) => new Promise((resolve) => video.addEventListener(event, resolve, { once: true }));
  const load = on('loadeddata');
  video.src = document.querySelector('#recording-download').href;
  let timeout;
  let callback;
  let callbacks = 0;
  const frames = [];
  function sampleFrame(_, { mediaTime }) {
    callbacks++;
    const pixels = snapshot(video);
    if (pixels[3] === 255) frames.push({ mediaTime, pixels });
    callback = video.requestVideoFrameCallback(sampleFrame);
  }
  try {
    return await Promise.race([new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error('Saved video did not play to completion')), 12000);
      video.onerror = () => reject(Error(`Saved video could not be decoded: ${video.error?.message}`));
    }), (async () => {
      await load;
      const ended = on('ended');
      callback = video.requestVideoFrameCallback(sampleFrame);
      await video.play();
      await ended;
      const seconds = video.currentTime;
      // MediaRecorder WebM can lack seek metadata. Inspect frames during sequential playback.
      if (frames.length < 2) {
        throw Error(`Saved video presented only ${frames.length} readable frames in ${seconds}s (${callbacks} callbacks, ${video.getVideoPlaybackQuality().totalVideoFrames} video frames)`);
      }
      const { width, height } = window.benchRecordingSize;
      if (video.videoWidth !== width || video.videoHeight !== height) {
        throw Error(`Saved video is ${video.videoWidth}×${video.videoHeight}, expected ${width}×${height}`);
      }
      const earlier = (frames.find(({ mediaTime }) => mediaTime >= seconds * 0.25) ?? frames[0]).pixels;
      const last = frames.at(-1).pixels;
      const frameIntervals = frames.slice(1)
        .map(({ mediaTime }, index) => mediaTime - frames[index].mediaTime)
        .filter((interval) => interval > 0).sort((a, b) => a - b);
      return { seconds, width: video.videoWidth, height: video.videoHeight,
        decodedFrames: video.getVideoPlaybackQuality().totalVideoFrames,
        medianFps: frameIntervals.length ? 1 / frameIntervals[Math.floor(frameIntervals.length / 2)] : 0,
        motion: difference(earlier, last), finalError: difference(expected, last), earlierError: difference(expected, earlier) };
    })()]);
  } finally {
    clearTimeout(timeout);
    if (callback !== undefined) video.cancelVideoFrameCallback(callback);
    video.remove();
    video.removeAttribute('src');
    video.load();
  }
}

// Record when the page first paints and when the explorer accepts input.
function installLoadObserver() {
  const times = window.loadTimes = {};
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === 'first-contentful-paint') times.paint = entry.startTime;
    }
  }).observe({ type: 'paint', buffered: true });
  addEventListener('DOMContentLoaded', () => { times.domContentLoaded = performance.now(); });
  const check = () => {
    if (!document.querySelector('[data-action=in]:enabled')) return requestAnimationFrame(check);
    times.ready = performance.now();
    times.requests = performance.getEntriesByType('resource').length + 1;
  };
  requestAnimationFrame(check);
}

async function stopChrome(chrome) {
  if (!chrome?.pid || chrome.exitCode !== null || chrome.signalCode !== null) return;
  const stopped = once(chrome, 'exit');
  chrome.kill();
  await Promise.race([stopped, sleep(5000, undefined, { ref: false })]);
}

async function startChrome(profile) {
  const failures = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const chromeProfile = await mkdtemp(join(profile, 'chrome-'));
    const chrome = spawn(options.chrome, [
      '--headless=new', '--no-first-run', '--disable-extensions', '--remote-debugging-port=0',
      `--user-data-dir=${chromeProfile}`, '--enable-unsafe-swiftshader',
      ...(options['software-gl'] ? ['--use-gl=angle', '--use-angle=swiftshader'] : []), 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let startupError;
    let stderr = '';
    chrome.on('error', (error) => { startupError = error; });
    chrome.stderr.setEncoding('utf8');
    chrome.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });

    const portFile = join(chromeProfile, 'DevToolsActivePort');
    const deadline = performance.now() + 30000;
    let reason = 'DevTools did not respond within 30 seconds';
    while (performance.now() < deadline) {
      if (startupError) {
        reason = startupError.message;
        break;
      }
      if (chrome.exitCode !== null || chrome.signalCode !== null) {
        reason = `Chrome exited (${chrome.signalCode ?? chrome.exitCode})`;
        break;
      }
      const port = await readFile(portFile, 'utf8').then((file) => file.split('\n')[0].trim(), () => '');
      if (/^\d+$/.test(port)) {
        const debugging = `http://127.0.0.1:${port}`;
        const page = await fetch(`${debugging}/json/list`, { signal: AbortSignal.timeout(1000) })
          .then(async (response) => (await response.json()).find(({ type }) => type === 'page'))
          .catch(() => undefined);
        if (page?.webSocketDebuggerUrl) return { chrome, debugging, page };
      }
      await sleep(100);
    }

    await stopChrome(chrome);
    const failure = `Attempt ${attempt}: ${reason}${stderr.trim() ? `\n${stderr.trim()}` : ''}`;
    failures.push(failure);
    if (!chrome.pid) break;
    if (attempt === 1) console.warn(`${failure}\nRetrying Chrome with a fresh profile.`);
  }
  throw Error(`Chrome did not start its debugging endpoint:\n${failures.join('\n')}`);
}

const profilePrefix = 'fractal-benchmark-';
const tempDirectory = await realpath(tmpdir());
const profile = await mkdtemp(join(tempDirectory, profilePrefix));
await new Promise((done) => server.listen(0, '127.0.0.1', done));
let url = `http://127.0.0.1:${server.address().port}${pagesPath}`;
let chrome;
let socket;
try {
  if (options.standalone && options.load) {
    // Measure the distributed file itself, without benchmark hooks.
    url = new URL('fractal-explorer.html', root).href;
  } else if (options.standalone) {
    const { buildStandalone } = await import('./build-standalone.mjs');
    const page = join(profile, 'fractal-explorer.html');
    await writeFile(page, await buildStandalone({ transformSource: instrumentSource }));
    url = pathToFileURL(page).href;
  }
  const session = await startChrome(profile);
  chrome = session.chrome;
  const { debugging, page } = session;
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const exceptions = [];
  const consoleErrors = [];
  const cdp = connect(socket, exceptions, consoleErrors);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  if (options.standalone) {
    await cdp('Network.enable');
    await cdp('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
  }
  await cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: `(${installInputRecorder.toString()})(${options.record}, ${options.preview}, ${wheelDelta}, ${profileRaster}, ${profileLogistic})`,
  });
  if (options.load) {
    await cdp('Network.enable');
    await cdp('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${installLoadObserver.toString()})()` });
  }
  const chromeInfo = await (await fetch(`${debugging}/json/version`)).json();
  console.log(chromeInfo.Browser);

  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  async function waitFor(expression) {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await evaluate(expression)) return;
      await sleep(75);
    }
    const state = await evaluate(`({
      diagram: document.querySelector('[data-diagram][aria-pressed="true"]')?.dataset.diagram,
      message: document.querySelector('#message:not([hidden]) #message-text')?.textContent,
      frames: window.exhibitFrames,
    })`);
    const diagnostics = [...exceptions, ...consoleErrors].join('\n');
    throw Error(`Page did not become ready (${expression}): ${JSON.stringify(state)}\n${diagnostics}`);
  }

  async function drive(kind) {
    if (kind === 'zoom') return evaluate(`sendBench("zoom", ${duration})`);
    const point = await evaluate(`(() => {
      const { x, y, width, height } = document.querySelector("#view").getBoundingClientRect();
      return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
    })()`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
    try {
      await evaluate(`sendBench("drag", ${duration})`);
    } finally {
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', buttons: 0, clickCount: 1 });
    }
  }

  async function resetMandelbrot(location) {
    const before = await evaluate('benchFrames()');
    await evaluate(`history.replaceState(null, '', location.href.split('#')[0]); window.location.hash = ${JSON.stringify(mandelbrotHash(location))};`);
    await waitFor(`benchFrames() > ${before}`);
  }

  async function startRecording() {
    await waitFor('Boolean(document.querySelector("[data-action=record]:enabled"))');
    const oldDownload = await evaluate('document.querySelector("#recording-download").href');
    await evaluate('document.querySelector("[data-action=record]").click()');
    await waitFor('document.querySelector("[data-action=record]").classList.contains("recording")');
    return oldDownload;
  }

  async function stopRecording(oldDownload) {
    await evaluate('document.querySelector("[data-action=record]").click()');
    await waitFor(`document.querySelector("#recording-download").href !== ${JSON.stringify(oldDownload)} ||
      /ありません|できません/.test(document.querySelector('#recording-status').textContent)`);
    const status = await evaluate('document.querySelector("#recording-status").textContent');
    assert.equal(status, '', status);
  }

  const viewports = viewportNames.map((name) => [name, ...viewportSizes[name], inputDpr]);
  for (const [viewport, width, height, deviceScaleFactor] of viewports) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, mobile: viewport === 'mobile', deviceScaleFactor });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await cdp('Page.navigate', { url });
    await waitFor('Boolean(document.querySelector("[data-action=in]:enabled"))');
    if (options.load) {
      const samples = [];
      for (let run = 0; run < runs; run++) {
        await cdp('Page.navigate', { url: 'about:blank' });
        await waitFor('location.href === "about:blank"');
        await cdp('Page.navigate', { url });
        await waitFor('window.loadTimes?.ready !== undefined && window.loadTimes?.paint !== undefined');
        samples.push(await evaluate('window.loadTimes'));
      }
      const median = (key) => {
        const ordered = samples.map((sample) => sample[key]).sort((a, b) => a - b);
        return roundMs((ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2);
      };
      console.log(JSON.stringify({
        viewport, dpr: deviceScaleFactor, standalone: options.standalone, runs,
        median: Object.fromEntries(Object.keys(samples[0]).map((key) => [key, median(key)])),
      }));
      continue;
    }
    if (options.exhibits) {
      await runExhibitSmoke({ cdp, evaluate, waitFor, drive, startRecording, stopRecording, verifyPlayback,
        diagrams, viewport, duration, recording: options.record, standalone: options.standalone, highlight: options.highlight });
      continue;
    }
    if (options.preview) {
      for (const location of ['spiral', 'deep']) {
        const samples = [];
        const playback = [];
        for (let run = 0; run < runs; run++) {
          await resetMandelbrot(location);
          const oldDownload = options.record ? await startRecording() : null;
          const recordingStart = performance.now();
          await evaluate('startBench()');
          await drive('drag');
          if (options.restart) {
            await sleep(85);
            await drive('drag');
          }
          await waitFor('Boolean(benchSettled())');
          const sample = await evaluate('endBench()');
          if (options.playback) await sleep(380);
          const recordedSeconds = (performance.now() - recordingStart) / 1000;
          if (options.record) await stopRecording(oldDownload);
          if (options.playback) {
            const result = await evaluate(`(${verifyPlayback.toString()})()`);
            assert(Math.abs(result.seconds - recordedSeconds) <= 0.5, `Unexpected video duration: ${JSON.stringify(result)}`);
            assert(result.motion > 0.15 && result.finalError < result.earlierError && result.finalError <= 8,
              `Unexpected video content: ${JSON.stringify(result)}`);
            playback.push(Object.fromEntries(Object.entries(result).map(([key, value]) => [key, +value.toFixed(3)])));
          }
          assert(sample.finalViewMatches, 'Final full frame does not match the last drag view');
          assert.equal(sample.staleFullFrames, 0, 'A full frame from before the latest input was displayed');
          assert.equal(sample.drag.length, Math.ceil(duration / 33) * (options.restart ? 2 : 1), 'Unexpected drag sample count');
          assert(sample.previews.every((frame) => Object.values(frame).every(Number.isFinite)), 'Incomplete preview timing');
          samples.push(sample);
        }
        const previews = samples.flatMap((sample) => sample.previews);
        const gaps = samples.flatMap((sample) => sample.previewGaps);
        const copies = samples.flatMap((sample) => sample.copyTimes);
        assert(previews.length, 'No matched preview frames');
        console.log(JSON.stringify({
          viewport, dpr: deviceScaleFactor, recording: options.record, location, runs, restart: options.restart,
          inputP95: p95(samples.flatMap((sample) => sample.drag)),
          previewP95: Object.fromEntries(Object.keys(previews[0]).map((key) => [key, p95(previews.map((frame) => frame[key]))])),
          gapP95: p95(gaps), gapMax: roundMs(Math.max(...gaps)),
          inputs: samples.reduce((count, sample) => count + sample.drag.length, 0),
          matchedPreviews: previews.length,
          lastInputPreviewed: samples.filter((sample) => sample.lastInputPreviewed).length,
          fullImageP95: p95(samples.map((sample) => sample.fullImage)),
          ...(options.record && { recordCopies: copies.length, copyP95: p95(copies) }),
          ...(options.playback && { playback }),
        }));
      }
      continue;
    }
    if (options.settle) {
      for (const location of ['spiral', 'deep']) {
        for (const kind of ['drag', 'zoom']) {
          const samples = [];
          for (let run = 0; run < runs; run++) {
            await resetMandelbrot(location);
            await evaluate('startBench()');
            await drive(kind);
            await waitFor('Boolean(benchSettled())');
            const sample = await evaluate('benchSettled()');
            assert(Object.values(sample).every(Number.isFinite), 'Incomplete worker timing');
            samples.push(sample);
            await evaluate('endBench()');
          }
          const median = (key) => {
            const ordered = samples.map((sample) => sample[key]).sort((a, b) => a - b);
            const first = ordered[Math.floor((ordered.length - 1) / 2)];
            const second = ordered[Math.floor(ordered.length / 2)];
            return +((first + second) / 2).toFixed(1);
          };
          console.log(JSON.stringify({
            viewport, dpr: deviceScaleFactor, location, kind, runs,
            median: Object.fromEntries(Object.keys(samples[0]).map((key) => [key, median(key)])),
            range: [Math.min(...samples.map((sample) => sample.total)), Math.max(...samples.map((sample) => sample.total))].map(Math.round),
          }));
        }
      }
      continue;
    }
    for (const diagram of diagrams) {
      await evaluate(`(() => {
        document.querySelector("#diagram-picker").open = true;
        document.querySelector("[data-diagram=${diagram}]").click();
      })()`);
      await waitFor(`document.querySelector("[data-diagram=${diagram}]").getAttribute("aria-pressed") === "true" && Boolean(document.querySelector("[data-action=in]:enabled"))`);
      await evaluate('document.querySelector("[data-highlight]").click()');
      await sleep(diagram === 'mandelbrot' ? 900 : 160);

      const oldDownload = options.record ? await startRecording() : null;
      await evaluate('startBench()');
      await drive('drag');
      await drive('zoom');
      await sleep(diagram === 'mandelbrot' ? 1800 : 80);
      const { drag, zoom, fullImage, recordCopies } = await evaluate('endBench()');
      if (options.record) await stopRecording(oldDownload);
      assert.equal(drag.length, Math.ceil(duration / 33), `${diagram} drag sample count`);
      assert.equal(zoom.length, Math.ceil(duration / 33), `${diagram} zoom sample count`);
      console.log(JSON.stringify({
        viewport, dpr: deviceScaleFactor, recording: options.record, diagram, dragP95: p95(drag), zoomP95: p95(zoom),
        fullImage: fullImage === undefined ? null : Math.round(fullImage), samples: zoom.length,
        ...(options.record && { recordCopies }),
      }));
    }
  }
  // The WebGL fallback check below reports the missing context as an error on purpose.
  assert.deepEqual(consoleErrors, []);
  if (options.exhibits && diagrams.some(isSolidExhibit)) {
    await verifySolidFallback({ cdp, evaluate, waitFor, url, diagrams });
  }
  assert.deepEqual(exceptions, []);
} finally {
  socket?.close();
  await stopChrome(chrome);
  server.closeAllConnections();
  server.close();
  const resolvedProfile = await realpath(profile);
  if (dirname(resolvedProfile) === tempDirectory && basename(resolvedProfile).startsWith(profilePrefix)) {
    await rm(resolvedProfile, { recursive: true, maxRetries: 5, retryDelay: 100 });
  }
}
