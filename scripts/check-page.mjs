// Uses the page in Chrome as people do, with a mouse, a keyboard and fingers.
//
//   node scripts/check-page.mjs [--standalone] [--software-gl] [--chrome <path>] [--jobs 4] [--shard 1/2] [name …]
//
// Without names, all checks run. A name selects the checks whose title contains it.
// A check that does not get done in time is tried again, see lib/attempts.mjs.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { diagrams, initialClassicView, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { shortcuts } from '../src/ui/shortcuts.js';
import { cameraOf, panView, screenOfPoint, zoomLevel } from '../src/view/camera.js';
import { fromViewFixed, viewUnit } from '../src/view/classic-view.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';
import { createAttempts } from './lib/attempts.mjs';
import { openChrome } from './lib/chrome.mjs';
import { contrast, difference, problemsOf, use } from './lib/page.mjs';
import { startServer } from './lib/server.mjs';

const { values: options, positionals: wanted } = parseArgs({
  allowPositionals: true,
  options: {
    chrome: { type: 'string' }, 'software-gl': { type: 'boolean' }, standalone: { type: 'boolean' },
    jobs: { type: 'string', default: '4' }, shard: { type: 'string', default: '1/1' }, verbose: { type: 'boolean' },
  },
});

const checks = [];
const check = (title, settings, run) => checks.push({ title, ...typeof settings === 'function' ? { run: settings } : { ...settings, run } });
// The ruler counts from the opening view.
const fromOpening = (name, zoom) => zoom - (diagrams[name].startZoom ?? 0);
// The number c at a place of the opening view of the Mandelbrot set, in heights of the picture
// from its center.
function openingPoint({ width, height }, right, up) {
  const view = panView(initialClassicView('mandelbrot'), cameraOf('mandelbrot', width / height), right, up);
  return [view.x, view.y].map((value) => fromViewFixed(value) / 2 ** Number(view.level));
}
const near = (actual, expected, tolerance, what = 'value') => assert(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not ${expected} ± ${tolerance}`);

// --------------------------------------------------------------------------------------------

check('opens with the Mandelbrot set and keeps its view in the address', async (page) => {
  await page.open();
  assert.equal(await page.name(), diagrams.mandelbrot.label);
  assert.match(await page.evaluate(() => document.title), /マンデルブロ集合/);
  const { diagram, camera } = await page.view();
  assert.equal(diagram, 'mandelbrot');
  assert.deepEqual(camera, initialClassicView('mandelbrot'));
  assert(contrast(await page.look()) > 80, 'The picture is flat');
});

check('zooms with the wheel around the pointer', async (page) => {
  await page.open();
  const { x, y, width, height } = await page.box(), aspect = width / height;
  const before = (await page.view()).camera, camera = cameraOf('mandelbrot', aspect);
  const place = [0.3, 0.2], pointer = [x + width / 2 + place[0] * height, y + height / 2 - place[1] * height];
  for (let notch = 0; notch < 6; notch++) {
    await page.wheel(...pointer, -120);
    await page.sleep(30);
  }
  await page.settled();
  const after = (await page.view()).camera;
  near(zoomLevel(after) - zoomLevel(before), 6 * 120 / 380, 0.02, 'zoom level');
  // The place under the pointer has stayed: both centers see it there.
  const scale = 2 ** (zoomLevel(after) - zoomLevel(before)), [cx, cy] = screenOfPoint(before, camera, after);
  near(cx, place[0] - place[0] * scale, 0.02, 'horizontal');
  near(cy, place[1] - place[1] * scale, 0.02, 'vertical');
  await page.wheel(...pointer, 400);
  await page.sleep(400);
  assert(await page.zoom() < 6 * 120 / 380);
});

check('drags the picture, and lets it glide after a flick', async (page) => {
  await page.open();
  const { center: [x, y], width, height } = await page.box(), camera = cameraOf('mandelbrot', width / height);
  const start = (await page.view()).camera;
  await page.drag([x, y], [x + 120, y - 60], { hold: 150 });
  const dragged = (await page.view()).camera;
  const [right, up] = screenOfPoint(start, camera, dragged);
  near(right * height, 120, 2, 'the drag to the right');
  near(up * height, 60, 2, 'the drag up');
  await page.drag([x, y], [x + 120, y], { steps: 6, every: 12 });
  const flung = (await page.view()).camera;
  assert(screenOfPoint(dragged, camera, flung)[0] * height > 135, 'It should glide on');
});

check('zooms by double click and with the buttons, also while they are held', async (page) => {
  await page.open();
  const { center } = await page.box();
  await page.click(center);
  await page.click(center, { clickCount: 2 });
  await page.sleep(500);
  near(await page.zoom(), 1, 0.01, 'after a double click');
  await page.click('[data-action="in"]');
  await page.sleep(400);
  near(await page.zoom(), 1.5, 0.01, 'after the button');
  await page.click('[data-action="out"]');
  await page.click('[data-action="out"]');
  await page.sleep(500);
  // On a slow computer the button is held a little longer than meant.
  near(await page.zoom(), 0.5, 0.05, 'after two clicks');
  const button = await page.centerOf('[data-action="in"]');
  await page.mouse('mouseMoved', ...button);
  await page.mouse('mousePressed', ...button, { button: 'left', buttons: 1, clickCount: 1 });
  await page.waitFor(() => Number(document.querySelector('#tape').getAttribute('aria-valuenow')) > 1.2, { message: 'Going on while held' });
  await page.mouse('mouseReleased', ...button, { button: 'left', clickCount: 1 });
  await page.settled();
  const held = await page.zoom();
  await page.sleep(400);
  assert.equal(await page.zoom(), held, 'after letting go');
});

check('follows the keys', async (page) => {
  await page.open();
  await page.evaluate(() => document.querySelector('#view').focus());
  const { width, height } = await page.box(), camera = cameraOf('mandelbrot', width / height);
  const start = (await page.view()).camera;
  await page.press('ArrowRight');
  await page.press('ArrowUp');
  await page.sleep(400);
  const [x, y] = screenOfPoint(start, camera, (await page.view()).camera);
  near(x, -0.12, 0.005, 'right');
  near(y, -0.12, 0.005, 'up');
  await page.press('+');
  await page.press('+');
  await page.sleep(500);
  near(await page.zoom(), 1, 0.01, 'after two +');
  await page.press('-');
  await page.sleep(500);
  near(await page.zoom(), 0.5, 0.01, 'after −');
  await page.press('0');
  await page.sleep(1300);
  assert.deepEqual((await page.view()).camera, initialClassicView('mandelbrot'));
  await page.press(']');
  assert.equal(await page.name(), Object.values(diagrams)[Object.keys(diagrams).indexOf('mandelbrot') + 1].label);
  await page.press('[');
  assert.equal(await page.name(), diagrams.mandelbrot.label);
  await page.press('?', { modifiers: 8 });
  assert(await page.evaluate(() => document.querySelector('#help-dialog').open));
  await page.press('Escape');
  await page.waitFor(() => !document.querySelector('dialog[open]'));
  // Every letter in the list does something.
  const letters = shortcuts.flatMap(([keys, , command]) => command && /^[A-Z]$/.test(keys[0]) ? [keys[0]] : []);
  assert(letters.length >= 9);
  await page.press('p');
  await page.waitFor(() => document.querySelector('#notice').textContent.includes('配色'));
  // Keys go on to work after a click on something that does not take text.
  await page.click('[data-palette="1"]');
  await page.press('0');
  await page.press('p');
  await page.waitFor(`document.querySelector('#notice').textContent.includes(${JSON.stringify(palettes[2].label)})`, { timeout: 3000, message: 'The name of the palette' });
  assert.match(await page.evaluate(() => document.querySelector('.tools [data-action="save"]').title), /（S）/);
  await page.evaluate(() => document.querySelector('#letter-keys').click());
  const wall = await page.evaluate(() => document.documentElement.style.getPropertyValue('--wall'));
  await page.press('p');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--wall')), wall, 'Letters are off');
});

check('zooms with the ruler: by drag, flick, wheel and keys', async (page) => {
  await page.open();
  const [x, y] = await page.centerOf('#tape');
  await page.drag([x, y], [x, y + 132], { hold: 150 });
  // The ruler has the focus now, and tells its value once it rests.
  await page.sleep(400);
  near(await page.zoom(), 132 / 44 * Math.log2(10), 0.1, 'three marks');
  assert.match(await page.text('#zoom'), /倍/);
  assert(await page.evaluate(() => document.querySelector('#flag').textContent.length > 4), 'The flag compares the size');
  await page.drag([x, y], [x, y + 80], { steps: 5, every: 12 });
  await page.view();
  assert(await page.zoom() > (132 + 80) / 44 * Math.log2(10) + 0.5, 'It should go on after a flick');
  await page.evaluate(() => document.querySelector('#tape').focus());
  const before = await page.zoom();
  await page.press('PageDown', { text: undefined });
  await page.sleep(800);
  near(await page.zoom(), before - Math.log2(10), 0.02, 'one factor of ten');
  await page.press('Home', { text: undefined });
  await page.sleep(1600);
  near(await page.zoom(), 0, 0.001, 'home');
});

check('travels to a highlight, pauses and goes on', async (page) => {
  await page.open();
  const { zoom, label } = diagrams.mandelbrot.highlights[0];
  assert.equal(await page.text('.sights li:first-child span'), label);
  await page.click('[data-highlight="0"]');
  await page.sleep(700);
  await page.click('[data-highlight="0"]');
  await page.sleep(120);
  const paused = await page.zoom();
  assert(paused > -2 && paused < zoom, `on the way: ${paused}`);
  await page.sleep(400);
  assert.equal(await page.zoom(), paused, 'It should rest');
  await page.evaluate(() => document.querySelector('#view').focus());
  await page.press(' ');
  await page.waitFor(`Number(document.querySelector('#tape').getAttribute('aria-valuenow')) === ${fromOpening('mandelbrot', zoom).toFixed(2)}`, { timeout: 12000, message: 'The arrival' });
  await page.settled();
  assert.equal(await page.evaluate(() => document.querySelector('[data-highlight="0"]').getAttribute('aria-pressed')), 'false');
  assert(contrast(await page.look()) > 60);
});

check('zooms by itself until someone takes over', async (page) => {
  await page.open('#' + 'x');
  // Levels per second by the clock of the page, however busy the computer is.
  const pace = () => page.evaluate(async () => {
    const tape = document.querySelector('#tape'), zoom = () => Number(tape.getAttribute('aria-valuenow'));
    const change = async () => {
      const last = zoom();
      for (let frame = 0; zoom() === last && frame < 300; frame++) await new Promise(requestAnimationFrame);
      return [zoom(), performance.now()];
    };
    const [from, start] = await change();
    let [to, end] = [from, start];
    // At its limit the zoom stops, and nothing changes any more.
    while (end - start < 1000 && document.querySelector('[data-action="auto"]').getAttribute('aria-pressed') === 'true') [to, end] = await change();
    return 1000 * (to - from) / (end - start);
  });
  await page.click('[data-action="auto"]');
  await page.waitFor(() => Number(document.querySelector('#tape').getAttribute('aria-valuenow')) > 0.5);
  const slow = await pace();
  assert(slow > 0.5 && slow < 2, `${slow} levels a second`);
  await page.evaluate(() => {
    const input = document.querySelector('#auto-speed');
    input.value = '1';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await page.text('#auto-speed-value'), '10×');
  await page.sleep(300);
  const fast = await pace();
  assert(fast > 5 * slow, `${fast} levels a second instead of ${slow}`);
  const { center: [x, y] } = await page.box();
  await page.wheel(x, y, -60);
  await page.settled();
  const taken = await page.zoom();
  await page.sleep(300);
  assert.equal(await page.zoom(), taken, 'Input ends it');
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="auto"]').getAttribute('aria-pressed')), 'false');
});

check('stops by itself at the limit of an exhibit', async (page) => {
  await page.open();
  await page.pick('dejong');
  await page.evaluate(() => { document.querySelector('#auto-speed').value = '1'; });
  await page.click('[data-action="auto"]');
  await page.waitFor(() => document.querySelector('#notice').textContent.includes('ここまで'), { timeout: 8000 });
  near(await page.zoom(), fromOpening('dejong', Number(diagrams.dejong.maxLevel)), 0.01);
});

check('allows less speed where an exhibit would flash, and gives the chosen one back', async (page) => {
  await page.open();
  await page.evaluate(() => {
    const input = document.querySelector('#auto-speed');
    input.value = '1';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.pick('penrose');
  assert.equal(await page.text('#auto-speed-value'), '3.2×');
  assert.equal(await page.evaluate(() => document.querySelector('#auto-speed').getAttribute('aria-valuetext')), '標準の3.2倍');
  await page.pick('koch');
  assert.equal(await page.text('#auto-speed-value'), '10×');
});

check('repaints the picture and the room for another palette', async (page) => {
  await page.open();
  const before = await page.look();
  const colors = () => page.evaluate(() => ['--wall', '--accent'].map((name) => document.documentElement.style.getPropertyValue(name)));
  await page.click('[data-palette="4"]');
  assert.deepEqual(await colors(), [palettes[4].wall, palettes[4].accent]);
  await page.settled();
  await page.sleep(400);
  assert(difference(before, await page.look()) > 25);
  assert.equal((await page.view()).palette, 4);
  // The choice stays for the next exhibit and the next visit.
  await page.pick('koch');
  assert.equal((await page.view()).palette, 4);
  await page.open();
  assert.equal((await colors())[0], palettes[4].wall);
  await page.click('[data-palette="auto"]');
  assert.equal((await page.view()).palette, diagrams.mandelbrot.palette ?? 6);
});

check('finds and opens exhibits in the catalogue', async (page) => {
  await page.open();
  await page.click('.tools [data-action="catalogue"]');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.shelf:not([data-group="recent"]) .plate').length), Object.keys(diagrams).length);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'diagram-search');
  await page.type('こっほ');
  const shown = await page.evaluate(() => [...document.querySelectorAll('.plate')].filter((plate) => plate.checkVisibility()).map(({ dataset }) => dataset.diagram));
  assert(shown.includes('koch') && shown.length < 6, shown.join());
  await page.press('Enter');
  await page.settled();
  assert.equal(await page.name(), diagrams[shown[0]].label);
  await page.evaluate(() => document.querySelector('.tools [data-action="catalogue"]').focus());
  await page.press('g');
  await page.type('zzz');
  assert.match(await page.text('#diagram-empty'), /ありません/);
  await page.evaluate(() => {
    const search = document.querySelector('#diagram-search');
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('[data-filter="solid"]');
  const solids = await page.evaluate(() => [...document.querySelectorAll('.plate')].filter((plate) => plate.checkVisibility()).map(({ dataset }) => dataset.diagram));
  assert.deepEqual(solids, Object.keys(diagrams).filter((name) => diagrams[name].group === 'solid'));
  await page.evaluate(() => document.querySelector('.shelf[data-group="solid"] .plate').focus());
  await page.press('ArrowRight');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.diagram), solids[1]);
  await page.press('ArrowLeft');
  await page.press('ArrowUp');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'diagram-search');
  await page.press('Escape');
  await page.waitFor(() => !document.querySelector('dialog[open]'));
  assert.equal(await page.evaluate(() => document.activeElement.dataset.action), 'catalogue', 'The focus returns');
});

check('loads the thumbnails only with the catalogue', async (page) => {
  await page.open();
  // The modules alone nearly fill the list of loaded files.
  await page.evaluate(() => performance.setResourceTimingBufferSize(2000));
  const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').some(({ name }) => name.includes('thumbnails.webp')));
  assert.equal(await loaded(), false);
  await page.click('.tools [data-action="catalogue"]');
  if (!options.standalone) await page.waitFor(() => performance.getEntriesByType('resource').some(({ name }) => name.includes('thumbnails.webp')));
});

check('returns with the Back button and survives a reload', async (page) => {
  await page.open();
  await page.click('[data-action="in"]');
  await page.sleep(300);
  const first = (await page.view()).camera;
  await page.pick('koch');
  await page.view();
  await page.pick('triangle');
  await page.view();
  await page.evaluate(() => history.back());
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.koch.label)}`);
  await page.sleep(100);
  await page.evaluate(() => history.back());
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.mandelbrot.label)}`);
  assert.deepEqual((await page.view()).camera, first);
  await page.evaluate(() => history.forward());
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.koch.label)}`);
  await page.settled();
  await page.click('[data-action="in"]');
  await page.settled();
  const view = await page.view();
  await page.cdp('Page.reload');
  await page.waitFor(() => document.querySelector('#stage')?.dataset.state === 'settled');
  assert.deepEqual(await page.view(), view);
});

check('says so when a link cannot be read', async (page) => {
  // Without waiting for the finished picture, since the notice goes away by itself.
  await page.cdp('Page.navigate', { url: 'about:blank' });
  await page.cdp('Page.navigate', { url: `${page.url}#view=1&diagram=nothing` });
  await page.waitFor(() => document.querySelector('#notice').textContent.includes('リンクを読み取れなかった'));
  assert.equal(await page.name(), diagrams.mandelbrot.label);
});

check('recovers from malformed stored preferences', async (page) => {
  await page.open();
  await page.evaluate(() => {
    localStorage.setItem('fractal-explorer:hints', 'null');
    localStorage.setItem('fractal-explorer:palette', '"constructor"');
    localStorage.setItem('fractal-explorer:recent', '[{"toString":false}]');
  });
  await page.open();
  assert.equal(await page.name(), diagrams.mandelbrot.label);
  await page.pick('dragon');
});

check('shares a link to the present view', async (page) => {
  await page.open();
  await page.click('[data-action="in"]');
  await page.sleep(400);
  await page.evaluate(() => history.replaceState(null, '', '?private=example' + location.hash));
  await page.click('.tools [data-action="share"]');
  const link = await page.evaluate(() => document.querySelector('#share-link input').value);
  assert.equal(new URL(link).search, '');
  assert.equal(await page.evaluate(() => location.search), '?private=example');
  const shared = decodeSharedView(new URL(link).hash, diagrams, palettes.length);
  assert.equal(shared.diagram, 'mandelbrot');
  near(fromOpening('mandelbrot', zoomLevel(shared.camera)), 0.5, 0.001);
  await page.cdp('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await page.click('[data-action="copy"]');
  await page.waitFor(() => document.querySelector('#share-status').textContent.includes('コピーしました'));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
});

// Catches what would be downloaded: resolves to its name, type and size as a picture.
const catchDownloads = () => {
  window.downloads = [];
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    fetch(this.href).then((reply) => reply.blob()).then(async (blob) => {
      const image = blob.type.startsWith('image/') && await createImageBitmap(blob);
      window.downloads.push({ name: this.download, type: blob.type, bytes: blob.size, width: image?.width, height: image?.height, href: URL.createObjectURL(blob) });
    });
  };
};

check('saves the picture in every size, with a caption if wanted', async (page) => {
  await page.open();
  await page.pick('koch');
  await page.evaluate(catchDownloads);
  const { width, height } = await page.box();
  const save = async (size, caption) => {
    const before = await page.evaluate(() => window.downloads.length);
    await page.click('.tools [data-action="save"]');
    await page.evaluate((size, caption) => {
      document.querySelector(`#save-sizes [value="${size}"]`).click();
      const box = document.querySelector('#save-caption');
      if (box.checked !== caption) box.click();
    }, size, caption);
    await page.click('[data-action="save-picture"]');
    await page.waitFor(`window.downloads.length > ${before}`);
    return page.evaluate(() => window.downloads.at(-1));
  };
  const same = await save('screen', false);
  assert.deepEqual([same.type, same.width, same.height], ['image/png', width, height]);
  const hd = await save('hd', false);
  assert.deepEqual([hd.width, hd.height], [1920, 1080]);
  const phone = await save('phone', true);
  assert.deepEqual([phone.width, phone.height], [1290, 2796], 'The caption belongs to the chosen size');
  assert(!await page.evaluate(() => document.querySelector('dialog[open]')));
  assert.match(await page.text('#notice'), /PNG/);
});

check('a 4K export finishes during DLA playback with one raster worker', async (page) => {
  const hardwareConcurrency = await page.evaluate(() => navigator.hardwareConcurrency);
  await page.cdp('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 2 });
  try {
    await page.open();
    await page.pick('dla');
    await page.evaluate(catchDownloads);
    await page.click('[data-action="dla-play"]');
    await page.click('.tools [data-action="save"]');
    await page.evaluate(() => document.querySelector('#save-sizes [value="uhd"]').click());
    await page.click('[data-action="save-picture"]');
    await page.waitFor(() => window.downloads.length === 1, { timeout: 25000, message: '4K export during playback' });
    const { type, width, height } = await page.evaluate(() => window.downloads[0]);
    assert.deepEqual([type, width, height], ['image/png', 3840, 2160]);
    const particles = await page.evaluate(() => document.querySelector('#dla-timeline').valueAsNumber);
    await page.waitFor(`document.querySelector('#dla-timeline').valueAsNumber > ${particles}`);
  } finally {
    await page.cdp('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency });
  }
});

check('saves patterns, solids and computed pictures', async (page) => {
  await page.open();
  await page.evaluate(catchDownloads);
  for (const [index, name] of ['kikko', 'menger', 'mandelbrot', 'lorenz'].entries()) {
    await page.pick(name);
    await page.click('.tools [data-action="save"]');
    await page.evaluate(() => document.querySelector('#save-sizes [value="square"]').click());
    await page.click('[data-action="save-picture"]');
    await page.waitFor(`window.downloads.length > ${index}`, { timeout: 60000 });
    const flat = await page.evaluate(async () => {
      const image = await createImageBitmap(await (await fetch(window.downloads.at(-1).href)).blob());
      const context = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d');
      context.drawImage(image, 0, 0, 40, 40);
      const { data } = context.getImageData(0, 0, 40, 40);
      return new Set(Array.from({ length: 1600 }, (_, index) => data[4 * index] >> 3 << 10 | data[4 * index + 1] >> 3 << 5 | data[4 * index + 2] >> 3)).size;
    });
    assert(flat > 6, `${name}: ${flat} colors`);
  }
});

check('records a video of what moves', async (page) => {
  await page.open();
  await page.pick('triangle');
  await page.evaluate(catchDownloads);
  await page.click('.tools [data-action="record"]');
  await page.waitFor(() => document.querySelector('[data-action="record"]').textContent.includes('停止'));
  await page.click('[data-action="auto"]');
  await page.sleep(1600);
  await page.click('.tools [data-action="record"]');
  await page.waitFor(() => window.downloads.length === 1);
  await page.waitFor(() => document.querySelector('#notice').textContent.includes('動画を保存しました'));
  const video = await page.evaluate(async () => {
    const [{ href, type, bytes }] = window.downloads;
    const video = Object.assign(document.createElement('video'), { muted: true, src: href });
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = () => reject(new Error(video.error.message));
    });
    const ended = new Promise((resolve) => { video.onended = resolve; });
    await video.play();
    await ended;
    return { type, bytes, seconds: video.currentTime, width: video.videoWidth, height: video.videoHeight, frames: video.getVideoPlaybackQuality().totalVideoFrames };
  });
  const { width, height } = await page.box();
  near(video.width / video.height, width / height, 0.01, 'shape');
  assert(options['software-gl'] ? video.frames > 1 : video.seconds > 1.2 && video.frames > 15, JSON.stringify(video));
});

check('fills the screen and hides its controls until something moves', async (page) => {
  await page.open();
  await page.click('.tools [data-action="fullscreen"]');
  await page.waitFor(() => document.querySelector('#room').classList.contains('immersed'));
  const { width } = await page.box();
  assert.equal(width, await page.evaluate(() => innerWidth));
  await page.settled();
  await page.waitFor(() => document.querySelector('#room').classList.contains('asleep'), { timeout: 6000 });
  await page.sleep(500);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.rail')).opacity), '0');
  await page.mouse('mouseMoved', 500, 300);
  await page.mouse('mouseMoved', 510, 310);
  await page.waitFor(() => !document.querySelector('#room').classList.contains('asleep'));
  await page.sleep(400);
  await page.click('.tools [data-action="fullscreen"]');
  await page.waitFor(() => !document.querySelector('#room').classList.contains('immersed'));
  assert((await page.box()).width < width);
});

check('opens the Julia set of a point and returns', async (page) => {
  await page.open();
  await page.click('[data-action="julia-pick"]');
  assert(await page.evaluate(() => document.querySelector('#view').classList.contains('picking')));
  await page.press('Escape');
  assert(!await page.evaluate(() => document.querySelector('#view').classList.contains('picking')));
  await page.click('[data-action="julia-pick"]');
  const { center: [x, y], height } = await page.box();
  await page.click([x - 0.1 * height, y - 0.2 * height]);
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.julia.label)}`);
  await page.settled();
  const { options: { x: cx, y: cy, level } } = await page.view();
  const unit = Number(3n << 48n) * 2 ** Number(level), [re, im] = openingPoint(await page.box(), -0.1, 0.2);
  near(Number(cx) / unit, re, 0.01, 'real part');
  near(Number(cy) / unit, im, 0.01, 'imaginary part');
  await page.click('[data-action="julia-back"]');
  await page.settled();
  assert.deepEqual((await page.view()).camera, initialClassicView('mandelbrot'));
});

check('a new Julia link forgets the origin of a previous point pick', async (page) => {
  await page.open();
  await page.click('[data-action="julia-pick"]');
  await page.press('Enter');
  await page.waitFor(() => document.querySelector('[data-action="julia-back"]') !== null);
  await page.view();
  await page.evaluate(() => { location.hash = location.hash.replace(/cx=[^&]*/, 'cx=0'); });
  await page.waitFor(() => !document.querySelector('[data-action="julia-back"]'));
  assert.equal((await page.view()).options.x, 0n);
});

check('opens Julia highlights from a very deep Mandelbrot point', { reducedMotion: true }, async (page) => {
  const level = 1100n;
  await page.open(encodeSharedView('mandelbrot', 0, { x: -viewUnit << level, y: 0n, level, phase: 0 }));
  await page.click('[data-action="julia-pick"]');
  assert.match(await page.text('#lens span'), /−1\.00000000 \+ 0\.00000000i/);
  await page.press('Enter');
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.julia.label)}`);
  for (const index of [0, 2]) {
    await page.click(`[data-highlight="${index}"]`);
    await page.settled();
    near(await page.zoom(), fromOpening('julia', diagrams.julia.highlights[index].zoom), 0.01);
  }
});

check('previews the Julia set of a point', async (page) => {
  await page.open();
  const lens = () => page.evaluate(() => {
    const { hidden, textContent, className, disabled } = document.querySelector('#lens');
    return { hidden, text: textContent.trim(), right: className.includes('right'), disabled, mark: !document.querySelector('#lens-mark').hidden };
  });
  const picture = () => page.evaluate(() => {
    const { data } = document.querySelector('#lens canvas').getContext('2d').getImageData(0, 0, 100, 100);
    return data.reduce((sum, value) => (sum * 31 + value) >>> 0, 7);
  });
  await page.click('[data-action="julia-pick"]');
  const { center: [x, y], width, height, x: left, y: top } = await page.box();
  await page.mouse('mouseMoved', x, y + 0.2 * height);
  await page.sleep(500);
  const below = await lens(), first = await picture();
  const [re, im] = openingPoint({ width, height }, 0, -0.2);
  assert.match(below.text, /^c = −\d\.\d{3} − \d\.\d{3}i$/);
  const [shownRe, shownIm] = below.text.match(/\d\.\d{3}/g).map((digits) => -digits);
  near(shownRe, re, 0.002, 'real part');
  near(shownIm, im, 0.01, 'imaginary part');
  assert(!below.hidden && !below.right && !below.mark);
  await page.mouse('mouseMoved', x + 0.1 * height, y);
  await page.sleep(500);
  assert.notEqual(await picture(), first, 'The window shows the same figure for another point');
  // It keeps out of the way of the mouse.
  await page.mouse('mouseMoved', left + 40, top + 40);
  assert((await lens()).right);
  // The keyboard picks the point in the middle, which gets a mark.
  await page.press('ArrowRight');
  await page.settled();
  const middle = await lens();
  assert(middle.mark);
  await page.press('Enter');
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.julia.label)}`);
  assert((await lens()).hidden);
  const { options } = await page.view(), unit = Number(3n << 48n) * 2 ** Number(options.level);
  assert.equal((Number(options.x) / unit).toFixed(3).replace('-', '−'), middle.text.split(' ')[2]);
});

check('opens a point with a finger on the small window', { form: 'phone' }, async (page) => {
  await page.open();
  await page.click('[data-show="settings"]');
  await page.sleep(400);
  await page.click('[data-action="julia-pick"]');
  await page.sleep(500);
  assert(await page.evaluate(() => !document.querySelector('#lens').hidden && !document.querySelector('#lens-mark').hidden));
  await page.click('#lens');
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.julia.label)}`);
});

check('opens the limit set of a point of the Maskit slice', async (page) => {
  await page.open();
  await page.pick('maskit');
  await page.click('[data-action="maskit-pick"]');
  const { center: [x, y], height } = await page.box();
  await page.click([x, y + 0.49 * height]);
  await page.waitFor(() => document.querySelector('#notice').textContent.includes('塗られた範囲'));
  await page.click([x, y - 0.25 * height]);
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.kleinian.label)}`);
  await page.settled();
});

check('walks through the highlights of all exhibits', async (page) => {
  await page.open();
  await page.evaluate(() => {
    const status = document.querySelector('#grand-tour-status');
    window.stops = [];
    new MutationObserver(() => window.stops.push(status.textContent)).observe(status, { childList: true, characterData: true, subtree: true });
  });
  await page.click('.tools [data-action="grand-tour"]');
  await page.waitFor(() => !document.querySelector('#tour-bar').hidden && window.stops.length);
  assert.match(await page.evaluate(() => window.stops[0]), /マンデルブロ集合/);
  await page.click('[data-action="grand-tour-skip"]');
  await page.waitFor(() => !document.querySelector('#grand-tour-status').textContent.includes('マンデルブロ集合'));
  await page.click('[data-action="grand-tour-pause"]');
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="grand-tour-pause"]').getAttribute('aria-label')), '続ける');
  const zoom = await page.zoom();
  await page.sleep(500);
  assert.equal(await page.zoom(), zoom);
  await page.click('[data-action="grand-tour-pause"]');
  await page.settled();
  const { center: [x, y] } = await page.box();
  await page.drag([x, y - 80], [x + 60, y - 80]);
  assert(await page.evaluate(() => document.querySelector('#tour-bar').hidden), 'Input ends the tour');
});

check('never shows an empty picture while its size changes', async (page) => {
  await page.open();
  await page.pick('mandelbrot');
  for (const width of [1200, 1000, 1300]) {
    await page.resize(width, 800);
    await page.sleep(60);
    assert(contrast(await page.look()) > 60, `empty at ${width}`);
    await page.settled();
  }
});

check('draws patterns without WebGL', { args: ['--disable-3d-apis'] }, async (page) => {
  await page.open('#view=1&diagram=shippo&palette=2&x=0&y=0&level=0&phase=0');
  assert.equal(await page.name(), diagrams.shippo.label);
  assert(contrast(await page.look()) > 40);
  await page.evaluate(catchDownloads);
  const saveAs = async (size) => {
    await page.click('.tools [data-action="save"]');
    await page.evaluate((size) => document.querySelector(`#save-sizes [value="${size}"]`).click(), size);
    await page.click('[data-action="save-picture"]');
  };
  await saveAs('hd');
  await page.waitFor(() => window.downloads.length === 1, { timeout: 40000, message: 'The saved pattern' });
  assert.match(await page.evaluate(() => window.downloads[0].name), /1920x1080/);
  // A solid says what is wrong and lets other exhibits be chosen.
  await page.evaluate(() => document.querySelector('[data-action="catalogue"]').click());
  await page.evaluate(() => document.querySelector('.plate[data-diagram="menger"]').click());
  await page.waitFor(() => ['failed', 'settled'].includes(document.querySelector('#stage').dataset.state));
  if (await page.state() === 'failed') {
    assert.match(await page.text('#failure-text'), /描けませんでした/);
    await saveAs('screen');
    await page.waitFor(() => document.querySelector('#save-status').textContent.includes('この図形を描けない'));
    await page.click('#save-dialog [data-close]');
    await page.pick('koch');
    assert(await page.evaluate(() => document.querySelector('#failure').hidden));
  }
  page.problems.length = 0;
});

check('space pauses and resumes simultaneous zoom and curve playback', async (page) => {
  await page.open();
  await page.pick('dragon');
  await page.click('[data-action="path-play"]');
  await page.click('.motion [data-action="auto"]');
  await page.waitFor(() => document.querySelector('#path-progress').valueAsNumber > 5);
  await page.evaluate(() => document.querySelector('#view').focus());
  await page.press(' ');
  await page.sleep(100);
  const progress = () => page.evaluate(() => document.querySelector('#path-progress').valueAsNumber);
  const paused = await progress(), zoom = await page.zoom();
  await page.sleep(400);
  assert.equal(await progress(), paused);
  assert.equal(await page.zoom(), zoom);
  await page.press(' ');
  await page.waitFor(`document.querySelector('#path-progress').valueAsNumber > ${paused}`);
  await page.waitFor(`Number(document.querySelector('#tape').ariaValueNow) > ${zoom}`);
});

check('plays the drawing of a curve and the growth of a cluster', async (page) => {
  await page.open();
  await page.pick('dragon');
  const value = (id) => page.evaluate((id) => document.getElementById(id).valueAsNumber, id);
  await page.click('[data-action="path-play"]');
  await page.waitFor(() => { const share = document.querySelector('#path-progress').valueAsNumber; return share > 5 && share < 95; }, { message: 'The drawing' });
  await page.evaluate(() => document.querySelector('#view').focus());
  await page.press(' ');
  await page.sleep(100);
  const paused = await value('path-progress');
  await page.sleep(300);
  assert.equal(await value('path-progress'), paused);
  await page.pick('dla');
  await page.click('[data-action="dla-reset"]');
  assert.equal(await value('dla-timeline'), diagrams.dla.options.particles.min);
  await page.click('[data-action="dla-play"]');
  await page.sleep(1500);
  assert(await value('dla-timeline') > 150);
  await page.click('[data-action="dla-play"]');
  await page.settled();
  await page.evaluate(() => {
    const model = document.querySelector('#dla-model');
    model.value = '2';
    model.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.settled();
  assert.match(await page.text('.facts'), /クラスター/);
});

check('turns solids and shows their inside', async (page) => {
  await page.open();
  await page.pick('menger');
  const { center: [x, y] } = await page.box();
  const before = (await page.view()).options;
  await page.drag([x, y], [x + 100, y + 40], { hold: 120 });
  const after = (await page.view()).options;
  assert(Math.abs(after.yaw - before.yaw) > 0.2 && after.pitch !== before.pitch);
  await page.click('[data-action="sponge-inside"]');
  await page.settled();
  assert.equal((await page.view()).options.inside, 1);
  await page.click('[data-highlight="0"]');
  await page.sleep(1200);
  await page.settled();
  assert.equal((await page.view()).options.inside, 0);
  await page.click('[data-action="auto"]');
  await page.sleep(600);
  await page.click('[data-action="auto"]');
  assert.notEqual((await page.view()).options.yaw, after.yaw);
});

check('goes to the circle of a fraction', async (page) => {
  await page.open();
  await page.pick('ford');
  await page.evaluate(() => {
    document.querySelector('#ford-numerator').value = '3';
    document.querySelector('#ford-denominator').value = '8';
  });
  await page.click('#exhibit-controls button[type="submit"]');
  await page.sleep(2500);
  await page.settled();
  near(await page.zoom(), fromOpening('ford', Math.log2(64 / 2)), 0.05);
});

check('keeps all its controls in reach of the keyboard, with a visible focus', async (page) => {
  await page.open();
  const names = [];
  for (let step = 0; step < 60; step++) {
    await page.press('Tab');
    const { nodes } = await page.cdp('Accessibility.getFullAXTree');
    const label = nodes.findLast(({ properties }) => properties?.some(({ name, value }) => name === 'focused' && value.value))?.name?.value;
    const here = await page.evaluate(() => {
      const { activeElement: element } = document;
      if (element === document.body) return null;
      const target = element.matches('.swatch input, .choices input') ? element.nextElementSibling : element;
      const { outlineStyle, outlineWidth } = getComputedStyle(target);
      const { width, height } = element.getBoundingClientRect();
      return { id: element.id || element.dataset.action || element.dataset.highlight || element.value || element.tagName, outlined: outlineStyle !== 'none' && outlineWidth !== '0px', seen: width > 0 && height > 0 };
    });
    if (!here) break;
    assert(label, `${here.id} has no name`);
    assert(here.outlined, `${here.id} shows no focus`);
    assert(here.seen, `${here.id} is not visible`);
    names.push(here.id);
  }
  for (const id of ['catalogue', 'grand-tour', 'save', 'record', 'share', 'fullscreen', 'help', 'panel', 'view', 'in', 'tape', 'out', 'previous', 'next', 'auto', 'auto-speed', 'reset', 'left', 'right', 'up', 'down', 'julia-pick']) {
    assert(names.includes(id), `${id} cannot be reached: ${names.join(' ')}`);
  }
});

check('works with fingers: drag, pinch, tap twice', { form: 'phone' }, async (page) => {
  await page.open();
  const { center: [x, y], width, height } = await page.box(), camera = cameraOf('mandelbrot', width / height);
  const start = (await page.view()).camera;
  await page.touch('touchStart', [x, y]);
  for (let step = 1; step <= 10; step++) {
    await page.touch('touchMove', [x + 8 * step, y - 4 * step]);
    await page.sleep(16);
  }
  await page.sleep(150);
  await page.touch('touchEnd');
  const dragged = (await page.view()).camera, [right] = screenOfPoint(start, camera, dragged);
  near(right * height, 80, 10, 'the drag');
  await page.touch('touchStart', [x - 40, y], [x + 40, y]);
  for (let step = 1; step <= 10; step++) {
    await page.touch('touchMove', [x - 40 - 8 * step, y], [x + 40 + 8 * step, y]);
    await page.sleep(16);
  }
  await page.sleep(150);
  await page.touch('touchEnd');
  await page.sleep(300);
  near(await page.zoom(), Math.log2(240 / 80), 0.2, 'the pinch');
  // Each finger moves less than the tap threshold per event. Doubling
  // the spread must still add a whole zoom level.
  const beforeSlowPinch = await page.zoom();
  await page.touch('touchStart', [x - 40, y], [x + 40, y]);
  for (let radius = 42; radius <= 80; radius += 2) {
    await page.touch('touchMove', [x - radius, y], [x + radius, y]);
    await page.sleep(20);
  }
  await page.sleep(120);
  await page.touch('touchEnd');
  await page.settled();
  near(await page.zoom(), beforeSlowPinch + 1, 0.05, 'the slow pinch');
  const pinched = await page.zoom();
  await page.taps(2, [x, y]);
  await page.sleep(500);
  near(await page.zoom(), pinched + 1, 0.05, 'a double tap');
  await page.taps(1, [x - 30, y], [x + 30, y]);
  await page.sleep(500);
  near(await page.zoom(), pinched, 0.05, 'a tap with two fingers');
});

check('opens a chosen Julia set as a whole, also with a double tap', { form: 'phone' }, async (page) => {
  await page.open();
  await page.evaluate(() => document.querySelector('[data-action="julia-pick"]').click());
  await page.sleep(300);
  const { x, y, width, height } = await page.box(), place = [x + width * 0.5, y + height * 0.5];
  await page.taps(2, place);
  await page.sleep(900);
  assert.equal(await page.name(), diagrams.julia.label);
  near(await page.zoom(), 0, 0.01, 'the opening view');
});

check('opens its topics below the picture on a phone', { form: 'phone' }, async (page) => {
  await page.open();
  const tall = (await page.box()).height;
  assert(tall > 844 * 0.7, `The picture has ${tall} of 844 px`);
  for (const topic of ['about', 'sights', 'settings', 'palette']) {
    await page.click(`[data-show="${topic}"]`);
    assert.equal(await page.evaluate(() => document.querySelector('#room').dataset.sheet), topic);
    await page.sleep(100);
    const { height } = await page.box();
    assert(height > 844 * 0.35 && height < tall, `${topic}: the picture has ${height} px`);
    assert(await page.evaluate((topic) => document.querySelector(`[data-topic="${topic}"]`).checkVisibility(), topic));
  }
  await page.click('[data-show="palette"]');
  assert.equal((await page.box()).height, tall);
  await page.click('[data-action="more"]');
  assert(await page.evaluate(() => document.querySelector('.tools [data-action="save"]').checkVisibility()));
  await page.click('.tools [data-action="share"]');
  assert(await page.evaluate(() => document.querySelector('#share-dialog').open));
  // Smaller text in a field would make an iPhone enlarge the page.
  const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type="range"], [type="radio"], [type="checkbox"]), select')]
    .filter((input) => Number.parseFloat(getComputedStyle(input).fontSize) < 16).map(({ id, type }) => id || type));
  assert.deepEqual(small, []);
});

check('has large enough targets and no sideways scrolling on phones', { form: 'phone' }, async (page) => {
  await page.open();
  for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
    await page.resize(width, height, 2);
    await page.sleep(200);
    const { overflow, small } = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('.room button')].filter((button) => button.checkVisibility()).flatMap((button) => {
        const { width, height } = button.getBoundingClientRect();
        return Math.min(width, height) < 44 ? [`${button.dataset.action ?? button.dataset.show} ${width}×${height}`] : [];
      }),
    }));
    assert(overflow <= 0, `${width}×${height} scrolls sideways by ${overflow}`);
    assert.deepEqual(small, [], `${width}×${height}`);
  }
});

check('goes to places at once when motion is to be reduced', { reducedMotion: true }, async (page) => {
  await page.open();
  const watching = page.evaluate(() => new Promise((resolve) => {
    const tape = document.querySelector('#tape'), values = [];
    new MutationObserver(() => values.push(Number(tape.getAttribute('aria-valuenow')))).observe(tape, { attributes: true, attributeFilter: ['aria-valuenow'] });
    document.querySelector('[data-highlight="1"]').addEventListener('click', () => setTimeout(() => resolve(values), 600));
  }));
  // Together, so that no failure of one goes unseen while the other is waited for.
  const [seen] = await Promise.all([watching, page.click('[data-highlight="1"]')]);
  const target = fromOpening('mandelbrot', diagrams.mandelbrot.highlights[1].zoom);
  for (const value of seen) near(value, target, 0.01, 'on the way');
  near(await page.zoom(), target, 0.01);
});

check('records a pattern that is at rest', async (page) => {
  await page.open();
  await page.pick('kikko');
  await page.evaluate(catchDownloads);
  await page.click('.tools [data-action="record"]');
  await page.waitFor(() => document.querySelector('[data-action="record"]').textContent.includes('停止'));
  await page.sleep(1800);
  await page.click('.tools [data-action="record"]');
  await page.waitFor(() => window.downloads.length === 1);
  const light = await page.evaluate(async () => {
    const video = Object.assign(document.createElement('video'), { muted: true, src: window.downloads[0].href });
    await new Promise((resolve) => { video.onloadeddata = resolve; });
    const context = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }).getContext('2d', { willReadFrequently: true });
    const lights = [];
    const look = () => {
      context.drawImage(video, 0, 0, 32, 32);
      lights.push(context.getImageData(0, 0, 32, 32).data.reduce((sum, value, index) => index % 4 === 3 ? sum : sum + value, 0) / 3072);
    };
    const ended = new Promise((resolve) => { video.onended = resolve; });
    video.ontimeupdate = look;
    await video.play();
    await ended;
    look();
    return lights;
  });
  assert(light.length > 2 && Math.min(...light) > 12, `The pictures of the video: ${light.map(Math.round)}`);
});

const barHidden = (page) => page.evaluate(() => document.querySelector('#tour-bar').hidden);

check('ends the grand tour when a setting takes over', async (page) => {
  await page.open();
  await page.pick('julia');
  await page.click('.tools [data-action="grand-tour"]');
  await page.sleep(200);
  await page.evaluate(() => {
    const menu = document.querySelector('#julia-preset');
    menu.value = '2';
    menu.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert(await barHidden(page), 'Another Julia set');
  // Settings that leave the view alone, a press on play, and those of the growing cluster.
  const uses = {
    dragon: async () => {
      await page.evaluate(() => document.querySelector('#dragon-generation').focus());
      await page.press('ArrowLeft');
    },
    levy: () => page.click('[data-action="path-play"]'),
    newton: () => page.choose('newton-degree', 4),
    dla: () => page.click('[data-action="dla-reset"]'),
  };
  for (const [exhibit, change] of Object.entries(uses)) {
    await page.pick(exhibit);
    await page.click('.tools [data-action="grand-tour"]');
    await page.sleep(100);
    assert(!await barHidden(page), exhibit);
    await change();
    assert(await barHidden(page), exhibit);
  }
  await page.pick('mandelbrot');
  await page.click('[data-action="julia-pick"]');
  await page.click('.tools [data-action="grand-tour"]');
  assert(!await page.evaluate(() => document.querySelector('#view').classList.contains('picking')), 'The tour ends the picking');
  const { center: [x, y] } = await page.box();
  await page.drag([x, y], [x + 60, y]);
  assert(await barHidden(page), 'A drag');
});

check('stops the camera with the grand tour and keeps a skip paused', async (page) => {
  await page.open();
  const click = (suffix) => page.evaluate((suffix) => document.querySelector('[data-action="grand-tour' + suffix + '"]').click(), suffix);
  await click('');
  await page.waitFor(() => Number(document.querySelector('#tape').getAttribute('aria-valuenow')) > 0.05);
  await click('-stop');
  const stopped = await page.zoom();
  await page.sleep(600);
  assert.equal(await page.zoom(), stopped);
  await click('');
  await click('-pause');
  await click('-skip');
  const paused = await page.zoom();
  await page.sleep(2400);
  assert.equal(await page.zoom(), paused);
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="grand-tour-pause"]').getAttribute('aria-label')), '続ける');
  await click('-pause');
  await page.waitFor(`Number(document.querySelector('#tape').getAttribute('aria-valuenow')) !== ${paused}`);
  await click('-stop');
});

check('keeps the recent DLA particle in a saved picture after the highlight fades', async (page) => {
  await page.open();
  await page.pick('dla');
  await page.evaluate(catchDownloads);
  await page.evaluate(() => {
    document.querySelector('#dla-recent').click();
    document.querySelector('[data-action="dla-step"]').click();
    document.querySelector('.tools [data-action="save"]').click();
  });
  await page.sleep(600);
  for (let index = 0; index < 2; index++) {
    if (index) await page.click('.tools [data-action="save"]');
    await page.evaluate(() => document.querySelector('#save-sizes [value="screen"]').click());
    await page.click('[data-action="save-picture"]');
    await page.waitFor(`window.downloads.length > ${index}`);
  }
  const changed = await page.evaluate(async () => {
    const [marked, plain] = await Promise.all(window.downloads.map(async ({ href }) => {
      const image = await createImageBitmap(await (await fetch(href)).blob());
      const { width, height } = image;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, width, height).data;
    }));
    return marked.some((value, i) => value > plain[i] + 10);
  });
  assert(changed, 'The first PNG should show a brighter particle');
});

check('saves a cluster while it grows', async (page) => {
  await page.open();
  await page.pick('dla');
  await page.evaluate(catchDownloads);
  await page.click('[data-action="dla-play"]');
  await page.click('.tools [data-action="save"]');
  await page.evaluate(() => document.querySelector('#save-sizes [value="screen"]').click());
  await page.click('[data-action="save-picture"]');
  await page.waitFor(() => window.downloads.length === 1);
});

check('keeps a growing cluster in the opening view until someone moves it', async (page) => {
  await page.open();
  await page.pick('dla');
  await page.choose('dla-model', 1);
  await page.settled();
  const alone = await page.zoom();
  assert(alone < 0, `The lightning fits the view at ${alone}`);
  await page.choose('dla-model', 0);
  await page.settled();
  near(await page.zoom(), 0, 0.01, 'opening view');
  const fill = (count) => page.evaluate((count) => {
    const slider = document.querySelector('#dla-timeline');
    slider.value = count;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, count);
  // The mark of the opening view stands at the needle in the middle of the ruler.
  const markOff = () => page.evaluate(() => {
    const [mark, tape] = ['#tape .start', '#tape'].map((selector) => document.querySelector(selector).getBoundingClientRect());
    return Math.abs(mark.top + mark.height / 2 - tape.top - tape.height / 2);
  });
  await page.choose('dla-model', 1);
  await fill(10000);
  await page.settled();
  assert(await page.zoom() < alone - 0.5, 'Lightning that grows on');
  await page.choose('dla-model', 0);
  await fill(20000);
  await page.settled();
  assert(await page.zoom() < -0.4, 'A larger cluster');
  await page.click('[data-action="in"]');
  await page.settled();
  const moved = await page.zoom();
  await fill(30000);
  await page.settled();
  near(await page.zoom(), moved, 0.01, 'a view that someone has chosen');
  // On the way back the cluster grows on, and the view follows again.
  await page.click('[data-action="reset"]');
  await fill(40000);
  await page.sleep(1300);
  await fill(60000);
  await page.settled();
  const { dla } = diagrams, options = { ...initialExhibitOptions('dla'), particles: 60000 };
  near(await page.zoom(), zoomLevel(initialClassicView('dla', options)) - dla.startZoom, 0.01, 'the opening view of the larger cluster');
  assert(await markOff() < 8, `The mark of the opening view is ${await markOff()} pixels off`);
});

check('zooms into any cluster, not beside it', async (page) => {
  await page.open();
  await page.pick('dla');
  await page.choose('dla-model', 1);
  await page.settled();
  await page.click('[data-action="auto"]');
  await page.waitFor(() => document.querySelector('[data-action="auto"]').getAttribute('aria-pressed') === 'false', { message: 'The end of the zoom' });
  await page.settled();
  assert(contrast(await page.look()) > 30, 'The picture is empty');
});

check('takes the news of a limit away with the next movement', async (page) => {
  await page.open();
  await page.pick('dejong');
  await page.evaluate(() => {
    const speed = document.querySelector('#auto-speed');
    speed.value = speed.max;
    speed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('[data-action="auto"]');
  const told = () => document.querySelector('#notice').textContent.includes('ここまで') && document.querySelector('#notice').checkVisibility({ opacityProperty: true });
  await page.waitFor(told);
  await page.click('[data-highlight="0"]');
  await page.sleep(700);
  assert.equal(await page.evaluate(told), false);
});

check('keeps the playback in the address', async (page) => {
  await page.open();
  await page.pick('dragon');
  await page.choose('path-playback', 1);
  await page.waitFor(() => new URLSearchParams(location.hash.slice(1)).get('playback') === '1');
  await page.click('[data-action="path-play"]');
  await page.sleep(1500);
  const progress = () => page.evaluate(() => Number(new URLSearchParams(location.hash.slice(1)).get('progress')));
  const first = await progress();
  await page.sleep(1200);
  assert.notEqual(await progress(), first, 'The address stands still');
});

check('keeps a palette that was chosen by hand', async (page) => {
  const chosen = () => page.evaluate(() => document.querySelector('#palettes input:checked').value);
  await page.open();
  // The one that the exhibit has anyway
  await page.evaluate(() => document.querySelectorAll('#palettes input')[1].click());
  const choice = await chosen();
  await page.click('[data-action="in"]');
  await page.view();
  await page.pick('koch');
  await page.view();
  await page.evaluate(() => history.back());
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.mandelbrot.label)}`);
  assert.equal(await chosen(), choice, 'after the Back button');
  await page.open();
  assert.equal(await chosen(), choice, 'after a reload');
});

check('takes a double click in the catalogue for one', async (page) => {
  await page.open();
  for (const name of ['dragon', 'multibrot']) {
    await page.click('[data-action="catalogue"]');
    await page.sleep(300);
    const place = await page.centerOf(`.shelf:not([data-group="recent"]) [data-diagram="${name}"]`);
    await page.click(place);
    await page.click(place, { clickCount: 2 });
    await page.settled();
    assert.equal(await page.name(), diagrams[name].label);
    near(await page.zoom(), 0, 0.01, name);
  }
});

check('returns with the Back button from a tour that is on its way', async (page) => {
  await page.open();
  await page.click('[data-action="in"]');
  const before = await page.view();
  await page.click('.tools [data-action="grand-tour"]');
  await page.sleep(1500);
  await page.evaluate(() => history.back());
  await page.waitFor(() => document.querySelector('#tour-bar').hidden);
  assert.deepEqual(await page.view(), before);
  // A reload in the middle of a zoom goes on from there.
  await page.click('[data-action="auto"]');
  await page.waitFor(() => Number(document.querySelector('#tape').getAttribute('aria-valuenow')) > 1.5);
  await page.sleep(700);
  await page.cdp('Page.reload');
  await page.waitFor(() => document.querySelector('#stage')?.dataset.state === 'settled');
  assert(await page.zoom() > 1, `after the reload: ${await page.zoom()}`);
});

check('keeps in the history what was picked, and gets past a broken link', async (page) => {
  await page.open();
  await page.click('[data-action="julia-pick"]');
  const { center: [x, y], height } = await page.box();
  await page.click([x - 0.1 * height, y - 0.2 * height]);
  await page.settled();
  const julia = await page.view();
  await page.click('[data-action="julia-back"]');
  await page.view();
  await page.evaluate(() => history.back());
  await page.sleep(100);
  assert.deepEqual(await page.view(), julia);
  await page.evaluate(() => { location.hash = '#view=1&diagram=dragon&x='; });
  await page.waitFor(() => document.querySelector('#notice').textContent.includes('リンクを読み取れなかった'));
  await page.view();
  await page.evaluate(() => history.back());
  await page.sleep(100);
  assert.deepEqual(await page.view(), julia);
});

check('saves what was on the stage when the dialog opened, and nothing once cancelled', async (page) => {
  await page.open();
  await page.evaluate(catchDownloads);
  await page.click('[data-action="auto"]');
  await page.click('.tools [data-action="save"]');
  await page.evaluate(() => {
    document.querySelector('#save-sizes [value="screen"]').click();
    // A slow device
    const { toBlob } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.toBlob = function (done, type) {
      toBlob.call(this, (blob) => setTimeout(done, 700, blob), type);
    };
  });
  await page.click('[data-action="save-picture"]');
  await page.sleep(350);
  await page.press('Escape');
  await page.click('.tools [data-action="save"]');
  await page.click('[data-action="save-picture"]');
  await page.waitFor(() => window.downloads.length > 0);
  await page.sleep(800);
  assert.equal(await page.evaluate(() => window.downloads.length), 1);
});

check('keeps the address in step with a solid that turns', async (page) => {
  await page.open();
  await page.pick('menger');
  await page.click('[data-action="auto"]');
  await page.sleep(1500);
  await page.click('[data-action="auto"]');
  const { options: { yaw } } = await page.view();
  await page.click('.tools [data-action="share"]');
  const link = await page.evaluate(() => document.querySelector('#share-link input').value);
  assert.equal(decodeSharedView(new URL(link).hash, diagrams, palettes.length).options.yaw, yaw);
  assert.notEqual(yaw, diagrams.menger.options.yaw.initial);
});

check('forgives a shaky click, a lost release and a key held too long', async (page) => {
  await page.open();
  const { center: [x, y] } = await page.box();
  await page.mouse('mouseMoved', x, y);
  await page.mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
  await page.mouse('mouseMoved', x + 20, y, { buttons: 1 });
  await page.mouse('mouseMoved', x + 40, y);
  const lost = await page.view();
  await page.mouse('mouseMoved', x + 120, y);
  assert.deepEqual(await page.view(), lost, 'No button is pressed');
  await page.mouse('mouseReleased', x + 120, y, { button: 'left', clickCount: 1 });
  await page.evaluate(() => document.querySelector('#view').focus());
  await page.click('[data-action="auto"]');
  await page.sleep(300);
  await page.evaluate(() => document.querySelector('#view').focus());
  for (let index = 0; index < 6; index++) {
    await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, autoRepeat: index > 0 });
  }
  const paused = await page.zoom();
  await page.sleep(300);
  assert.equal(await page.zoom(), paused, 'One press pauses');
  // The button that then says "play" goes on.
  await page.click('[data-action="auto"]');
  await page.sleep(500);
  assert(await page.zoom() > paused + 0.2, 'It goes on');
  await page.click('[data-action="auto"]');
  await page.click('[data-action="reset"]');
  await page.sleep(1300);
  await page.click('[data-action="julia-pick"]');
  await page.mouse('mouseMoved', x - 60, y - 100);
  await page.mouse('mousePressed', x - 60, y - 100, { button: 'left', buttons: 1, clickCount: 1 });
  await page.mouse('mouseMoved', x - 58, y - 100, { buttons: 1 });
  await page.mouse('mouseReleased', x - 58, y - 100, { button: 'left', clickCount: 1 });
  await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams.julia.label)}`);
});

check('moves every playback slider with the keys', async (page) => {
  await page.open();
  for (const [name, id] of [['buddha', 'buddha-samples'], ['dragon', 'path-progress'], ['lorenz', 'trajectory-progress'], ['dla', 'dla-timeline']]) {
    await page.pick(name);
    const start = await page.evaluate((id) => {
      const slider = document.getElementById(id);
      slider.focus();
      return { value: slider.valueAsNumber, text: slider.getAttribute('aria-valuetext'), back: slider.valueAsNumber > slider.min };
    }, id);
    for (let step = 0; step < 5; step++) await page.press(start.back ? 'ArrowLeft' : 'ArrowRight', { text: undefined });
    const end = await page.evaluate((id) => {
      const slider = document.getElementById(id);
      return { value: slider.valueAsNumber, text: slider.getAttribute('aria-valuetext') };
    }, id);
    assert.equal(Math.abs(end.value - start.value), 5, `${name}: ${start.value} → ${end.value}`);
    assert.notEqual(end.text, start.text, name);
  }
});

check('leaves the full screen of a phone on its side', { form: 'side' }, async (page) => {
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'delete Element.prototype.requestFullscreen;' });
  await page.open();
  await page.click('[data-show="palette"]');
  await page.click('[data-action="more"]');
  await page.click('.tools [data-action="fullscreen"]');
  await page.sleep(600);
  assert(await page.evaluate(() => document.querySelector('#room').classList.contains('immersed')));
  assert(!await page.evaluate(() => document.querySelector('#panel').checkVisibility()), 'An open sheet does not stay over the picture');
  // The controls hide when nothing has happened for a while.
  const wake = () => page.evaluate(() => { document.querySelector('#stage').dispatchEvent(new PointerEvent('pointermove', { bubbles: true })); });
  const [x, y] = await page.centerOf('[data-action="more"]');
  assert.equal(await page.evaluate((x, y) => {
    document.querySelector('#stage').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    return document.elementFromPoint(x, y).closest('button')?.dataset.action;
  }, x, y), 'more');
  await wake();
  await page.click('[data-action="more"]');
  await page.click('.tools [data-action="fullscreen"]');
  assert(!await page.evaluate(() => document.querySelector('#room').classList.contains('immersed')));
});

const focusPlace = (page) => page.evaluate(() => {
  const { activeElement: element } = document;
  return element === document.body ? 'nowhere' : element.id || element.dataset.action || element.dataset.show || element.tagName;
});

check('never loses the focus', async (page) => {
  await page.open();
  const use = async (selector) => {
    await page.evaluate((selector) => document.querySelector(selector).focus(), selector);
    await page.press('Enter');
    await page.sleep(80);
    return focusPlace(page);
  };
  assert.equal(await use('#diagram-related button'), 'diagram-name');
  assert.match(await page.text('#announcement'), /、/, 'A screen reader is told the name');
  await page.pick('mandelbrot');
  await page.click('[data-action="julia-pick"]');
  await page.sleep(400);
  await page.evaluate(() => document.querySelector('.notice button').focus());
  await page.press('Enter');
  assert.equal(await focusPlace(page), 'julia-pick');
  await page.evaluate(() => document.querySelector('[data-highlight="0"]').focus());
  await page.press(']');
  assert.equal(await focusPlace(page), 'diagram-name');
  await page.evaluate(() => document.querySelector('#auto-speed').focus());
  await page.press('i');
  assert.equal(await focusPlace(page), 'panel');
  await page.press('i');
  await page.evaluate(() => document.querySelector('#auto-speed').focus());
  await page.press('f');
  await page.sleep(200);
  assert.equal(await focusPlace(page), 'view', 'Full screen hides the panel');
  await page.press('i');
  await page.press('f');
  await page.sleep(200);
  assert(await page.evaluate(() => document.querySelector('#panel').checkVisibility()), 'I does nothing in full screen');
  await page.pick('mandelbrot');
  await page.click('[data-action="julia-pick"]');
  await page.sleep(400);
  assert.equal(await use('#lens'), 'view');
  await page.pick('mandelbrot');
  await page.pick('dla');
  await page.click('[data-action="dla-reset"]');
  assert.equal(await use('[data-action="dla-back"]'), 'dla-back');
  // The narrow layout: the menu, its dialogs, and the sheets.
  await page.resize(853, 667);
  await page.pick('mandelbrot');
  assert.equal(await use('[data-action="more"]'), 'more');
  await page.evaluate(() => document.querySelector('.tools [data-action="help"]').focus());
  await page.press('Escape');
  assert.equal(await focusPlace(page), 'more');
  for (const action of ['save', 'share', 'help']) {
    await use('[data-action="more"]');
    await use(`.tools [data-action="${action}"]`);
    assert(await page.evaluate(() => document.querySelector('dialog[open]') !== null), action);
    await page.press('Escape');
    await page.sleep(80);
    assert.equal(await focusPlace(page), 'more', action);
  }
  assert.equal(await use('[data-show="sights"]'), 'panel');
  await page.press('Tab');
  assert(await page.evaluate(() => document.querySelector('#panel').contains(document.activeElement)), 'Tab leads into the sheet');
  await page.press('Escape');
  assert.equal(await focusPlace(page), 'sights');
  await use('[data-show="sights"]');
  assert.equal(await use('[data-highlight="0"]'), 'sights');
  await use('[data-action="more"]');
  assert.equal(await use('.tools [data-action="grand-tour"]'), 'more');
  assert.equal(await use('[data-action="grand-tour-stop"]'), 'more');
});

check('fits every window and text size', async (page) => {
  await page.open();
  await page.pick('logisticBifurcation');
  const measure = () => page.evaluate(() => {
    const problems = [], { innerWidth: width, innerHeight: height } = window;
    const inside = (selector, room = document.documentElement) => {
      for (const element of document.querySelectorAll(selector)) {
        if (!element.checkVisibility()) continue;
        const box = element.getBoundingClientRect(), outer = room.getBoundingClientRect();
        if (box.left < outer.left - 1 || box.right > outer.right + 1) problems.push(`${selector} reaches from ${box.left.toFixed()} to ${box.right.toFixed()} of ${outer.left.toFixed()} to ${outer.right.toFixed()}`);
      }
    };
    for (const selector of ['.panel', '.turn button', '.title h2', '.gauge', '.reading b', '.reading span', '.tools button', '.topics button', '.tour-bar', '.tour-bar button']) inside(selector);
    inside('.panel button:not(.plain)', document.querySelector('.panel'));
    const { width: wide, height: high } = document.querySelector('#stage').getBoundingClientRect();
    if (wide < Math.min(120, width * 0.3) || high < Math.min(48, height * 0.18)) problems.push(`The picture has ${wide.toFixed()} × ${high.toFixed()}`);
    const name = document.querySelector('.wordmark span'), { width: thick, height: long } = name.getBoundingClientRect();
    if (name.checkVisibility() && thick > 1 && (thick > 40 || long < 100)) problems.push(`The name of the app is ${thick.toFixed()} × ${long.toFixed()}`);
    return problems;
  });
  const found = [];
  for (const [width, height, text = 16] of [
    [1920, 1080], [1440, 900], [1366, 657], [1280, 600], [1093, 520], [1024, 500], [1280, 800, 20], [1280, 800, 24], [1280, 800, 32],
    [820, 1180], [768, 1024], [853, 667], [640, 400], [512, 320], [427, 267], [320, 256],
    [390, 844], [320, 568], [390, 400], [320, 454], [500, 400], [844, 390], [568, 320],
  ]) {
    await page.resize(width, height);
    await page.evaluate((text) => { document.documentElement.style.fontSize = text === 16 ? '' : `${text * 0.875}px`; }, text);
    const topics = await page.evaluate(() => document.querySelector('.topics').checkVisibility()) ? [undefined, 'about', 'settings'] : [undefined];
    for (const topic of topics) {
      if (topic) await page.evaluate((topic) => document.querySelector(`[data-show="${topic}"]`).click(), topic);
      await page.sleep(60);
      found.push(...(await measure()).map((problem) => `${width}×${height}${text === 16 ? '' : ` at ${text} px`}${topic ? ` ${topic}` : ''}: ${problem}`));
      if (topic) await page.evaluate((topic) => document.querySelector(`[data-show="${topic}"]`).click(), topic);
    }
  }
  assert.deepEqual(found, []);
});

check('keeps the bar of the tour in shape', { form: 'phone' }, async (page) => {
  await page.open();
  await page.pick('logisticBifurcation');
  await page.click('[data-action="more"]');
  await page.click('.tools [data-action="grand-tour"]');
  const place = () => page.evaluate(() => {
    const { width, height } = document.querySelector('#tour-bar').getBoundingClientRect(), { x } = document.querySelector('[data-action="grand-tour-skip"]').getBoundingClientRect();
    return { width, height, x };
  });
  const first = await place();
  assert(first.width > 340 && first.height < 110, JSON.stringify(first));
  await page.click('[data-action="grand-tour-skip"]');
  assert.equal((await place()).x, first.x, 'The button stays under the finger');
});

check('tells where an exhibit ends, and what the ruler shows', async (page) => {
  await page.open();
  // The marks of the highlights stand where these lie.
  const marks = await page.evaluate(() => [...document.querySelectorAll('.marks .sight')].map((mark) => {
    const { y, height } = mark.getBoundingClientRect(), tape = document.querySelector('#tape').getBoundingClientRect();
    return tape.y + tape.height / 2 - y - height / 2;
  }));
  diagrams.mandelbrot.highlights.forEach(({ zoom }, index) => {
    if (zoom < 20) near(marks[index], fromOpening('mandelbrot', zoom) / Math.log2(10) * 44, 1.5, `mark ${index}`);
  });
  const [x, y] = await page.centerOf('#tape');
  await page.drag([x, y], [x, y + 120], { steps: 5, every: 12 });
  await page.sleep(3500);
  const words = await page.text('#flag'), zoom = await page.zoom();
  const { sizeComparison } = await import('../src/ui/magnitude.js');
  assert.equal(words, `全体は${sizeComparison(zoom)}`);
  await page.pick('dejong');
  await page.evaluate(() => { document.querySelector('#auto-speed').value = '1'; });
  await page.click('[data-action="auto"]');
  await page.waitFor(() => document.querySelector('[data-action="in"]').getAttribute('aria-disabled') === 'true', { timeout: 8000 });
  await page.waitFor(() => document.querySelector('#notice').classList.contains('shown'));
  await page.press(']');
  assert(!await page.evaluate(() => document.querySelector('#notice').classList.contains('shown')), 'The notice goes with its exhibit');
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="in"]').getAttribute('aria-disabled')), 'false');
});

check('finds a name in all groups, and shows a recording on a phone', { form: 'phone' }, async (page) => {
  await page.open();
  await page.click('.topics [data-action="catalogue"]');
  await page.click('[data-filter="complex"]');
  await page.click('#diagram-search');
  await page.type('コッホ');
  assert.equal(await page.evaluate(() => document.querySelector('[data-filter="all"]').getAttribute('aria-pressed')), 'true');
  assert(await page.evaluate(() => [...document.querySelectorAll('.plate')].some((plate) => plate.checkVisibility())));
  await page.sleep(600);
  assert.match(await page.text('#diagram-count'), /点あります/);
  await page.click('#catalogue [data-close]');
  await page.click('[data-action="more"]');
  await page.click('.tools [data-action="record"]');
  assert(await page.evaluate(() => document.querySelector('[data-action="record"]').checkVisibility() && !document.querySelector('[data-action="save"]').checkVisibility()));
  await page.evaluate(catchDownloads);
  // Stopped at once, the video still has a picture.
  await page.waitFor(() => document.querySelector('[data-action="record"]').textContent.includes('停止'));
  await page.click('.tools [data-action="record"]');
  await page.waitFor(() => window.downloads.length === 1);
});

// --------------------------------------------------------------------------------------------

const [part, parts] = options.shard.split('/').map(Number);
const selected = checks.filter(({ title }) => !wanted.length || wanted.some((text) => title.includes(text)))
  .filter((_, index) => index % parts === part - 1);
assert(selected.length, 'No check has such a name');
const attempts = await createAttempts();
const server = await startServer();
const url = server.url + (options.standalone ? 'fractal-explorer.html' : '');
const queue = [...selected];
const failures = [];

async function work() {
  let chrome, args;
  while (queue.length) {
    const next = queue.shift(), { title, form = 'desktop', reducedMotion, args: wantedArgs = [], run } = next;
    const start = performance.now();
    try {
      if (!chrome || String(args) !== String(wantedArgs)) {
        await chrome?.close();
        chrome = undefined;
        args = wantedArgs;
        chrome = await openChrome({ executable: options.chrome, softwareGl: options['software-gl'], args });
      }
      await chrome.cdp('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
      await chrome.setForm(form, { reducedMotion });
      chrome.problems.length = 0;
      await run(use(chrome, url));
      assert.deepEqual(problemsOf(chrome), [], 'The page reports problems');
      console.log(`✔ ${title} (${((performance.now() - start) / 1000).toFixed(1)} s${attempts.pass(title)})`);
    } catch (error) {
      console.log(`✖ ${title}\n    ${(options.verbose ? error.stack : error.message).split('\n').slice(0, 12).join('\n    ')}`);
      if (chrome?.problems.length) console.log(`    page: ${chrome.problems.slice(0, 3).join('\n    ').slice(0, 1200)}`);
      if (await attempts.isRepeated(title, error, chrome, problemsOf(chrome))) queue.push(next);
      else failures.push(title);
      // A page that hangs must not spoil the next check.
      await chrome?.close().catch(() => {});
      chrome = undefined;
    }
  }
  await chrome?.close();
}

await Promise.all(Array.from({ length: Math.min(Number(options.jobs), selected.length) }, work));
server.close();
console.log(failures.length ? `${failures.length} of ${selected.length} checks failed` : `All ${selected.length} checks passed${attempts.summary}`);
process.exitCode = failures.length ? 1 : 0;
