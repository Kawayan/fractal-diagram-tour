import { createCanvasRenderer } from './canvas-renderer.js';
import { createClassicRenderer } from './classic-renderer.js';
import { createWebGLRenderer } from './pattern-webgl-renderer.js';
import { diagrams, patternIndex } from '../diagrams/diagram-catalog.js';
import { patternOffsets } from '../view/pattern-view.js';

const fadeTime = 280; // ms in which a new picture replaces the last one
const patience = 250; // ms before the last picture makes room for one that takes longer

const kindOf = (name) => diagrams[name].pattern === undefined ? 'classic' : 'pattern';

// The picture on the stage. The screen patterns have one canvas and renderer, all other
// exhibits another; a third canvas keeps the last picture until the next one is there.
//
//   requestDraw()        draw() should be called again
//   onFrame()            there is a new picture, for a recording
//   onProgress(share)    how much of a slow picture is done, or undefined once it is
//   onMeasure(measures)  the measurements of the DLA clusters on display
//   onFailure(error)     an exhibit could not be drawn, not even by a new renderer
//
// The state of the stage tells the style sheet and the tests how far the picture is:
//   loading   nothing of the exhibit is there yet
//   drawing   the picture moves or is being refined
//   settled   the picture is finished
//   failed    the exhibit could not be drawn
export function createPicture(stage, { requestDraw, onFrame, onProgress, onMeasure, onFailure, reducedMotion = () => false }) {
  const canvases = { pattern: stage.querySelector('#pattern-view'), classic: stage.querySelector('#classic-view') };
  const last = stage.querySelector('#last-view');
  const renderers = {};
  const outdated = new Set(); // the renderers that do not know the present size yet
  let offsets;
  let name;
  let kind;
  let width = 1;
  let height = 1;
  let present = false; // whether the canvas shows the exhibit
  let covered = false; // whether the last picture is on top
  let webgl = true;
  let failures = 0;
  let failedAt = 0;

  const setState = (state) => {
    if (stage.dataset.state !== state) stage.dataset.state = state;
  };

  // A canvas keeps its kind of context for good, so a lost or failed one is replaced.
  function discard(kind) {
    const canvas = canvases[kind], next = canvas.cloneNode();
    canvases[kind] = next;
    canvas.replaceWith(next);
    renderers[kind]?.dispose?.();
    delete renderers[kind];
  }

  function createPatternRenderer() {
    if (webgl) {
      try {
        return createWebGLRenderer(canvases.pattern, { onReady: requestDraw });
      } catch (error) {
        console.warn('The patterns are drawn without WebGL.', error);
        webgl = false;
        discard('pattern');
      }
    }
    return createCanvasRenderer(canvases.pattern, { onReady: requestDraw });
  }

  const createClassic = () => createClassicRenderer(canvases.classic, {
    onError: fail,
    onFrame() {
      if (kind !== 'classic') return;
      arrive();
      if (renderers.classic?.settled) settle();
      onFrame();
    },
    onProgress(share) {
      if (kind === 'classic') onProgress(share);
    },
    onMeasure,
  });

  function prepare() {
    if (!renderers[kind]) {
      renderers[kind] = kind === 'pattern' ? createPatternRenderer() : createClassic();
      outdated.add(kind);
      const canvas = canvases[kind], owner = kind;
      for (const type of ['webglcontextlost', 'contextlost']) {
        canvas.addEventListener(type, () => {
          if (canvases[owner] !== canvas) return;
          if (owner === kind) fail(new Error('The browser has dropped the drawing context'));
          else discard(owner);
        });
      }
    }
    if (outdated.delete(kind)) renderers[kind].resize(width, height);
    return renderers[kind];
  }

  // Browsers drop drawing contexts now and then. A new renderer mostly works, and patterns
  // can do without WebGL, so a failure is shown only after that.
  function fail(error) {
    if (stage.dataset.state === 'failed') return;
    console.error(error);
    // Losses far apart during one long movement are not one lasting problem.
    if (performance.now() - failedAt > 10000) failures = 0;
    failedAt = performance.now();
    failures++;
    if (kind === 'pattern' && failures > 1) webgl = false;
    discard(kind);
    present = false;
    if (failures <= (kind === 'pattern' ? 2 : 1)) {
      requestDraw();
      return;
    }
    uncover();
    onProgress(undefined);
    setState('failed');
    onFailure(error);
  }

  // Keeps the present picture on top until the next one is there.
  function cover() {
    const canvas = canvases[kind];
    if (!present || covered || !canvas?.width) return;
    if (last.width !== canvas.width) last.width = canvas.width;
    if (last.height !== canvas.height) last.height = canvas.height;
    renderers[kind].present?.();
    last.getContext('2d').drawImage(canvas, 0, 0);
    covered = true;
    for (const animation of last.getAnimations()) animation.cancel();
    last.style.opacity = '1';
    last.animate([{ opacity: 1 }, { opacity: 0.3 }], { delay: patience, duration: 500, fill: 'forwards' });
  }

  function uncover() {
    if (!covered) return;
    covered = false;
    const { opacity } = getComputedStyle(last);
    for (const animation of last.getAnimations()) animation.cancel();
    last.style.opacity = '0';
    if (!reducedMotion()) last.animate([{ opacity }, { opacity: 0 }], { duration: fadeTime, easing: 'ease-out' });
  }

  function arrive() {
    present = true;
    if (stage.dataset.state === 'loading') setState('drawing');
    uncover();
  }

  function settle() {
    failures = 0;
    setState('settled');
  }

  return {
    // Shows another exhibit from the next draw() on.
    show(exhibit) {
      cover();
      renderers.classic?.cancel();
      name = exhibit;
      kind = kindOf(name);
      if (kind === 'pattern' && !webgl) {
        // WebGL can be back, for example after the graphics process has been restarted.
        webgl = true;
        discard('pattern');
      }
      canvases.pattern.hidden = kind !== 'pattern';
      canvases.classic.hidden = kind !== 'classic';
      present = false;
      failures = 0;
      onProgress(undefined);
      setState('loading');
    },
    // Lets the next picture fade in over the present one, for a new palette.
    fade: cover,
    resize(nextWidth, nextHeight) {
      width = Math.max(1, nextWidth);
      height = Math.max(1, nextHeight);
      for (const each of Object.keys(renderers)) outdated.add(each);
    },
    // Draws a view. Returns whether the picture would still get better by another call.
    //   moving     the view or the options change with every frame
    //   ahead(ms)  the view expected that many ms from now, if that is known
    draw(view, palette, options, { moving = false, ahead } = {}) {
      if (!name || stage.dataset.state === 'failed') return false;
      try {
        const renderer = prepare();
        let more;
        if (kind === 'pattern') {
          offsets = patternOffsets(view, offsets);
          more = renderer.draw(width / height, view.phase, offsets, palette, patternIndex(name, options), moving);
        } else {
          more = renderer.draw(name, view, palette, options, { moving, ahead });
          if (diagrams[name].raster) {
            // The workers report through onFrame.
            if (present && !renderer.settled) setState('drawing');
            return more;
          }
        }
        // Its shader may still be compiled in the background.
        if (renderer.ready === false) return more;
        arrive();
        if (more || moving) setState('drawing');
        else settle();
        onFrame();
        return more;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    // Tries again after a failure.
    retry() {
      failures = 0;
      setState('loading');
      requestDraw();
    },
    get failed() { return stage.dataset.state === 'failed'; },
    get settled() { return stage.dataset.state === 'settled'; },
    // The canvas with the present picture, for reading it in the same task.
    get canvas() {
      if (!present) return undefined;
      renderers[kind]?.present?.();
      return canvases[kind];
    },
  };
}
