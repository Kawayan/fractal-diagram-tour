import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { diagrams as diagramCatalog } from '../src/diagrams/diagram-catalog.js';
import { planGrandTour } from '../src/ui/grand-tour.js';
import { flows } from '../src/diagrams/flows.js';

export const exhibitNames = Object.keys(diagramCatalog);
export const isSolidExhibit = (name) => Boolean(diagramCatalog[name]?.solid);
const isTrajectory = (name) => Boolean(diagramCatalog[name]?.trajectory);

function installExhibitObservers() {
  window.exhibitFrames = {};
  window.addEventListener('pointerdown', (event) => { window.exhibitPointerId = event.pointerId; }, true);
  window.exhibitPaint = (name, preview, job) => {
    if (name === 'gumowskiMira' && preview) {
      const canvas = document.querySelector('#classic-view');
      window.gumowskiMiraNativePreview = job.width === canvas.width && job.height === canvas.height;
    }
    if (!preview) {
      const frame = window.exhibitFrames[name];
      window.exhibitFrames[name] = {
        count: (frame?.count ?? 0) + 1, time: performance.now(),
        width: job?.width, height: job?.height, particles: job?.options?.particles,
        compare: job?.options?.compare, highlightFrom: job?.options?.highlightFrom,
        mu: job?.options?.mu,
      };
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
  const dragMouseBy = async (dx, dy, captureFrame = false, immediateDiagram) => {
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
        const diagram = ${JSON.stringify(immediateDiagram)};
        const before = window.exhibitFrames[diagram]?.count;
        document.querySelector('#view').dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, pointerId: window.exhibitPointerId, pointerType: 'mouse', buttons: 1,
          clientX: ${moved.x}, clientY: ${moved.y},
        }));
        if (diagram && window.exhibitFrames[diagram]?.count !== before + 1) {
          throw Error('Expected one draw while handling the drag');
        }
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

  if (diagrams.includes('maskit')) {
    await afterPaint('maskit', () => select('maskit'));
    const clickStage = async (fraction) => {
      await displayStage();
      const point = await evaluate(`(() => {
        const { left, top, width, height } = document.querySelector('#view').getBoundingClientRect();
        return { x: left + width * 0.5, y: top + height * ${fraction} };
      })()`);
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    // A point below the boundary keeps picking, and a point inside opens its limit set.
    await click('[data-action=maskit-pick]');
    await clickStage(0.9);
    assert(await evaluate('document.querySelector("[data-action=maskit-pick]").ariaPressed === "true" && document.querySelector("#julia-pick-hint").textContent.includes("境界より上")'),
      'Picking below the Maskit boundary should ask for another point');
    await afterPaint('kleinian', () => clickStage(0.15));
    const picked = new URLSearchParams((await share()).slice(1));
    assert.equal(picked.get('diagram'), 'kleinian');
    assert.equal(picked.get('preset'), '3');
    assert(Number(picked.get('my')) > 2000000, `The picked μ should lie high in the slice: ${picked.get('my')}`);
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

  if (diagrams.includes('koch')) {
    // Search by name; Enter opens the only match. Picked exhibits are listed newest first.
    const search = (query) => evaluate(`(() => {
      const input = document.querySelector('#diagram-search');
      input.value = ${JSON.stringify(query)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return [...document.querySelectorAll('[data-diagram]')].filter((button) => !button.hidden)
        .toSorted((a, b) => Number(a.style.order) - Number(b.style.order)).map((button) => button.dataset.diagram);
    })()`);
    assert.deepEqual(await search('こっほ'), ['koch', 'kochline', 'kochisland']);
    assert.deepEqual(await search('zzz'), []);
    assert.equal(await evaluate('document.querySelector("#diagram-empty").textContent'), '該当する図形はありません。');
    assert.deepEqual(await search('コッホ 曲線'), ['kochline']);
    await afterPaint('kochline', () => evaluate(`document.querySelector('#diagram-search')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`));
    await search('');
    await afterPaint('koch', () => select('koch'));
    await change('#diagram-filter', 'recent');
    // Earlier checks may have picked other exhibits before these two.
    assert.deepEqual((await search('')).slice(0, 2), ['koch', 'kochline']);
    await change('#diagram-filter', 'all');
  }

  if (diagrams.includes('koch')) {
    // The grand tour starts at the shown exhibit, then moves on to the next group.
    const stops = planGrandTour();
    const shown = await evaluate('document.querySelector("[data-diagram][aria-pressed=true]").dataset.diagram');
    const first = Math.max(0, stops.findIndex((stop) => stop.diagram === shown));
    const status = 'document.querySelector("#grand-tour-status").textContent';
    const pressed = 'document.querySelector("[data-diagram][aria-pressed=true]").dataset.diagram';
    await click('[data-action=grand-tour]');
    await waitFor(`${status}.startsWith(${JSON.stringify(`${first + 1} / ${stops.length}`)})`);
    assert.equal(await evaluate(pressed), stops[first].diagram);
    assert(await evaluate('document.querySelector("[data-action=tour]").hidden'), 'The grand tour shows its own pause button');
    await click('[data-action=grand-tour-skip]');
    await waitFor(`${status}.startsWith(${JSON.stringify(`${first + 2} / `)}) && ${pressed} === ${JSON.stringify(stops[first + 1].diagram)}`);
    await click('[data-action=grand-tour-pause]');
    assert(await evaluate(`${status}.endsWith('（一時停止中）')`));
    const pausedView = await share();
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))');
    assert.equal(await share(), pausedView, 'The camera moved while the grand tour was paused');
    await click('[data-action=grand-tour-pause]');
    assert(!(await evaluate(`${status}.endsWith('（一時停止中）')`)));
    await displayStage();
    await drive('drag');
    assert.equal(await evaluate('document.querySelector("[data-action=grand-tour]").ariaPressed'), 'false',
      'Dragging did not end the grand tour');
  }

  for (const diagram of diagrams) {
    await afterPaint(diagram, () => select(diagram));
    await waitFor(`sampleExhibitCanvas('[data-diagram=${diagram}] canvas') > 1`);
    if (diagramCatalog[diagram].pattern === undefined) {
      assert(await evaluate(`sampleExhibitCanvas('#classic-view') > 1`), `${diagram} drew a blank initial image`);
    }
    if (diagram === 'logisticBifurcation') {
      assert(await evaluate(`(() => {
        const { width, height } = document.querySelector('#classic-view');
        const context = document.querySelector('#classic-view').getContext('2d');
        const x = Math.floor(width / 6), y = Math.floor(height / 6);
        const pixels = context.getImageData(x, y, x * 4, y * 4).data;
        const colors = new Uint32Array(pixels.buffer);
        return colors.some((color) => color !== colors[0]);
      })()`), 'The default camera should frame the branches inside the plot');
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
    if (['penrose', 'pinwheel', 'ammannBeenker', 'inversion'].includes(diagram)) {
      for (const mode of diagram === 'penrose' ? ['0', '1'] : [undefined]) {
        await afterPaint(diagram, () => click('[data-action=reset]'));
        if (mode !== undefined) {
          await afterPaint(diagram, () => change('#penrose-mode', mode));
          assert.equal(new URLSearchParams((await share()).slice(1)).get('mode'), mode);
        }
        const before = await evaluate(`document.querySelector('#classic-view').toDataURL()`);
        const during = await dragMouseBy(24, 16, true, diagram === 'ammannBeenker' ? diagram : undefined);
        await sleep(120);
        const after = await evaluate(`document.querySelector('#classic-view').toDataURL()`);
        assert(before !== during, `${diagram} did not pan while dragging (mode ${mode})`);
        assert(during === after, `${diagram} changed its pattern after the drag (mode ${mode})`);
      }
      if (highlight && diagram === 'penrose') await afterPaint(diagram, () => change('#penrose-mode', '0'));
    }
    if (diagramCatalog[diagram].drawOnInput === 'always') {
      assert(await evaluate(`(() => {
        const surface = document.querySelector('#view');
        const { left, top, width, height } = surface.getBoundingClientRect();
        const canvas = document.querySelector('#classic-view');
        const size = [canvas.width, canvas.height];
        const before = window.exhibitFrames.${diagram}.count;
        surface.dispatchEvent(new WheelEvent('wheel', {
          deltaY: -74, clientX: left + width / 2, clientY: top + height / 2, bubbles: true, cancelable: true,
        }));
        return window.exhibitFrames.${diagram}.count === before + 1 &&
          (${isTrajectory(diagram)} || (canvas.width === size[0] && canvas.height === size[1]));
      })()`), `${diagram} should handle wheel input with one immediate draw`);
    }
    if (diagram === 'takagi') {
      const { initial, min, max } = diagramCatalog.takagi.options.terms;
      const selected = new URLSearchParams((await share()).slice(1));
      assert.equal(selected.get('terms'), String(initial));
      await afterPaint(diagram, () => change('#takagi-terms', String(min)));
      selected.set('terms', min);
      assert.equal(await share(), `#${selected}`, 'Changing Takagi terms moved the camera');
      const firstTerm = await evaluate(`document.querySelector('#classic-view').toDataURL()`);
      await afterPaint(diagram, () => change('#takagi-terms', String(max)));
      selected.set('terms', max);
      assert.equal(await share(), `#${selected}`, 'Changing Takagi terms moved the camera');
      assert.notEqual(await evaluate(`document.querySelector('#classic-view').toDataURL()`), firstTerm,
        'Changing Takagi terms did not change the graph');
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
        await waitFor(`(() => {
          const view = new URLSearchParams((${readSharedHash}).slice(1));
          if (Number(view.get('generation')) !== ${expected} || Number(view.get('progress')) >= 0.99) return false;
          document.querySelector('[data-action=path-play]').click();
          return true;
        })()`);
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
    if (diagram === 'gumowskiMira') {
      const { initial, choices } = diagramCatalog.gumowskiMira.options.mu;
      const selected = new URLSearchParams((await share()).slice(1));
      assert.equal(selected.get('mu'), String(initial));
      for (const mu of Object.keys(choices)) {
        await afterPaint(diagram, () => change('#gumowski-mira-mu', mu));
        assert.equal(await evaluate('window.exhibitFrames.gumowskiMira.mu'), Number(mu));
        selected.set('mu', mu);
        assert.equal(await share(), `#${selected}`, 'Changing μ moved the camera');
        assert(await evaluate('sampleExhibitCanvas("#classic-view") > 1'), `μ = ${mu} drew a blank image`);
      }
    }
    if (diagram === 'turing') {
      await afterPaint(diagram, () => change('#turing-kind', '1'));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('kind'), '1');
    }
    if (diagram === 'hyperbolic') {
      await afterPaint(diagram, () => change('#hyperbolic-tiling', '2'));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('tiling'), '2');
    }
    if (diagram === 'kleinian') {
      for (const preset of ['1', '2']) await afterPaint(diagram, () => change('#kleinian-preset', preset));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('preset'), '2');
    }
    if (diagram === 'quatjulia') {
      await afterPaint(diagram, () => change('#solid-slice', '40'));
      assert.equal(new URLSearchParams((await share()).slice(1)).get('slice'), '40');
      assert.equal(await evaluate('document.querySelector("#solid-slice-value").textContent'), 'w = 0.40');
    }
    if (diagramCatalog[diagram].solid) {
      if (diagram === 'menger' && await evaluate('document.querySelector("[data-action=sponge-inside]").ariaPressed === "false"')) {
        await click('[data-action=sponge-inside]');
      }
      if (diagramCatalog[diagram].options.depth) await afterPaint(diagram, () => change('#sponge-depth', '3'));
      if (diagram === 'menger') {
        assert(await evaluate(`sampleExhibitCanvas('#classic-view') > 1`), 'The sponge interior is blank');
      }
      const camera = async () => new URLSearchParams((await share()).slice(1));
      const initial = await camera();
      if (diagramCatalog[diagram].options.depth) assert.equal(initial.get('depth'), '3');
      await afterPaint(diagram, () => dragMouseBy(0, 40));
      const dragged = await camera();
      assert(Number(dragged.get('pitch')) > Number(initial.get('pitch')), `Dragging down should increase the ${diagram} pitch`);
      assert(Math.abs(Number(dragged.get('yaw')) - Number(initial.get('yaw'))) < 1e-12);
      await evaluate(`document.querySelector('#view').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`);
      assert(Number((await camera()).get('pitch')) < Number(dragged.get('pitch')), 'ArrowUp should retain its pitch direction');
    }
    if (isTrajectory(diagram)) {
      // The slider moves in steps of 0.1 time units; the middle is half the shown time.
      const half = flows[diagram].duration * 5;
      await afterPaint(diagram, () => change('#trajectory-progress', String(half)));
      assert.equal(await evaluate('document.querySelector("#trajectory-progress-value").textContent'), `t = ${(half / 10).toFixed(1)}`);
      assert.equal(new URLSearchParams((await share()).slice(1)).get('progress'), '0.5');
    }
    let growthVideo;
    if (diagram === 'dla') {
      await change('#dla-seed', '207');
      await click('[data-action=dla-reset]');
      await waitFor('document.querySelector("#dla-particles").value === "1 粒子"');
      assert.equal(await evaluate('document.querySelector("#dla-speed").valueAsNumber'), 120);
      await change('#dla-speed', '10');
      const speedChange = await evaluate(`new Promise((resolve, reject) => {
        const count = document.querySelector('#dla-particles');
        const speed = document.querySelector('#dla-speed');
        const counts = [];
        const observer = new MutationObserver(() => {
          counts.push(parseInt(count.value));
          if (counts.length === 1) {
            speed.value = speed.max;
            speed.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            clearTimeout(timeout);
            observer.disconnect();
            resolve({ counts, label: speed.getAttribute('aria-valuetext') });
          }
        });
        const timeout = setTimeout(() => {
          observer.disconnect();
          reject(Error('DLA did not advance after changing the growth speed'));
        }, 5000);
        observer.observe(count, { childList: true });
        document.querySelector('[data-action=dla-play]').click();
      })`);
      // The first frame grows one particle at the slow speed; the next uses the raised maximum.
      assert.equal(speedChange.counts[0], 2);
      assert(speedChange.counts[1] > 40, `DLA should speed up after raising the speed: ${speedChange.counts}`);
      assert.equal(speedChange.label, '毎秒3000粒子');
      await waitFor('window.exhibitFrames.dla?.particles > 30');
      assert(await evaluate(`(() => {
        const { width, height } = document.querySelector('#classic-view');
        const frame = window.exhibitFrames.dla;
        return frame.width === width && frame.height === height;
      })()`), 'DLA growth must render at the canvas pixel dimensions');
      await afterPaint(diagram, () => click('[data-action=dla-play]'));
      await change('#dla-speed', '120');
      for (const shape of ['1', '2']) {
        await afterPaint(diagram, () => change('#dla-shape', shape));
        assert.equal(new URLSearchParams((await share()).slice(1)).get('shape'), shape);
      }
      await click('[data-action=dla-play]');
      await waitFor('Number(document.querySelector("#dla-particles").value.match(/[0-9]+/)?.[0]) > 30');
      await afterPaint(diagram, () => click('[data-action=dla-play]'));
      await afterPaint(diagram, () => change('#dla-timeline', '40'));
      await waitFor('window.exhibitFrames.dla?.particles === 40');
      const step40 = await evaluate('document.querySelector("#classic-view").toDataURL()');
      await afterPaint(diagram, () => click('[data-action=dla-back]'));
      await waitFor('window.exhibitFrames.dla?.particles === 39');
      await afterPaint(diagram, () => click('[data-action=dla-step]'));
      await waitFor('window.exhibitFrames.dla?.particles === 40');
      assert.equal(await evaluate('document.querySelector("#classic-view").toDataURL()'), step40);
      await afterPaint(diagram, () => click('#dla-recent'));
      await click('[data-action=dla-step]');
      await waitFor('window.exhibitFrames.dla?.particles === 41 && window.exhibitFrames.dla?.highlightFrom === 40');
      await waitFor('window.exhibitFrames.dla?.particles === 41 && window.exhibitFrames.dla?.highlightFrom === undefined');
      await afterPaint(diagram, () => click('#dla-recent'));
      await afterPaint(diagram, () => click('#dla-compare'));
      await waitFor('window.exhibitFrames.dla?.compare === 1 && document.querySelector("#dla-particles").value === "追加 40 粒子"');
      assert.equal(new URLSearchParams((await share()).slice(1)).get('compare'), '1');
      if (recording) {
        await afterPaint(diagram, () => click('[data-highlight]'));
        await afterPaint(diagram, () => click('[data-action=dla-reset]'));
        const oldGrowthDownload = await startRecording();
        await click('[data-action=dla-play]');
        await waitFor('window.exhibitFrames.dla?.particles >= 121');
        await afterPaint(diagram, () => click('[data-action=dla-play]'));
        await sleep(400);
        await stopRecording(oldGrowthDownload);
        const playback = await evaluate(`(${verifyPlayback})()`);
        assert(playback.seconds > 0.8 && playback.motion > 0.02 && playback.finalError < playback.earlierError,
          `The saved video did not show the cluster growing at a fixed camera position: ${JSON.stringify(playback)}`);
        growthVideo = { width: playback.width, height: playback.height, seconds: playback.seconds };
      }
      await afterPaint(diagram, () => click('[data-highlight]'));
      await afterPaint(diagram, () => change('#dla-timeline', '121'));
    }

    const oldDownload = recording ? await startRecording() : null;
    if (diagram === 'dla') await click('[data-action=dla-play]');
    if (diagramCatalog[diagram].options?.progress) {
      const initialProgress = new URLSearchParams((await share()).slice(1)).get('progress');
      await click('[data-action=path-play]');
      await waitForSharedView(`view.get('progress') !== ${JSON.stringify(initialProgress)} &&
        Number(view.get('progress')) > 0 && Number(view.get('progress')) < 1`);
      await click('[data-action=path-play]');
      const progress = Number(new URLSearchParams((await share()).slice(1)).get('progress'));
      assert(progress > 0 && progress < 1, `${diagram} did not pause midway`);
    }
    if (isTrajectory(diagram)) {
      const end = await evaluate('document.querySelector("#trajectory-progress").max');
      await afterPaint(diagram, () => change('#trajectory-progress', end));
    }
    const startingView = highlight === 'initial' ? '[data-action=reset]' : `[data-highlight]:nth-of-type(${highlight})`;
    if (highlight) await afterPaint(diagram, () => click(startingView));
    await displayStage();
    const raster = diagramCatalog[diagram].raster;
    const waitForFinalFrame = () => waitFor(`window.exhibitFrames.${diagram}?.time >= benchLastInput()`);
    const timeToFinalFrame = () => evaluate(`Math.max(0, (window.exhibitFrames.${diagram}?.time ?? 0) - benchLastInput())`);
    const before = await evaluate(count(diagram));
    if (diagram === 'gumowskiMira') await evaluate('window.gumowskiMiraNativePreview = false');
    await evaluate('startBench()');
    await drive('drag');
    let dragSettle;
    if (highlight) {
      await waitForFinalFrame();
      if (raster) dragSettle = +(await timeToFinalFrame()).toFixed(1);
      await afterPaint(diagram, () => click(startingView));
    }
    await drive('zoom');
    if (diagram === 'dla') await click('[data-action=dla-play]');
    await waitFor(`(${count(diagram)}) > ${before}`);
    await waitForFinalFrame();
    const { drag, zoom, recordCopies, dlaZoom, rauzyPaint, logisticPreviews } = await evaluate('endBench()');
    const settle = await timeToFinalFrame();
    if (diagram === 'gumowskiMira') {
      assert(await evaluate(`(() => {
        const canvas = document.querySelector('#classic-view');
        const frame = window.exhibitFrames.gumowskiMira;
        return window.gumowskiMiraNativePreview && canvas.width === frame.width && canvas.height === frame.height;
      })()`), 'Gumowski–Mira preview and detail should match the canvas pixel dimensions');
    }
    let zoomRecording;
    if (recording) {
      await sleep(400);
      try {
        await stopRecording(oldDownload);
      } catch (error) {
        throw new Error(`${diagram} failed to save recording (${recordCopies} Canvas copies)`, { cause: error });
      }
      const playback = await evaluate(`(${verifyPlayback})(${diagramCatalog[diagram].pattern !== undefined})`);
      assert(playback.seconds > 0.3, `${diagram} saved an empty recording`);
      if (diagram === 'dla') {
        assert(playback.motion > 0.02, 'The DLA recording did not capture changing frames');
        zoomRecording = { decodedFrames: playback.decodedFrames, medianFps: +playback.medianFps.toFixed(1) };
      }
    }
    const samples = Math.ceil(duration / 33);
    assert.equal(drag.length, samples, `${diagram} drag input count`);
    assert.equal(zoom.length, samples, `${diagram} zoom input count`);

    if (isTrajectory(diagram)) await afterPaint(diagram, () => change('#trajectory-progress', String(flows[diagram].duration * 5)));
    await evaluate('window.pngResult = null');
    let logisticExport;
    if (diagram === 'logisticBifurcation') {
      logisticExport = await evaluate(`(() => {
        const { width, height } = window.exhibitFrames.logisticBifurcation;
        const stage = document.querySelector('#stage');
        const { clientWidth, clientHeight } = stage;
        const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(1600000 / (clientWidth * clientHeight)));
        const native = [Math.round(clientWidth * ratio), Math.round(clientHeight * ratio)];
        document.querySelector('[data-action=png]').click();
        return { frame: [width, height], native };
      })()`);
    } else {
      await click('[data-action=png]');
    }
    await waitFor('window.pngResult?.[0] === "image/png"');
    const [,, h] = await evaluate('window.pngResult');
    assert(h >= 200, `${diagram} saved a thumbnail instead of the main canvas`);
    if (isTrajectory(diagram)) {
      assert(await evaluate(`(() => {
        const stage = document.querySelector('#stage');
        const { clientWidth: width, clientHeight: height } = stage;
        const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(1600000 / (width * height)));
        return window.pngResult[1] === Math.round(width * ratio) && window.pngResult[2] === Math.round(height * ratio);
      })()`), `${diagram} should save the full-resolution PNG`);
    }
    if (diagram === 'logisticBifurcation') {
      assert.deepEqual(await evaluate('window.pngResult.slice(1)'), logisticExport.native,
        'The exported PNG must use the native pixel dimensions at the time of export');
      assert.deepEqual(logisticExport.frame, logisticExport.native,
        'The final worker image must use the native pixel dimensions');
    }
    const hash = await share();
    const staticFrame = diagramCatalog[diagram].drawOnInput === 'always'
      ? await evaluate(`document.querySelector('#classic-view').toDataURL()`)
      : undefined;
    if (diagram === 'takagi') await afterPaint(diagram, () => change('#takagi-terms', '1'));
    if (diagram === 'gumowskiMira') await afterPaint(diagram, () => change('#gumowski-mira-mu', String(diagramCatalog.gumowskiMira.options.mu.initial)));
    if (isTrajectory(diagram)) await afterPaint(diagram, () => change('#trajectory-progress', String(flows[diagram].duration * 2.5)));
    await afterPaint(diagram, () => evaluate(`history.replaceState(null, '', location.href.split('#')[0]); location.hash = ${JSON.stringify(hash)};`));
    assert.equal(await share(), hash, `${diagram} did not restore the shared state`);
    if (staticFrame) {
      assert(await evaluate(`document.querySelector('#classic-view').toDataURL()`) === staticFrame,
        `The restored ${diagram} composition differs from the shared image`);
    }
    const p95 = (data) => +data.toSorted((a, b) => a - b)[Math.ceil(data.length * 0.95) - 1].toFixed(1);
    const previewTimings = diagram === 'logisticBifurcation'
      ? Object.fromEntries(Object.entries(logisticPreviews).map(([kind, values]) => {
        assert(values.length > 0, `No ${kind} previews were painted`);
        return [kind, { p95: p95(values), samples: values.length }];
      })) : undefined;
    const { nativeResolution, capture, ...zoomSamples } = dlaZoom;
    if (diagram === 'dla') {
      assert(nativeResolution && zoomSamples.frame.length > 0, 'DLA zoom must present native-resolution frames');
    }
    const zoomTimings = diagram === 'dla' ? Object.fromEntries(Object.entries(zoomSamples)
      .map(([key, values]) => [key, values.length ? p95(values) : null])) : undefined;
    const rauzyTimings = rauzyPaint.length ? {
      computeP95: p95(rauzyPaint.map(({ compute }) => compute)),
      paintP95: p95(rauzyPaint.map(({ paint }) => paint)),
      width: rauzyPaint[0].width, height: rauzyPaint[0].height, frames: rauzyPaint.length,
    } : undefined;
    if (diagram === 'rauzy') {
      const [width, height] = await evaluate('[document.querySelector("#classic-view").width, document.querySelector("#classic-view").height]');
      assert(rauzyPaint.length > 0 && rauzyPaint.every((frame) => frame.width === width && frame.height === height),
        'Rauzy must render at the canvas pixel dimensions during camera motion');
    }
    console.log(JSON.stringify({ viewport, standalone, diagram, recording, highlight, dragP95: p95(drag), zoomP95: p95(zoom),
      dragSettleMs: dragSettle, settleMs: raster ? +settle.toFixed(1) : null, samples, growthVideo, zoomTimings,
      zoomFrames: diagram === 'dla' ? dlaZoom.frame.length : undefined,
      zoomCaptureFps: capture.length > 1 ? +((capture.length - 1) * 1000 / (capture.at(-1) - capture[0])).toFixed(1) : undefined,
      zoomRecording, rauzyTimings, previewTimings }));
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
    if (isTrajectory(name)) {
      await waitFor(`document.querySelector("[data-diagram=${name}]").ariaPressed === "true"`);
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      await waitFor(`(() => {
        if (!document.querySelector('#message').hidden) return false;
        const canvas = document.querySelector('#classic-view');
        const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 4; i < data.length; i += 4) {
          if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) return true;
        }
        return false;
      })()`);
      continue;
    }
    await waitFor('!document.querySelector("#message").hidden && document.querySelector("#message-text").textContent.includes("WebGL 2")');
    await evaluate('document.querySelector("[data-diagram=koch]").click()');
    await waitFor('document.querySelector("#message").hidden && document.querySelector("[data-diagram=koch]").ariaPressed === "true"');
  }
  console.log('WebGL-disabled selection and recovery passed.');
}
