import assert from 'node:assert/strict';
import { diagrams } from '../../src/diagrams/diagram-catalog.js';
import { palettes } from '../../src/rendering/palettes.js';
import { decodeSharedView } from '../../src/view/shared-view.js';

// What a page in Chrome has reported, without what Chrome says about drawing in software.
export const problemsOf = (page) => (page?.problems ?? []).filter((text) => !/favicon|GPU stall|Automatic fallback to software WebGL/.test(text));

// What the checks have in common: a page in Chrome, as openChrome() returns it, with
// functions that know the explorer.
export function use(page, url) {
  const stage = {
    state: () => page.evaluate(() => document.querySelector('#stage').dataset.state),
    zoom: () => page.evaluate(() => Number(document.querySelector('#tape').getAttribute('aria-valuenow'))),
    name: () => page.evaluate(() => document.querySelector('#diagram-name').textContent),
    text: (selector) => page.evaluate((selector) => document.querySelector(selector)?.innerText, selector),
    // A change reaches the picture with the next frame, so the state counts only after that.
    async settled(timeout) {
      await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); }));
      const state = await page.waitFor(() => {
        const { state } = document.querySelector('#stage').dataset;
        return ['settled', 'failed'].includes(state) && state;
      }, { timeout, message: 'A finished picture' });
      assert.equal(state, 'settled', 'The page has given up the picture');
    },
    box: () => page.evaluate(() => {
      const { x, y, width, height } = document.querySelector('#stage').getBoundingClientRect();
      return { x, y, width, height, center: [x + width / 2, y + height / 2] };
    }),
    // The view that the address tells, once everything is at rest and it has followed.
    async view() {
      let hash;
      for (let last; ; last = hash) {
        await stage.settled();
        hash = await page.evaluate(() => location.hash);
        if (hash && hash === last) break;
        await page.sleep(600);
      }
      const shared = decodeSharedView(hash, diagrams, palettes.length);
      assert(shared, `The address has no view: ${hash.slice(0, 200)}`);
      return shared;
    },
    // The stage as PNG.
    async picture() {
      const { x, y, width, height } = await stage.box();
      return page.screenshot({ clip: { x, y, width, height, scale: 1 } });
    },
    // A small copy of what is seen, for comparisons: [red, green, blue] for every point.
    async look(columns = 48, rows = 32) {
      const data = (await stage.picture()).toString('base64');
      return page.evaluate(async (data, columns, rows) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const context = Object.assign(document.createElement('canvas'), { width: columns, height: rows }).getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, columns, rows);
        const { data: bytes } = context.getImageData(0, 0, columns, rows);
        return Array.from({ length: columns * rows }, (_, index) => [bytes[4 * index], bytes[4 * index + 1], bytes[4 * index + 2]]);
      }, data, columns, rows);
    },
    // The controls that a screen reader would find without a name.
    async nameless() {
      const { nodes } = await page.cdp('Accessibility.getFullAXTree');
      const roles = new Set(['button', 'slider', 'textbox', 'searchbox', 'spinbutton', 'combobox', 'radio', 'checkbox', 'link', 'dialog']);
      return nodes.filter(({ ignored, role, name }) => !ignored && roles.has(role?.value) && !name?.value).map(({ role }) => role.value);
    },
    async pick(name) {
      await page.evaluate(() => document.querySelector('[data-action="catalogue"]').click());
      await page.evaluate((name) => document.querySelector(`.shelf:not([data-group="recent"]) [data-diagram="${name}"]`).click(), name);
      await page.waitFor(`document.querySelector('#diagram-name').textContent === ${JSON.stringify(diagrams[name].label)}`);
      await stage.settled();
    },
    // The settings of the exhibit with a few choices, as [id, value] for each of them. Some
    // are menus, others rows of buttons.
    choices: () => page.evaluate(() => [
      ...[...document.querySelectorAll('#exhibit-controls select')].flatMap(({ id, options }) => [...options].map(({ value }) => [id, value])),
      ...[...document.querySelectorAll('#exhibit-controls input[type="radio"]')].map(({ name, value }) => [name, value]),
    ]),
    choose: (id, value) => page.evaluate((id, value) => {
      const menu = document.getElementById(id);
      if (!menu) return document.getElementById(`${id}-${value}`).click();
      menu.value = value;
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    }, id, value),
    async open(hash = '') {
      await page.open(url + hash);
      await page.waitFor(() => document.querySelector('#stage')?.dataset.state === 'settled', { message: 'The first picture' });
    },
  };
  return { ...page, ...stage, url };
}

// The mean difference between two looks, from 0 to 255.
export const difference = (first, second) => first.reduce((sum, color, index) =>
  sum + color.reduce((part, value, channel) => part + Math.abs(value - second[index][channel]), 0) / 3, 0) / first.length;
// How far the light and the dark parts of a look are apart, from 0 to 255.
export const contrast = (pixels) => {
  const lights = pixels.map(([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b).sort((a, b) => a - b);
  return lights[Math.floor(lights.length * 0.98)] - lights[Math.floor(lights.length * 0.02)];
};
