import { compose } from './compositor.js';
import { alignFrame } from './frames.js';
import { planMotion, slideAhead } from './plan-motion.js';
import { planRest, planSurroundings } from './plan-rest.js';
import { createScene } from './scene.js';
import { sharedPool } from './worker-pool.js';

const reportAfter = 250; // ms after which the progress of a picture is told
const reportEvery = 120; // ms between two reports
const idleTime = 160; // ms of rest before the surroundings are drawn
const optionPause = 150; // ms without other options after which the last ones count
const planPause = 5; // ms in which the arrivals of several parts are answered with one plan

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const keyOf = ({ name, look, options }) =>
  JSON.stringify([name, look, options], (_, value) => typeof value === 'bigint' ? `${value}n` : value);

// Shows raster exhibits on a canvas. Each draw() puts on it at once what earlier pictures show
// of the view, and has the workers compute better ones.
//
// A request has the exhibit's `name` and `options`, its `palette` with the number `look` and the
// color `ink`, the `frame` of the view, `dot` (see render-raster.js), whether it is `moving`, and
// ahead(ms). The renderer adds:
//   key    the same for all requests that differ only in their view
//   time   when it came
//   since  when the exhibit was first asked for with this key
//   begun  when this view was first asked for at rest
//   drift  how far the view will move soon, in pixels
// It calls:
//   onFrame()             the canvas shows a new picture of the requested exhibit
//   onProgress(fraction)  see classic-renderer.js
//   drawOverlay(request)  draws what belongs to the screen over the picture
export function createRasterRenderer(context, { onError, onFrame, onProgress, onMeasure, drawOverlay, pool = sharedPool() }) {
  const { canvas } = context;
  const scene = createScene({
    canvas, pool, onChange: arrive, onError: fail,
    onMeasures(picture, measures) {
      picture.measures = measures;
      if (picture.request.key === scene.shown?.key) onMeasure?.(measures);
    },
  });
  let settled = false;
  let reported; // the last progress that was told
  let frameTimer, spareTimer, idleTimer, waitTimer, planTimer, progressTimer;

  // While the options change with every picture, one that has been begun is finished first, and
  // the newest options come next. Otherwise nothing would ever be seen of a slow exhibit.
  function mustFinish() {
    clearTimeout(waitTimer);
    const { request } = scene;
    const others = scene.pictures.filter(({ request: { key, name, look } }) => key !== request.key && name === request.name && look === request.look);
    const running = others.find((picture) => picture.working)?.request.key;
    if (!running || others.some((picture) => picture.request.key === running && picture.covers(picture.whole))) return false;
    const rest = optionPause - (performance.now() - request.since);
    if (rest <= 0) return false;
    waitTimer = setTimeout(plan, rest);
    return true;
  }

  function plan() {
    clearTimeout(planTimer);
    planTimer = undefined;
    if (!scene.request || scene.request.failed || mustFinish()) return;
    if (scene.request.moving) planMotion(scene);
    else planRest(scene);
    scene.trim();
  }

  function schedule() {
    if (frameTimer !== undefined || spareTimer !== undefined) return;
    const { request } = scene;
    // A canvas that is not on the page needs only the finished picture, and gets it even while
    // the page is hidden and its timers are slow.
    if (!canvas.isConnected) {
      if (scene.isDone()) present();
      else tell();
      return;
    }
    // While the view moves, the next draw() shows it.
    if (scene.isVisible && !request?.moving) frameTimer = requestAnimationFrame(present);
    spareTimer = setTimeout(present, request?.moving ? 50 : scene.isVisible ? 200 : 0);
  }

  function unschedule() {
    if (frameTimer !== undefined) cancelAnimationFrame(frameTimer);
    clearTimeout(spareTimer);
    frameTimer = spareTimer = undefined;
  }

  // The newest request with a picture of the whole view, if it is newer than what is shown. While
  // the options keep changing, that is not always the last one.
  function findNext() {
    const { request, shown } = scene;
    if (shown?.key === request.key) return;
    const requests = [request];
    for (const { request: other } of scene.pictures) {
      if (other.name === request.name && other.look === request.look && (shown?.name !== other.name || other.time > shown.time)) requests.push(other);
    }
    requests.sort((a, b) => b.time - a.time);
    return requests.find((each) => scene.canFill(request.frame, each));
  }

  // Puts the best that there is of a frame on the canvas.
  function paint(frame, fade) {
    const { shown } = scene;
    const fading = compose(context, scene.layersOf(shown), frame, { ink: shown.ink, panesOf: scene.panesOf(shown), now: performance.now(), fade });
    drawOverlay?.({ name: shown.name, options: shown.options, look: shown.look, frame });
    return fading;
  }

  function present() {
    unschedule();
    const { request } = scene;
    if (!request) return;
    const next = findNext();
    if (next) {
      scene.shown = next;
      const measured = scene.picturesOf(next).findLast(({ measures }) => measures);
      if (measured) onMeasure?.(measured.measures);
    }
    const { shown } = scene;
    // The last exhibit stays until there is something of the new one.
    if (shown?.name !== request.name) return tell();
    const fading = paint(request.frame, Boolean(canvas.isConnected));
    if (!settled && !fading && shown.key === request.key && scene.isDone()) {
      settled = true;
      scene.target.finished = performance.now();
      if (scene.isVisible) {
        idleTimer = setTimeout(() => {
          if (scene.isVisible) planSurroundings(scene);
        }, idleTime);
      }
    }
    tell();
    if (fading) schedule();
    if (shown.look === request.look) onFrame?.();
  }

  // Tells the progress of a picture that takes long.
  function tell() {
    clearTimeout(progressTimer);
    const { request, target } = scene;
    if (settled || !request || request.moving) {
      if (reported !== undefined) onProgress?.(undefined);
      reported = undefined;
      return;
    }
    const wait = reportAfter - (performance.now() - request.begun);
    if (wait <= 0 && target?.request.key === request.key) {
      reported = Math.max(reported ?? 0, target.share(scene.viewIn(target.frame) ?? target.whole));
      onProgress?.(reported);
    }
    progressTimer = setTimeout(tell, Math.max(reportEvery, wait));
  }

  // There is more of a picture.
  function arrive(picture) {
    if (!scene.pictures.includes(picture)) return;
    // Timers are slow while the page is hidden.
    if (scene.isVisible) planTimer ??= setTimeout(plan, planPause);
    else plan();
    schedule();
  }

  function fail(picture, error) {
    if (!scene.pictures.includes(picture)) return;
    const { request } = scene;
    scene.remove(picture);
    if (picture.purpose === 'around' || picture.request.key !== request?.key || request.failed) return;
    request.failed = true;
    for (const each of scene.pictures) if (each.working) scene.abandon(each);
    onError?.(error);
  }

  // Stops all work. What is on the canvas and the finished pictures stay.
  function cancel() {
    for (const timer of [idleTimer, waitTimer, planTimer, progressTimer]) clearTimeout(timer);
    planTimer = undefined;
    unschedule();
    for (const picture of scene.pictures) if (picture.working) scene.abandon(picture);
    if (reported !== undefined) onProgress?.(undefined);
    reported = scene.request = scene.target = undefined;
  }

  return {
    // Whether the finished picture of the last request is on the canvas.
    get settled() {
      return settled;
    },
    draw(next) {
      const now = performance.now(), last = scene.request;
      const request = { ...next, key: keyOf(next), time: now, since: now, begun: now, drift: { x: 0, y: 0 } };
      if (last?.key === request.key) {
        request.since = last.since;
        const step = alignFrame(last.frame, request.frame);
        if (step && last.moving && request.moving) {
          // Where the view will be soon if it goes on like this.
          const share = clamp(slideAhead / Math.max(4, now - last.time), 0, 10);
          request.drift = { x: Math.round(-step.x * share), y: Math.round(-step.y * share) };
        }
        if (step && !step.x && !step.y && !last.moving && !request.moving) request.begun = last.begun;
      }
      scene.request = request;
      settled = false;
      clearTimeout(idleTimer);
      plan();
      present();
    },
    // Draws the last picture again after the canvas has changed its size.
    resize(frameOf) {
      if (scene.shown) paint(frameOf(scene.shown.name, (scene.request ?? scene.shown).frame.view), false);
    },
    cancel,
    // Forgets all pictures, because something else is drawn on the canvas or it is given up.
    clear() {
      cancel();
      scene.clear();
      settled = false;
    },
  };
}
