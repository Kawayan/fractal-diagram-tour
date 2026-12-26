import { createCanvasRenderer } from './canvas-renderer.js';
import { createClassicRenderer } from './classic-renderer.js';
import { createWebGLRenderer } from './pattern-webgl-renderer.js';
import { diagrams, patternIndex } from '../diagrams/diagram-catalog.js';
import { patternOffsets } from '../view/pattern-view.js';

// A pause between two steps that also goes on in a tab in the background.
const pause = () => new Promise((resolve) => { setTimeout(resolve); });

// Draws one finished picture on a canvas of its own, next to the one on the stage.
//   width, height      its size in CSS pixels, which line widths and text go by
//   ratio              pixels of the picture per CSS pixel
//   signal             an AbortSignal; its reason is thrown when it is aborted
//   onProgress(share)  how much of a slow picture is done
export async function drawStill(name, view, palette, options, { width, height, ratio = 1, signal, onProgress } = {}) {
  let canvas = document.createElement('canvas');
  const { pattern, raster } = diagrams[name];
  let renderer;
  try {
    if (pattern !== undefined) {
      let ready = () => {};
      const onReady = () => ready();
      try {
        renderer = createWebGLRenderer(canvas, { onReady });
      } catch {
        canvas = document.createElement('canvas');
        renderer = createCanvasRenderer(canvas, { onReady });
      }
      renderer.resize(width, height, ratio);
      while (renderer.draw(width / height, view.phase, patternOffsets(view), palette, patternIndex(name, options)) || renderer.ready === false) {
        do {
          await Promise.race([pause(), new Promise((resolve) => { ready = resolve; })]);
          signal?.throwIfAborted();
        } while (renderer.busy);
      }
      renderer.present?.();
    } else {
      const failure = Promise.withResolvers?.() ?? deferred();
      renderer = createClassicRenderer(canvas, { onError: failure.reject, onProgress });
      renderer.resize(width, height, ratio);
      signal?.addEventListener('abort', () => failure.reject(signal.reason), { once: true });
      if (raster) {
        renderer.draw(name, view, palette, options);
        await Promise.race([renderer.whenSettled(), failure.promise]);
      } else {
        while (renderer.draw(name, view, palette, options)) {
          do await Promise.race([pause(), failure.promise]); while (renderer.busy);
        }
      }
      failure.promise.catch(() => {});
    }
    signal?.throwIfAborted();
    // The renderer clears its canvas when it goes, so the picture moves to another one.
    const still = document.createElement('canvas');
    still.width = canvas.width;
    still.height = canvas.height;
    still.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0);
    return still;
  } finally {
    renderer?.dispose?.();
  }
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((...functions) => { [resolve, reject] = functions; });
  return { promise, resolve, reject };
}

// The margins around a still that is mounted to a size, and what they leave for the still.
export function mountOf(width, height) {
  const unit = Math.min(width, height) / 110, border = Math.round(3.2 * unit), foot = Math.round(9.5 * unit);
  return { width: width - 2 * border, height: height - border - foot, unit, border, foot };
}

// Mounts a still on the color of the wall, with a line of text below it like the title on
// the margin of a print.
export function mountStill(still, { unit, border, foot }, { title, subtitle, note, theme, fonts }) {
  const { width, height } = still;
  const canvas = document.createElement('canvas');
  canvas.width = width + 2 * border;
  canvas.height = height + border + foot;
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = theme.wall;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(still, border, border);
  const line = height + border + foot * 0.6;
  let left = border;
  const write = (text, font, color, space = 0) => {
    context.font = font;
    context.fillStyle = color;
    context.fillText(text, left, line);
    left += context.measureText(text).width + space;
  };
  write(title, `600 ${3.4 * unit}px ${fonts.mincho}`, theme.text, 1.6 * unit);
  if (width > 0.9 * height) write(subtitle, `italic 400 ${2.5 * unit}px ${fonts.latin}`, theme.soft);
  context.font = `600 ${2.3 * unit}px ${fonts.mincho}`;
  context.textAlign = 'right';
  context.fillStyle = theme.soft;
  if (left + context.measureText(note).width < canvas.width - border) context.fillText(note, canvas.width - border, line);
  return canvas;
}
