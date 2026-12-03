import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { diagrams as diagramCatalog } from '../src/diagrams/diagram-catalog.js';

export const exhibitNames = Object.keys(diagramCatalog);

function installExhibitObservers() {
  window.exhibitFrames = {};
  window.addEventListener('pointerdown', (event) => { window.exhibitPointerId = event.pointerId; }, true);
  window.exhibitPaint = (name, preview) => {
    if (!preview) {
      const frame = window.exhibitFrames[name];
      window.exhibitFrames[name] = { count: (frame?.count ?? 0) + 1, time: performance.now() };
    }
  };
  window.sampleExhibitCanvas = (selector) => {
    const canvas = document.querySelector(selector);
    const context = canvas.getContext('2d');
    if (!context) return 0;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      if (colors.size >= 16) break;
    }
    return colors.size;
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download !== 'fractal.png') return click.call(this);
    window.pngResult = null;
    fetch(this.href).then((response) => response.blob()).then(async (blob) => {
      const image = await createImageBitmap(blob);
      window.pngResult = [blob.type, image.width, image.height];
      image.close();
    });
  };
}

export async function runExhibitSmoke({ cdp, evaluate, waitFor, drive, startRecording, stopRecording,
  verifyPlayback, diagrams, viewport, recording, standalone, duration, highlight }) {
  await evaluate(`(${installExhibitObservers})()`);
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const select = async (name) => {
    if (await evaluate(`document.querySelector('[data-diagram=${name}]').ariaPressed === 'true'`)) return click('[data-action=reset]');
    return click(`[data-diagram=${name}]`);
  };
  const count = (name) => `window.exhibitFrames.${name}?.count ?? 0`;
  const afterPaint = async (name, action) => {
    const before = await evaluate(count(name));
    await action();
    await waitFor(`(${count(name)}) > ${before}`);
  };
  const readSharedHash = `(() => {
    document.querySelector('[data-action=share]').click();
    return new URL(document.querySelector('#share-link input').value).hash;
  })()`;
  const share = () => evaluate(readSharedHash);
  const waitForSharedView = (condition) => waitFor(`(() => {
    const view = new URLSearchParams((${readSharedHash}).slice(1));
    return ${condition};
  })()`);
  const displayStage = () => evaluate('document.querySelector("#stage").scrollIntoView({ block: "center" })');
  const dragMouseBy = async (dx, dy, captureFrame = false) => {
    await displayStage();
    await waitFor(`(() => {
      const canvas = document.querySelector('#view');
      const { left, top, width, height } = canvas.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2) === canvas;
    })()`);
    const point = await evaluate(`(() => {
      const { left, top, width, height } = document.querySelector('#view').getBoundingClientRect();
      return { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
    })()`);
    const moved = { x: point.x + dx, y: point.y + dy };
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
    try {
      await waitFor(`document.querySelector('#view').classList.contains('dragging')`);
      // Match the input benchmark and dispatch the move with the captured pointer ID.
      return await evaluate(`new Promise((resolve) => {
        document.querySelector('#view').dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, pointerId: window.exhibitPointerId, pointerType: 'mouse', buttons: 1,
          clientX: ${moved.x}, clientY: ${moved.y},
        }));
        requestAnimationFrame(() => resolve(${captureFrame ? `document.querySelector('#classic-view').toDataURL()` : 'null'}));
      })`);
    } finally {
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...moved, button: 'left', clickCount: 1 });
    }
  };
  const change = (selector, value) => evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event(input.type === 'range' ? 'input' : 'change', { bubbles: true }));
  })()`);
  if (diagrams.includes('ford')) {
    await change('#diagram-filter', 'geometry');
    assert(await evaluate('document.querySelector("[data-diagram=bloom]").hidden && !document.querySelector("[data-diagram=ford]").hidden'));
    await change('#diagram-filter', 'all');
  }

  if (diagrams.includes('julia')) {
    await afterPaint('mandelbrot', () => select('mandelbrot'));
    await afterPaint('mandelbrot', () => click('[data-highlight]'));
    const original = await share();
    await click('[data-action=julia-pick]');
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert(await evaluate('document.activeElement === document.querySelector("[data-action=julia-pick][aria-pressed=false]")'),
      'Escape did not cancel Julia picking and restore focus');
    await afterPaint('julia', async () => {
      await click('[data-action=julia-pick]');
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    });
    const centered = new URLSearchParams((await share()).slice(1));
    const source = new URLSearchParams(original.slice(1));
    assert.deepEqual(['cx', 'cy', 'cl'].map((key) => centered.get(key)), ['x', 'y', 'level'].map((key) => source.get(key)));
    await afterPaint('mandelbrot', () => click('[data-action=julia-back]'));
    assert.equal(await share(), original, 'Returning after keyboard picking changes the Mandelbrot camera');
    await afterPaint('julia', async () => {
      await click('[data-action=julia-pick]');
      await displayStage();
      const point = await evaluate(`(() => {
        const { left, top, width, height } = document.querySelector('#view').getBoundingClientRect();
        return { x: left + width * 0.53, y: top + height * 0.45 };
      })()`);
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    });
    const options = new URLSearchParams((await share()).slice(1));
    const originalOptions = new URLSearchParams(original.slice(1));
    assert.equal(options.get('diagram'), 'julia');
    assert.equal(options.get('cl'), originalOptions.get('level'));
    assert.notEqual(options.get('cx'), originalOptions.get('x'));
    await afterPaint('mandelbrot', () => click('[data-action=julia-back]'));
    assert.equal(await share(), original, 'Returning changes the Mandelbrot camera');
    if (viewport === 'mobile') {
      await displayStage();
      const center = await evaluate(`(() => {
        const { left, top, width, height } = document.querySelector('#view').getBoundingClientRect();
        return { x: left + width / 2, y: top + height / 2 };
      })()`);
      const fingers = (distance) => [center.x - distance, center.x + distance].map((x, id) => ({ x, y: center.y, id }));
      await afterPaint('mandelbrot', async () => {
        await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(24) });
        await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(54) });
        await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      });
      const zoom = (hash) => {
        const params = new URLSearchParams(hash.slice(1));
        return Number(params.get('level')) + Number(params.get('phase'));
      };
      assert(zoom(await share()) > zoom(original), 'Pinching did not change the magnification');
    }
  }

  for (const diagram of diagrams) {
    await afterPaint(diagram, () => select(diagram));
    await waitFor(`sampleExhibitCanvas('[data-diagram=${diagram}] canvas') > 1`);
    if (diagramCatalog[diagram].pattern === undefined) {
      assert(await evaluate(`sampleExhibitCanvas('#classic-view') > 1`), `${diagram} drew a blank initial image`);
    }
    for (let index = 0; index < 2; index++) {
      await afterPaint(diagram, () => click(`[data-highlight]:nth-of-type(${index + 1})`));
      assert(await evaluate('document.querySelector("#message").hidden'), `${diagram} failed at highlight ${index + 1}`);
    }
    if (diagram === diagrams[0]) {
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      await click('[data-highlight]');
      await waitFor('!document.querySelector("[data-action=tour]").hidden');
      await click('[data-action=tour]');
      assert.equal(await evaluate('document.querySelector("[data-action=tour]").textContent'), '移動を再開');
      const pausedView = await share();
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))');
      assert.equal(await share(), pausedView, 'The camera changed while the tour was paused');
      await click('[data-action=tour]');
      assert.equal(await evaluate('document.querySelector("[data-action=tour]").textContent'), '一時停止');
      await displayStage();
      await drive('drag');
      assert(await evaluate('document.querySelector("[data-action=tour]").hidden'), 'Dragging did not interrupt the tour');
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    }
    await afterPaint(diagram, () => click('[data-palette="7"]'));
    if (diagram === 'julia') await afterPaint(diagram, () => change('#julia-preset', '1'));
    if (diagram === 'julia') {
      for (const preset of ['3', '4']) {
        await afterPaint(diagram, () => change('#julia-preset', preset));
        assert.notEqual(new URLSearchParams((await share()).slice(1)).get('cx'), null);
      }
    }
    if (diagram === 'multibrot' || diagram === 'newton') {
      await afterPaint(diagram, () => change('#iteration-degree', '5'));
      assert.equal(new URLSearchParams((await share()).slice(1)).get(diagram === 'newton' ? 'degree' : 'power'), '5');
    }
    if (diagram === 'buddha') {
      const previous = Number(new URLSearchParams((await share()).slice(1)).get('samples'));
      await click('[data-action=buddha-play]');
      await waitFor(`parseInt(document.querySelector('#buddha-samples').value) > ${previous}`);
      await afterPaint(diagram, () => click('[data-action=buddha-play]'));
      assert(Number(new URLSearchParams((await share()).slice(1)).get('samples')) > previous);
    }
    if (diagram === 'plant') {
      for (const preset of ['1', '2']) await afterPaint(diagram, () => change('#plant-preset', preset));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('preset'), '2');
    }
    if (diagram === 'automaton') {
      await afterPaint(diagram, () => change('#automaton-rule', '150'));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('rule'), '150');
    }
    if (['penrose', 'pinwheel', 'inversion'].includes(diagram)) {
      for (const mode of diagram === 'penrose' ? ['0', '1'] : [undefined]) {
        await afterPaint(diagram, () => click('[data-action=reset]'));
        if (mode !== undefined) {
          await afterPaint(diagram, () => change('#penrose-mode', mode));
          assert.equal(new URLSearchParams((await share()).slice(1)).get('mode'), mode);
        }
        const before = await evaluate(`document.querySelector('#classic-view').toDataURL()`);
        const during = await dragMouseBy(24, 16, true);
        await sleep(120);
        const after = await evaluate(`document.querySelector('#classic-view').toDataURL()`);
        assert(before !== during, `${diagram} did not pan while dragging (mode ${mode})`);
        assert(during === after, `${diagram} changed its pattern after the drag (mode ${mode})`);
      }
      if (highlight && diagram === 'penrose') await afterPaint(diagram, () => change('#penrose-mode', '0'));
    }
    if (diagram === 'dragon') await afterPaint(diagram, () => change('#path-generation', '10'));
    if (diagram === 'gosper') {
      const { min, max } = diagramCatalog.gosper.options.generation;
      const view = new URLSearchParams((await share()).slice(1));
      view.set('generation', max);
      view.set('progress', '0.99');
      for (const [mode, expected] of [[1, max], [2, min]]) {
        view.set('playback', mode);
        await afterPaint(diagram, () => evaluate(`history.replaceState(null, '', location.href.split('#')[0]); location.hash = ${JSON.stringify(`#${view}`)};`));
        assert.equal(await evaluate('Number(document.querySelector("#path-playback").value)'), mode);
        await click('[data-action=path-play]');
        await waitForSharedView(`Number(view.get('generation')) === ${expected} && Number(view.get('progress')) < 0.99`);
        await click('[data-action=path-play]');
        const paused = new URLSearchParams((await share()).slice(1));
        assert.equal(Number(paused.get('generation')), expected);
        assert(Number(paused.get('progress')) < 0.99, 'The next pass did not start');
      }
    }
    if (['hilbert', 'moore', 'peano', 'levy'].includes(diagram)) {
      await afterPaint(diagram, () => change('#path-generation', '2'));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('generation'), '2');
    }
    if (diagram === 'ford') {
      await change('#ford-numerator', '13');
      await change('#ford-denominator', '21');
      await afterPaint(diagram, () => click('#ford-options button'));
      assert(Number(new URLSearchParams((await share()).slice(1)).get('level')) >= 7);
    }
    if (diagram === 'pythagoras') await afterPaint(diagram, () => change('#tree-angle', '37'));
    if (diagram === 'flame') await afterPaint(diagram, () => change('#flame-preset', '1'));
    if (diagramCatalog[diagram].solid) {
      if (diagram === 'menger' && await evaluate('document.querySelector("[data-action=sponge-inside]").ariaPressed === "false"')) {
        await click('[data-action=sponge-inside]');
      }
      await afterPaint(diagram, () => change('#sponge-depth', '3'));
      if (diagram === 'menger') {
        assert(await evaluate(`sampleExhibitCanvas('#classic-view') > 1`), 'The sponge interior is blank');
      }
      const camera = async () => new URLSearchParams((await share()).slice(1));
      const initial = await camera();
      assert.equal(initial.get('depth'), '3');
      await afterPaint(diagram, () => dragMouseBy(0, 40));
      const dragged = await camera();
      assert(Number(dragged.get('pitch')) > Number(initial.get('pitch')), `Dragging down should increase the ${diagram} pitch`);
      assert(Math.abs(Number(dragged.get('yaw')) - Number(initial.get('yaw'))) < 1e-12);
      await evaluate(`document.querySelector('#view').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`);
      assert(Number((await camera()).get('pitch')) < Number(dragged.get('pitch')), 'ArrowUp should retain its pitch direction');
    }
    if (diagram === 'dla') {
      await change('#dla-seed', '207');
      await click('[data-action=dla-reset]');
      await waitFor('document.querySelector("#dla-particles").value === "1 粒子"');
      await click('[data-action=dla-play]');
      await waitFor('parseInt(document.querySelector("#dla-particles").value) > 30');
      await afterPaint(diagram, () => click('[data-action=dla-play]'));
      for (const shape of ['1', '2']) {
        await afterPaint(diagram, () => change('#dla-shape', shape));
        assert.equal(new URLSearchParams((await share()).slice(1)).get('shape'), shape);
      }
      await click('[data-action=dla-play]');
      await waitFor('Number(document.querySelector("#dla-particles").value.match(/[0-9]+/)?.[0]) > 30');
      await afterPaint(diagram, () => click('[data-action=dla-play]'));
    }

    const oldDownload = recording ? await startRecording() : null;
    if (oldDownload !== null && diagram === 'dla') await click('[data-action=dla-play]');
    if (diagramCatalog[diagram].options?.progress) {
      const initialProgress = new URLSearchParams((await share()).slice(1)).get('progress');
      await click('[data-action=path-play]');
      await waitForSharedView(`view.get('progress') !== ${JSON.stringify(initialProgress)} &&
        Number(view.get('progress')) > 0 && Number(view.get('progress')) < 1`);
      await click('[data-action=path-play]');
      const progress = Number(new URLSearchParams((await share()).slice(1)).get('progress'));
      assert(progress > 0 && progress < 1, `${diagram} did not pause midway`);
    }
    const startingView = highlight === 'initial' ? '[data-action=reset]' : `[data-highlight]:nth-of-type(${highlight})`;
    if (highlight) await afterPaint(diagram, () => click(startingView));
    await displayStage();
    const raster = diagramCatalog[diagram].raster;
    const waitForFinalFrame = () => waitFor(`window.exhibitFrames.${diagram}?.time >= benchLastInput()`);
    const timeToFinalFrame = () => evaluate(`Math.max(0, (window.exhibitFrames.${diagram}?.time ?? 0) - benchLastInput())`);
    const before = await evaluate(count(diagram));
    await evaluate('startBench()');
    await drive('drag');
    let dragSettle;
    if (highlight) {
      await waitForFinalFrame();
      if (raster) dragSettle = +(await timeToFinalFrame()).toFixed(1);
      await afterPaint(diagram, () => click(startingView));
    }
    await drive('zoom');
    if (oldDownload !== null && diagram === 'dla') await click('[data-action=dla-play]');
    await waitFor(`(${count(diagram)}) > ${before}`);
    await waitForFinalFrame();
    const { drag, zoom, recordCopies } = await evaluate('endBench()');
    const settle = await timeToFinalFrame();
    if (recording) {
      await sleep(400);
      try {
        await stopRecording(oldDownload);
      } catch (error) {
        throw new Error(`${diagram} failed to save recording (${recordCopies} Canvas copies)`, { cause: error });
      }
      const playback = await evaluate(`(${verifyPlayback})(${diagramCatalog[diagram].pattern !== undefined})`);
      assert(playback.seconds > 0.3, `${diagram} saved an empty recording`);
      if (diagram === 'dla') assert(playback.motion > 0.02, 'The DLA recording did not capture changing frames');
    }
    const samples = Math.ceil(duration / 33);
    assert.equal(drag.length, samples, `${diagram} drag input count`);
    assert.equal(zoom.length, samples, `${diagram} zoom input count`);

    await evaluate('window.pngResult = null');
    await click('[data-action=png]');
    await waitFor('window.pngResult?.[0] === "image/png"');
    const [,, h] = await evaluate('window.pngResult');
    assert(h >= 200, `${diagram} saved a thumbnail instead of the main canvas`);
    const hash = await share();
    await afterPaint(diagram, () => evaluate(`history.replaceState(null, '', location.href.split('#')[0]); location.hash = ${JSON.stringify(hash)};`));
    assert.equal(await share(), hash, `${diagram} did not restore the shared state`);
    const p95 = (data) => +data.toSorted((a, b) => a - b)[Math.ceil(data.length * 0.95) - 1].toFixed(1);
    console.log(JSON.stringify({ viewport, standalone, diagram, recording, highlight, dragP95: p95(drag), zoomP95: p95(zoom),
      dragSettleMs: dragSettle, settleMs: raster ? +settle.toFixed(1) : null, samples }));
  }
}

export async function verifySolidFallback({ cdp, evaluate, waitFor, url, diagrams }) {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...options);
    };
  }` });
  await cdp('Page.navigate', { url });
  for (const name of diagrams.filter((name) => diagramCatalog[name].solid)) {
    await waitFor(`Boolean(document.querySelector('[data-diagram=${name}]:enabled'))`);
    await evaluate(`document.querySelector('[data-diagram=${name}]').click()`);
    await waitFor('!document.querySelector("#message").hidden && document.querySelector("#message-text").textContent.includes("WebGL 2")');
    await evaluate('document.querySelector("[data-diagram=koch]").click()');
    await waitFor('document.querySelector("#message").hidden && document.querySelector("[data-diagram=koch]").ariaPressed === "true"');
  }
  console.log('WebGL-disabled selection and recovery passed.');
}
