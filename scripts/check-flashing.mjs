// Counts how often large parts of the picture flash while an exhibit zooms or turns by itself.
// More than three flashes in a second can cause seizures (WCAG 2.3.1).
//
//   node scripts/check-flashing.mjs [exhibit[:option=value,…] …] [--speed 1,10] [--palette 6] [--jobs 2] [--chrome <path>]
//
// The picture is reduced to cells of 8 × 8 CSS pixels in linear light. A block of 341 × 256
// pixels, which stands for 10° of the field of view, flashes when the share of its cells that
// brighten by a tenth, minus the share that darken, reaches a quarter within 50 ms, and the
// opposite follows. So a bright edge that only moves through a block does not count. Give the
// computer nothing else to do meanwhile: a slow picture jumps, and jumps look like flashes.
import { parseArgs } from 'node:util';
import { diagrams, initialClassicView, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { encodeSharedView } from '../src/view/shared-view.js';
import { openChrome } from './lib/chrome.mjs';
import { use } from './lib/page.mjs';
import { startServer } from './lib/server.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    chrome: { type: 'string' }, speed: { type: 'string', default: '1,10' }, palette: { type: 'string', default: 'auto' },
    jobs: { type: 'string', default: '2' }, seconds: { type: 'string', default: '2.4' },
  },
});
const speeds = options.speed.split(',').map(Number);
const allowed = 3;

// Runs before the scripts of the page: looks at the picture after every frame.
function installSampler() {
  const cell = 8;
  const request = window.requestAnimationFrame.bind(window);
  let record;
  window.requestAnimationFrame = (callback) => request((time) => {
    callback(time);
    if (record && record.times.at(-1) !== time) record.sample(time);
  });
  window.startSampling = () => {
    const stage = document.querySelector('#stage');
    const width = stage.clientWidth, height = stage.clientHeight;
    const columns = Math.floor(width / cell), rows = Math.floor(height / cell);
    const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
    const linear = Float32Array.from({ length: 256 }, (_, byte) => {
      const value = byte / 255;
      return (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) / cell ** 2;
    });
    record = { columns, rows, frames: [], times: [], sample(time) {
      const source = ['#classic-view', '#pattern-view'].map((selector) => document.querySelector(selector)).find(({ hidden }) => !hidden);
      context.drawImage(source, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      const lights = new Float32Array(columns * rows);
      for (let y = 0; y < rows * cell; y++) {
        const row = Math.floor(y / cell) * columns;
        for (let x = 0, at = 4 * y * width; x < columns * cell; x++, at += 4) {
          lights[row + (x >> 3)] += 0.2126 * linear[data[at]] + 0.7152 * linear[data[at + 1]] + 0.0722 * linear[data[at + 2]];
        }
      }
      record.frames.push(lights);
      record.times.push(time);
    } };
  };
  window.countFlashes = () => {
    const { columns, rows, frames, times } = record;
    record = undefined;
    const count = columns * rows;
    // Every change of a cell by a tenth or more from its last extreme, unless both are bright.
    const changes = frames.map(() => []);
    for (let index = 0; index < count; index++) {
      let low = frames[0][index], high = low, direction = 0;
      for (let frame = 1; frame < frames.length; frame++) {
        const light = frames[frame][index];
        if (direction >= 0) {
          high = Math.max(high, light);
          if (high - light >= 0.1 && light < 0.8) {
            changes[frame].push([index, -1]);
            direction = -1;
            low = light;
            continue;
          }
        }
        if (direction <= 0) {
          low = Math.min(low, light);
          if (light - low >= 0.1 && low < 0.8) {
            changes[frame].push([index, 1]);
            direction = 1;
            high = light;
          }
        }
      }
    }
    const width = Math.min(columns, 43), height = Math.min(rows, 32);
    const blocks = [];
    for (let y = 0; y + height <= rows; y += 6) for (let x = 0; x + width <= columns; x += 6) blocks.push({ x, y, state: 0, turns: [] });
    const last = new Float64Array(count).fill(-Infinity), sign = new Int8Array(count);
    for (const [frame, time] of times.entries()) {
      for (const [index, direction] of changes[frame]) {
        last[index] = time;
        sign[index] = direction;
      }
      for (const block of blocks) {
        let net = 0;
        for (let y = block.y; y < block.y + height; y++) {
          for (let x = block.x; x < block.x + width; x++) if (time - last[y * columns + x] < 50) net += sign[y * columns + x];
        }
        const share = net / (width * height), state = share >= 0.25 ? 1 : share <= -0.25 ? -1 : 0;
        if (state && state !== block.state) {
          block.state = state;
          block.turns.push(time);
        }
      }
    }
    // A flash is a pair of opposite changes.
    const most = Math.max(...blocks.map(({ turns }) => Math.max(0, ...turns.map((from) => turns.filter((time) => time >= from && time < from + 1000).length)))) / 2;
    return { flashes: most, frames: frames.length, framesPerSecond: Math.round(1000 * (frames.length - 1) / (times.at(-1) - times[0])) };
  };
}

const server = await startServer();
const queue = positionals.length ? [...positionals] : Object.keys(diagrams);
const wide = Math.max(...queue.map((name) => name.length));
const over = [], problems = [];

async function work() {
  const chrome = await openChrome({ executable: options.chrome });
  await chrome.setForm('desktop');
  await chrome.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${installSampler})()` });
  const page = use(chrome, server.url);
  await page.open();
  await page.evaluate(() => localStorage.setItem('fractal-explorer:hints', '["flat","solid"]'));
  await page.evaluate((palette) => document.querySelector(`[data-palette="${palette}"] input`).click(), options.palette);
  while (queue.length) {
    const entry = queue.shift(), [name, settings] = entry.split(':'), results = [];
    if (settings) {
      const chosen = { ...initialExhibitOptions(name), ...Object.fromEntries(settings.split(',').map((each) => each.split('=')).map(([key, value]) => [key, Number(value)])) };
      const palette = options.palette === 'auto' ? diagrams[name].palette ?? 6 : Number(options.palette);
      await page.evaluate((hash) => { location.hash = hash; }, encodeSharedView(name, palette, initialClassicView(name, chosen), chosen));
      await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams[name].label)}`);
      await page.sleep(300);
      await page.settled();
    } else await page.pick(name);
    for (const speed of speeds) {
      await page.evaluate(() => document.querySelector('.motion [data-action="reset"]').click());
      await page.sleep(1300);
      await page.settled();
      await page.evaluate((speed) => {
        const input = document.querySelector('#auto-speed');
        input.value = String(Math.log10(speed));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        window.startSampling();
        document.querySelector('.motion [data-action="auto"]').click();
      }, speed);
      await page.sleep(1000 * Number(options.seconds));
      const { flashes, frames, framesPerSecond } = await page.evaluate(() => {
        const button = document.querySelector('.motion [data-action="auto"]');
        if (button.getAttribute('aria-pressed') === 'true') button.click();
        return window.countFlashes();
      });
      results.push(`${String(speed).padStart(4)}×: ${flashes.toFixed(1).padStart(4)} (${framesPerSecond} fps)`);
      if (flashes > allowed) over.push(`${entry} at ${speed}×`);
      if (frames < 10) problems.push(`${entry} at ${speed}× drew only ${frames} frames`);
    }
    console.log(`${entry.padEnd(wide)}  ${results.join('   ')}`);
  }
  problems.push(...chrome.problems);
  await chrome.close();
}

try {
  await Promise.all(Array.from({ length: Math.min(Number(options.jobs), queue.length) }, work));
} finally {
  server.close();
}
console.log(over.length ? `More than ${allowed} flashes in a second: ${over.join(', ')}` : `At most ${allowed} flashes in a second`);
for (const problem of problems) console.log(problem);
process.exitCode = over.length || problems.length ? 1 : 0;
