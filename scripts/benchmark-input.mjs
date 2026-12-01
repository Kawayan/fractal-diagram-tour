import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({
  options: {
    chrome: { type: 'string', default: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
    ref: { type: 'string' },
    diagram: { type: 'string', multiple: true },
    seconds: { type: 'string', default: '5' },
  },
});
const root = new URL('../', import.meta.url);
const names = ['bloom', 'rosette', 'labyrinth', 'ripples', 'koch', 'triangle', 'carpet', 'mandelbrot'];
const diagrams = options.diagram ?? names;
assert(diagrams.every((name) => names.includes(name)), 'Unknown diagram');
const duration = Number(options.seconds) * 1000;
assert(Number.isFinite(duration) && duration > 0, 'Expected a positive number of seconds per gesture');

const hooks = {
  'explorer.js': ['    const zoomLevel = isPattern()', '    globalThis.benchDraw?.();'],
  'classic-renderer.js': ['    if (job.width === canvas.width', '    globalThis.benchImage?.(job.preview);'],
};
const files = new Map();
async function source(path) {
  if (!files.has(path)) {
    const text = options.ref
      ? execFileSync('git', ['show', `${options.ref}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 4000000 })
      : await readFile(new URL(path, root), 'utf8');
    const hook = hooks[path];
    if (hook) assert(text.includes(hook[0]), `Benchmark hook missing in ${path}`);
    files.set(path, hook ? text.replace(hook[0], `${hook[1]}\n${hook[0]}`) : text);
  }
  return files.get(path);
}

const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/favicon.ico') return response.writeHead(204).end();
  if (!/^\/(?:vendor\/three\.[\w.]+\.js|[a-z-]+\.js)?$/.test(path)) return response.writeHead(404).end();
  try {
    const body = await source(path === '/' ? 'index.html' : path.slice(1));
    response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : 'text/javascript' });
    response.end(body);
  } catch (error) {
    console.error(error.message);
    response.writeHead(500).end();
  }
});

function installInputRecorder() {
  const pending = [];
  let lastInput = 0;
  let measuring = false;
  let fullImage;
  let samples;
  let pointerId;
  document.addEventListener('pointerdown', (event) => { pointerId = event.pointerId; }, true);
  window.benchDraw = () => {
    if (!measuring) return;
    const now = performance.now();
    for (const { kind, time } of pending.splice(0)) samples[kind].push(now - time);
  };
  window.benchImage = (preview) => {
    if (measuring && !preview && lastInput) fullImage = performance.now() - lastInput;
  };
  window.startBench = () => {
    measuring = true;
    fullImage = undefined;
    samples = { drag: [], zoom: [] };
  };
  window.endBench = () => {
    measuring = false;
    return { ...samples, fullImage };
  };
  window.sendBench = async (kind, duration) => {
    const surface = document.querySelector('#view');
    const bounds = surface.getBoundingClientRect();
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (kind === 'drag' && pointerId === undefined) throw Error('No pointer capture for the drag');
    const start = performance.now();
    for (let index = 0; index * 33 < duration; index++) {
      const due = start + index * 33;
      await new Promise((done) => setTimeout(done, Math.max(0, due - performance.now())));
      lastInput = due;
      fullImage = undefined;
      pending.push({ kind, time: due });
      if (kind === 'drag') {
        surface.dispatchEvent(new PointerEvent('pointermove', {
          pointerId, buttons: 1, clientX: x + Math.sin(index / 10) * 52,
          clientY: y + Math.cos(index / 12) * 24, bubbles: true,
        }));
      } else {
        surface.dispatchEvent(new WheelEvent('wheel', {
          deltaY: Math.floor(index / 12) % 2 ? 74 : -74,
          clientX: x, clientY: y, bubbles: true, cancelable: true,
        }));
      }
    }
  };
}

function connect(socket, exceptions) {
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

const p95 = (samples) => +samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1].toFixed(1);
const profilePrefix = 'fractal-benchmark-';
const tempDirectory = await realpath(tmpdir());
const profile = await mkdtemp(join(tempDirectory, profilePrefix));
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/`;
const chrome = spawn(options.chrome, [
  '--headless=new', '--no-first-run', '--disable-extensions', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, '--enable-unsafe-swiftshader', 'about:blank',
], { stdio: 'ignore', windowsHide: true });
let startupError;
chrome.on('error', (error) => { startupError = error; });
let socket;
try {
  const portFile = join(profile, 'DevToolsActivePort');
  let port;
  for (let attempt = 0; attempt < 80 && !port; attempt++) {
    if (startupError) throw startupError;
    port = await readFile(portFile, 'utf8').then((file) => file.split('\n')[0], () => undefined);
    if (!port) await sleep(100);
  }
  assert(port, 'Chrome did not start its debugging endpoint');
  const debugging = `http://127.0.0.1:${port}`;
  const pages = await (await fetch(`${debugging}/json/list`)).json();
  socket = new WebSocket(pages.find(({ type }) => type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const exceptions = [];
  const cdp = connect(socket, exceptions);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${installInputRecorder.toString()})()` });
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
    throw Error(`Page did not become ready: ${exceptions.join('\n')}`);
  }

  for (const [viewport, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, mobile: viewport === 'mobile', deviceScaleFactor: 1 });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await cdp('Page.navigate', { url });
    await waitFor('Boolean(document.querySelector("[data-action=in]:enabled"))');
    for (const diagram of diagrams) {
      await evaluate(`(() => {
        document.querySelector("#diagram-picker").open = true;
        document.querySelector("[data-diagram=${diagram}]").click();
      })()`);
      await waitFor(`document.querySelector("[data-diagram=${diagram}]").getAttribute("aria-pressed") === "true" && Boolean(document.querySelector("[data-action=in]:enabled"))`);
      await evaluate('document.querySelector("[data-highlight]").click()');
      await sleep(diagram === 'mandelbrot' ? 900 : 160);

      const point = await evaluate(`(() => {
        const { x, y, width, height } = document.querySelector("#view").getBoundingClientRect();
        return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
      })()`);
      await evaluate('startBench()');
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
      await evaluate(`sendBench("drag", ${duration})`);
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', buttons: 0, clickCount: 1 });
      await evaluate(`sendBench("zoom", ${duration})`);
      await sleep(diagram === 'mandelbrot' ? 1800 : 80);
      const { drag, zoom, fullImage } = await evaluate('endBench()');
      assert.equal(drag.length, Math.ceil(duration / 33), `${diagram} drag sample count`);
      assert.equal(zoom.length, Math.ceil(duration / 33), `${diagram} zoom sample count`);
      console.log(JSON.stringify({
        viewport, diagram, dragP95: p95(drag), zoomP95: p95(zoom),
        fullImage: fullImage === undefined ? null : Math.round(fullImage), samples: zoom.length,
      }));
    }
  }
  assert.deepEqual(exceptions, []);
} finally {
  socket?.close();
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const stopped = once(chrome, 'close');
    chrome.kill();
    await Promise.race([stopped, sleep(1000, undefined, { ref: false })]);
  }
  server.closeAllConnections();
  server.close();
  const resolvedProfile = await realpath(profile);
  if (dirname(resolvedProfile) === tempDirectory && basename(resolvedProfile).startsWith(profilePrefix)) {
    await rm(resolvedProfile, { recursive: true, maxRetries: 5, retryDelay: 100 });
  }
}
