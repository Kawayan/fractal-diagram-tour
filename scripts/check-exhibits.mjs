// Opens every exhibit and all its highlights in Chrome and looks at the pictures.
//
//   node scripts/check-exhibits.mjs [--standalone] [--software-gl] [--chrome <path>] [--form phone]
//     [--jobs 4] [--shard 1/2] [--options] [--deep] [--pictures <directory>] [exhibit …]
//
//   --options   also chooses every value of every choice of an exhibit
//   --deep      also lets the automatic zoom run to its end
//   --pictures  keeps what was seen as PNG
//
// An exhibit that does not get done in time is tried again, see lib/attempts.mjs.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { createAttempts } from './lib/attempts.mjs';
import { openChrome } from './lib/chrome.mjs';
import { contrast, difference, problemsOf, use } from './lib/page.mjs';
import { startServer } from './lib/server.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    chrome: { type: 'string' }, 'software-gl': { type: 'boolean' }, standalone: { type: 'boolean' }, form: { type: 'string', default: 'desktop' },
    jobs: { type: 'string', default: '4' }, shard: { type: 'string', default: '1/1' },
    options: { type: 'boolean' }, deep: { type: 'boolean' }, pictures: { type: 'string' },
  },
});
const all = Object.keys(diagrams);
assert(positionals.every((name) => all.includes(name)), `Unknown exhibit. There are: ${all.join(' ')}`);
const [part, parts] = options.shard.split('/').map(Number);
const names = (positionals.length ? positionals : all).filter((_, index) => index % parts === part - 1);

const attempts = await createAttempts();
const server = await startServer();
const url = server.url + (options.standalone ? 'fractal-explorer.html' : '');
if (options.pictures) await mkdir(options.pictures, { recursive: true });
const failures = [];
const queue = [...names];

async function inspect(page, name) {
  const seen = [];
  const look = async (label, timeout) => {
    await page.settled(timeout);
    // The last picture may still be fading out.
    await page.sleep(60);
    const pixels = await page.look();
    if (options.pictures) await writeFile(join(options.pictures, `${name}-${label}.png`), await page.picture());
    assert(contrast(pixels) > 24, `${label} is nearly empty (contrast ${Math.round(contrast(pixels))})`);
    seen.push([label, pixels]);
    return pixels;
  };

  await page.pick(name);
  const first = await look('start');
  assert.deepEqual(await page.nameless(), [], 'Controls without a name');
  // Every exhibit is tried with one palette of the eight, so that all kinds meet all of them.
  await page.evaluate((palette) => document.querySelector(`[data-palette="${palette}"] input`).click(), all.indexOf(name) % palettes.length);
  await look('palette');
  await page.evaluate(() => document.querySelector('[data-palette="auto"] input').click());
  for (const [index, { label }] of diagrams[name].highlights.entries()) {
    await page.evaluate((index) => document.querySelector(`[data-highlight="${index}"]`).click(), index);
    assert(difference(first, await look(`sight${index + 1}`)) > 2.5, `${label} looks like the opening view`);
  }
  await page.evaluate(() => document.querySelector('.motion [data-action="reset"]').click());
  await page.settled();

  if (options.options) {
    for (const [id, value] of await page.choices()) {
      await page.choose(id, value);
      await look(`${id}-${value}`);
    }
  }
  if (options.deep) {
    await page.pick(name === 'koch' ? 'triangle' : 'koch');
    await page.pick(name);
    await page.evaluate(() => {
      const speed = document.querySelector('#auto-speed');
      speed.value = speed.max;
      speed.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('.motion [data-action="auto"]').click();
    });
    // Exhibits without an end are followed for a while.
    await page.waitFor(() => document.querySelector('.motion [data-action="auto"]').getAttribute('aria-pressed') === 'false', { timeout: 7000 }).catch(() => page.evaluate(() => {
      document.querySelector('.motion [data-action="auto"]').click();
    }));
    // The deepest views are full of detail that takes long to smooth.
    await look('end', 90000);
  }
  return seen;
}

async function work() {
  let chrome, page;
  while (queue.length) {
    const name = queue.shift(), start = performance.now();
    try {
      if (!page) {
        chrome = await openChrome({ executable: options.chrome, softwareGl: options['software-gl'] });
        await chrome.setForm(options.form, { reducedMotion: true });
        page = use(chrome, url);
        await page.open();
        await page.evaluate(() => localStorage.setItem('fractal-explorer:hints', '["flat","solid"]'));
      }
      chrome.problems.length = 0;
      await inspect(page, name);
      assert.deepEqual(problemsOf(chrome), [], 'The page reports problems');
      console.log(`✔ ${name} (${((performance.now() - start) / 1000).toFixed(1)} s${attempts.pass(name)})`);
    } catch (error) {
      console.log(`✖ ${name}: ${error.message.split('\n').slice(0, 6).join('\n    ')}`);
      if (chrome?.problems.length) console.log(`    page: ${chrome.problems.slice(0, 3).join('\n    ').slice(0, 1200)}`);
      if (await attempts.isRepeated(name, error, chrome, problemsOf(chrome))) queue.push(name);
      else failures.push(name);
      await chrome?.close().catch(() => {});
      chrome = page = undefined;
    }
  }
  await chrome?.close();
}

await Promise.all(Array.from({ length: Math.min(Number(options.jobs), names.length) }, work));
server.close();
console.log(failures.length ? `${failures.length} of ${names.length} exhibits failed: ${failures.join(' ')}` : `All ${names.length} exhibits passed${attempts.summary}`);
process.exitCode = failures.length ? 1 : 0;
