// Measures in Chrome how fast the page is.
//
//   node scripts/measure.mjs load [--runs 9] [--latency 40] [--form phone] [--standalone]
//     paint     the first contentful paint, in ms from the start of the navigation
//     picture   the first picture of the exhibit is on the stage
//     settled   that picture is finished
//     files     how many files the page has asked for until then, and their size
//   node scripts/measure.mjs input [exhibit …] [--seconds 2] [--form phone]
//     drag      from an event of the pointer to the end of the drawing that it leads to
//     zoom      the same for the wheel
//     frames    the time between two frames meanwhile
//     settled   from the last event to the finished picture
//
// Both take --chrome <path>, --software-gl, and --root <directory> to measure another
// checkout, for example one made by "git worktree add ../before v1.7.0". Do not run anything
// else meanwhile, and compare only numbers from the same computer and the same hour.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { openChrome } from './lib/chrome.mjs';
import { use } from './lib/page.mjs';
import { root, startServer } from './lib/server.mjs';

const { values: options, positionals: [what = 'input', ...exhibits] } = parseArgs({
  allowPositionals: true,
  options: {
    chrome: { type: 'string' }, 'software-gl': { type: 'boolean' }, root: { type: 'string', default: root }, standalone: { type: 'boolean' },
    form: { type: 'string', default: 'desktop' }, runs: { type: 'string', default: '9' }, latency: { type: 'string', default: '0' }, seconds: { type: 'string', default: '2' },
  },
});
assert(['load', 'input'].includes(what), 'Measure either "load" or "input"');
assert(exhibits.every((name) => diagrams[name]), `Unknown exhibit. There are: ${Object.keys(diagrams).join(' ')}`);

const at = (values, share) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))];
const ms = (value) => value === undefined ? '–' : value < 10 ? value.toFixed(1) : String(Math.round(value));
const row = (cells, widths) => console.log(cells.map((cell, index) => index ? String(cell).padStart(widths[index]) : String(cell).padEnd(widths[index])).join('  '));

const server = await startServer(options.root);
const chrome = await openChrome({ executable: options.chrome, softwareGl: options['software-gl'] });
const page = use(chrome, server.url + (options.standalone ? 'fractal-explorer.html' : ''));
await page.setForm(options.form);

// Runs before the scripts of the page and notes the times of its first picture.
function watchLoad() {
  const times = window.loadTimes = {};
  new PerformanceObserver((list) => {
    for (const { name, startTime } of list.getEntries()) if (name === 'first-contentful-paint') times.paint = startTime;
  }).observe({ type: 'paint', buffered: true });
  const watch = () => {
    const stage = document.querySelector('#stage');
    if (!stage) return requestAnimationFrame(watch);
    const note = () => {
      const { state } = stage.dataset;
      if (state === 'drawing' || state === 'settled') times.picture ??= performance.now();
      if (state === 'settled') times.settled ??= performance.now();
    };
    new MutationObserver(note).observe(stage, { attributeFilter: ['data-state'] });
    return note();
  };
  watch();
}

// Runs in the page: sends events at the pace of a pointer and times the drawings.
async function sendInput(kind, duration) {
  const surface = document.querySelector('#view'), stage = document.querySelector('#stage');
  const { x, y, width, height } = surface.getBoundingClientRect();
  const center = { clientX: x + width / 2, clientY: y + height / 2 };
  const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });
  const drawings = [], frames = [];
  let running = true;
  (async () => {
    for (let last = await nextFrame(); running;) {
      const now = await nextFrame();
      frames.push(now - last);
      last = now;
    }
  })();
  const pointer = (type, place, buttons) => surface.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons, ...place,
  }));
  // Events made by a script have no pointer that could be captured.
  surface.setPointerCapture = surface.releasePointerCapture = () => {};
  if (kind === 'drag') pointer('pointerdown', center, 1);
  const start = performance.now();
  for (let step = 0; step * 16 < duration; step++) {
    await new Promise((resolve) => { setTimeout(resolve, start + step * 16 - performance.now()); });
    const sent = performance.now();
    if (kind === 'drag') pointer('pointermove', { clientX: center.clientX + 120 * Math.sin(step / 25), clientY: center.clientY + 60 * Math.sin(step / 17) }, 1);
    else surface.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: step % 100 < 50 ? -40 : 40, ...center }));
    // This runs after the drawing that the event has asked for, in the same frame.
    requestAnimationFrame(() => drawings.push(performance.now() - sent));
  }
  if (kind === 'drag') pointer('pointerup', center, 0);
  running = false;
  const last = performance.now();
  await nextFrame();
  await nextFrame();
  while (stage.dataset.state !== 'settled' && performance.now() - last < 20000) await new Promise((resolve) => { setTimeout(resolve, 5); });
  return { drawings, frames, settled: performance.now() - last };
}

try {
  if (what === 'load') {
    await chrome.cdp('Network.enable');
    await chrome.cdp('Network.setCacheDisabled', { cacheDisabled: true });
    await chrome.cdp('Network.emulateNetworkConditions', { offline: false, latency: Number(options.latency), downloadThroughput: options.latency > 0 ? 50e6 / 8 : -1, uploadThroughput: -1 });
    await chrome.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${watchLoad})()` });
    let files = 0, bytes = 0;
    chrome.listeners.add((method, { encodedDataLength }) => {
      if (method === 'Network.loadingFinished') { files++; bytes += encodedDataLength; }
    });
    const runs = [];
    for (let run = 0; run < Number(options.runs); run++) {
      files = bytes = 0;
      await page.open();
      runs.push({ ...await chrome.evaluate(() => window.loadTimes), files, bytes: bytes / 1024 });
    }
    const widths = [8, 8, 8, 8];
    row(['', 'best', 'median', 'worst'], widths);
    for (const key of ['paint', 'picture', 'settled', 'files', 'bytes']) {
      const values = runs.map((run) => run[key]).filter((value) => value !== undefined);
      row([key === 'bytes' ? 'KB' : key, ms(at(values, 0)), ms(at(values, 0.5)), ms(at(values, 1))], widths);
    }
  } else {
    await page.open();
    await page.evaluate(() => localStorage.setItem('fractal-explorer:hints', '["flat","solid"]'));
    const widths = [18, 12, 12, 12, 9, 9];
    row(['p50 / p95 in ms', 'drag', 'zoom', 'frames', 'settled', ''], widths);
    for (const name of exhibits.length ? exhibits : Object.keys(diagrams)) {
      await page.pick(name);
      const duration = 1000 * Number(options.seconds) / 2;
      const drag = await page.evaluate(sendInput, 'drag', duration), zoom = await page.evaluate(sendInput, 'zoom', duration);
      const pair = (values) => `${ms(at(values, 0.5))} / ${ms(at(values, 0.95))}`;
      const late = [drag, zoom].some(({ drawings }) => at(drawings, 0.95) > 32);
      row([name, pair(drag.drawings), pair(zoom.drawings), pair([...drag.frames, ...zoom.frames]), ms(Math.max(drag.settled, zoom.settled)), late ? 'late' : ''], widths);
    }
  }
  const problems = chrome.problems.filter((text) => !/GPU stall|Automatic fallback/.test(text));
  if (problems.length) console.log(problems.slice(0, 5).join('\n'));
} finally {
  await chrome.close();
  server.close();
}
