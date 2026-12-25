import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const forms = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844, ratio: 2, touch: true },
  side: { width: 844, height: 390, ratio: 2, touch: true },
};

// WebGL in software. As in any Chrome without a graphics processor, the rest is drawn by the
// processor itself: SwiftShader takes five times as long for it and leaves nothing for the page.
const withoutGpu = ['--use-gl=angle', '--use-angle=swiftshader', '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization'];
const longestAnswer = 300000; // ms

const defaultChrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function launch(executable, args) {
  let reason;
  // Now and then a new Chrome does not answer; a second one does.
  for (let attempt = 0; attempt < 2; attempt++) {
    const profile = await mkdtemp(join(tmpdir(), 'fractal-chrome-'));
    const chrome = spawn(executable, [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--enable-unsafe-swiftshader', ...args, 'about:blank',
    ], { stdio: 'ignore', windowsHide: true });
    let failed;
    chrome.on('error', (error) => { failed = error; });
    const remove = () => rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
    for (const deadline = Date.now() + 30000; Date.now() < deadline && !failed && chrome.exitCode === null; await sleep(50)) {
      const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then((text) => text.split('\n')[0], () => '');
      const pages = port && await fetch(`http://127.0.0.1:${port}/json/list`).then((reply) => reply.json(), () => undefined);
      const page = pages && pages.find(({ type }) => type === 'page');
      if (page) return { chrome, address: page.webSocketDebuggerUrl, remove };
    }
    reason = failed ?? new Error(`Chrome did not answer (exit code ${chrome.exitCode})`);
    chrome.kill();
    await remove();
  }
  throw reason;
}

// Starts a private Chrome with one page. Returns functions to look at the page and to use
// it with real input events; `problems` collects its errors and warnings.
export async function openChrome({ executable = defaultChrome, softwareGl = false, args = [] } = {}) {
  const { chrome, address, remove } = await launch(executable, [...softwareGl ? withoutGpu : [], ...args]);
  const socket = new WebSocket(address);
  await once(socket, 'open');
  const waiting = new Map(), listeners = new Set(), problems = [];
  let lastId = 0;
  let form = forms.desktop;

  socket.addEventListener('close', () => {
    for (const { reject } of waiting.values()) reject(new Error('Chrome has gone'));
    waiting.clear();
  });
  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data);
    if (id) {
      // An answer that comes too late belongs to nobody.
      if (!waiting.has(id)) return;
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      if (error) reject(new Error(error.message));
      else resolve(result);
      return;
    }
    if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails;
      problems.push(exception?.description ?? text);
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
      problems.push(params.args.map(({ description, value }) => description ?? value).join(' '));
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      problems.push(`${params.entry.text} ${params.entry.url ?? ''}`);
    }
    for (const listener of listeners) listener(method, params);
  });

  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error(`Chrome does not answer: ${method}`));
    }, longestAnswer), id = ++lastId;
    const end = (settle) => (value) => {
      clearTimeout(timer);
      settle(value);
    };
    waiting.set(id, { resolve: end(resolve), reject: end(reject) });
    socket.send(JSON.stringify({ id, method, params }));
  });

  // Runs a function or an expression in the page.
  async function evaluate(source, ...args) {
    const expression = typeof source === 'function' ? `(${source})(${args.map((value) => JSON.stringify(value)).join(', ')})` : source;
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async function waitFor(source, { timeout = 30000, message } = {}) {
    const expression = typeof source === 'function' ? `(${source})()` : source;
    // Without a graphics processor, solids and patterns take several times as long.
    if (softwareGl) timeout *= 5;
    for (const deadline = Date.now() + timeout; ; await sleep(30)) {
      const value = await evaluate(expression).catch(() => undefined);
      if (value) return value;
      if (Date.now() > deadline) throw new Error(`${message ?? expression} did not come true within ${timeout / 1000} s`);
    }
  }

  const mouse = (type, x, y, more) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...more });
  const page = {
    cdp, evaluate, waitFor, problems, listeners, sleep, mouse,
    async setForm(name, { reducedMotion = false, media = [] } = {}) {
      form = forms[name];
      const { width, height, ratio = 1, touch = false } = form;
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: ratio, mobile: touch });
      await cdp('Emulation.setTouchEmulationEnabled', { enabled: touch, ...touch && { maxTouchPoints: 5 } });
      await cdp('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }, ...media,
      ] });
    },
    resize: (width, height, ratio = 1) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: ratio, mobile: Boolean(form.touch) }),
    async open(url) {
      await cdp('Page.navigate', { url: 'about:blank' });
      await cdp('Page.navigate', { url });
    },
    // The center of an element in the window, after scrolling to it.
    async centerOf(selector) {
      const center = await evaluate((selector) => {
        const element = document.querySelector(selector);
        element?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        const box = element?.getBoundingClientRect();
        return box?.width ? [box.x + box.width / 2, box.y + box.height / 2] : null;
      }, selector);
      if (!center) throw new Error(`${selector} is not on the page`);
      return center;
    },
    async click(target, more) {
      const [x, y] = typeof target === 'string' ? await page.centerOf(target) : target;
      if (form.touch) return page.tap(x, y);
      await mouse('mouseMoved', x, y);
      // Without waiting in between: a busy computer would turn the click into a long press.
      await Promise.all([
        mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, ...more }),
        mouse('mouseReleased', x, y, { button: 'left', clickCount: 1, ...more }),
      ]);
    },
    // The events carry the times of an even movement, however busy the computer is.
    async drag(from, to, { steps = 10, every = 16, hold = 0 } = {}) {
      const start = Date.now() / 1000, at = (ms) => ({ timestamp: start + ms / 1000 });
      await mouse('mouseMoved', ...from, at(0));
      await mouse('mousePressed', ...from, { button: 'left', buttons: 1, clickCount: 1, ...at(0) });
      for (let step = 1; step <= steps; step++) {
        await sleep(every);
        await mouse('mouseMoved', ...from.map((value, axis) => value + (to[axis] - value) * step / steps), { button: 'left', buttons: 1, ...at(step * every) });
      }
      await sleep(hold);
      await mouse('mouseReleased', ...to, { button: 'left', clickCount: 1, ...at(steps * every + hold) });
    },
    wheel: (x, y, deltaY, more) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY, ...more }),
    touch: (type, ...points) => cdp('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) }),
    async tap(x, y) {
      await page.taps(1, [x, y]);
    },
    // Taps in quick succession, with one or two fingers. As with drag(), the events carry their times.
    async taps(count, ...fingers) {
      const start = Date.now() / 1000, touchPoints = fingers.map(([x, y], id) => ({ x, y, id }));
      await Promise.all(Array.from({ length: count }, (_, index) => [
        cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints, timestamp: start + 0.12 * index }),
        cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: start + 0.12 * index + 0.04 }),
      ]).flat());
    },
    async press(key, { code = key, modifiers = 0, text = key.length === 1 ? key : key === 'Enter' ? '\r' : undefined } = {}) {
      const codes = { Enter: 13, Escape: 27, ' ': 32, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36 };
      const windowsVirtualKeyCode = codes[key] ?? key.toUpperCase().charCodeAt(0);
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode, ...text && { text } });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode });
    },
    type: (text) => cdp('Input.insertText', { text }),
    async screenshot(options) {
      return Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', ...options })).data, 'base64');
    },
    async close() {
      const gone = once(chrome, 'exit');
      cdp('Browser.close').catch(() => {});
      await Promise.race([gone, sleep(3000, undefined, { ref: false })]);
      if (chrome.exitCode === null) chrome.kill();
      socket.close();
      await remove();
    },
  };
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable'].map((method) => cdp(method)));
  return page;
}
