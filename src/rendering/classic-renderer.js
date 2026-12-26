import { shallowViewport } from './raster/viewport.js';
import { createRasterRenderer } from './raster/raster-renderer.js';
import { dlaComparing, dlaPanels } from '../view/dla-layout.js';
import { palettes } from './palettes.js';
import { drawVectorExhibit } from './vector-exhibits.js';
import { createSolidRenderer } from '../diagrams/solids.js';
import { createTrajectoryRenderer } from './trajectory-renderer.js';
import { drawLogisticAxes } from '../diagrams/logistic-bifurcation.js';
import { diagrams, initialExhibitOptions, worldSpan } from '../diagrams/diagram-catalog.js';

// The parts of a palette that raster exhibits use; jobs are copied to the workers.
export const rasterPalette = ({ cycle, peak, ink }) => ({ cycle, peak, ink });

const cssColor = (color) => `#${color.toString(16).padStart(6, '0')}`;

// Draws every exhibit except the screen patterns on a 2D canvas:
//   onError(error)        a picture could not be drawn; the next draw() tries again
//   onFrame(source)       the canvas shows a new picture of a raster exhibit. This is also called
//                         within draw(), which shows what is known of the view at once
//   onProgress(fraction)  how much of a picture at rest is done, if it takes long, or undefined
//                         once it is finished or no longer wanted
//   onMeasure(measures)   the measurements of the DLA clusters on display
//
// A canvas outside the page works too: only the finished picture is put on it, and its
// computations give way to those of the page.
export function createClassicRenderer(canvas, { onError, onFrame, onProgress, onMeasure } = {}) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  let aspect;
  let dot = 1; // Canvas pixels per CSS pixel.
  let raster;
  let last; // the arguments of the last draw()
  let settled = false; // of exhibits that are drawn on this thread
  let ready = true; // whether the last draw() could draw the exhibit
  let waiting = [];
  let solids;
  const trajectories = new Map();

  const isRaster = () => Boolean(last && diagrams[last.name].raster);
  const isSettled = () => isRaster() ? raster.settled : settled;

  function notify() {
    if (!isSettled()) return;
    for (const resolve of waiting) resolve();
    waiting = [];
  }

  const frameOf = (name, view) => ({
    view, scale: worldSpan(name, aspect) * 2 ** -view.phase, width: canvas.width, height: canvas.height,
  });

  function drawButterflyAxes(light) {
    const { width, height } = canvas;
    const fontSize = Math.round(Math.max(11 * dot, Math.min(width, height) / 54));
    context.save();
    context.font = `${fontSize}px system-ui, sans-serif`;
    context.fillStyle = `${light}d0`;
    context.fillText('↑ エネルギー', fontSize, height - 2.6 * fontSize);
    context.fillText('磁束 →', fontSize, height - fontSize);
    context.restore();
  }

  function drawDlaLabels([ground, line, , light], { columns }) {
    const { width, height } = canvas;
    const fontSize = Math.round(Math.max(12, Math.min(width, height) / 26));
    const labels = diagrams.dla.options.shape.choices;
    context.save();
    context.font = `600 ${fontSize}px system-ui, sans-serif`;
    context.textAlign = 'left';
    context.textBaseline = 'top';
    for (const panel of dlaPanels(width, height, columns)) {
      const left = panel.x + fontSize * 0.5;
      const label = labels[panel.shape];
      const labelWidth = context.measureText(label).width + fontSize;
      context.fillStyle = ground;
      context.fillRect(left, panel.y + fontSize * 0.5, labelWidth, fontSize * 1.6);
      context.fillStyle = light;
      context.fillText(label, left + fontSize * 0.5, panel.y + fontSize * 0.75);
      context.fillStyle = line;
      if (panel.x && panel.shape) context.fillRect(panel.x, 0, 1, height);
      if (panel.y && panel.shape) context.fillRect(0, panel.y, width, 1);
    }
    context.restore();
  }

  // Lettering that belongs to the screen, drawn over the picture.
  function drawOverlay({ name, options, look, frame: { view, scale, width, height } }) {
    const { geometry } = palettes[look];
    if (name === 'butterfly') drawButterflyAxes(geometry[3]);
    if (name === 'logisticBifurcation') drawLogisticAxes(context, shallowViewport(view, scale, width, height), width, height, geometry[3]);
    if (name === 'dla' && dlaComparing(options)) drawDlaLabels(geometry, options);
  }

  function drawRaster({ name, view, paletteIndex, options, moving, ahead }) {
    raster ??= createRasterRenderer(context, {
      onError, onProgress, onMeasure, drawOverlay,
      onFrame() {
        onFrame?.(canvas);
        notify();
      },
    });
    const palette = palettes[paletteIndex];
    raster.draw({
      name, options: options && { ...options }, look: paletteIndex, palette: rasterPalette(palette), ink: cssColor(palette.ink),
      frame: frameOf(name, view), dot, moving, ahead,
    });
    return false;
  }

  function draw(request) {
    last = request;
    const { name, view, paletteIndex, options, moving } = request;
    if (diagrams[name].raster) return drawRaster(request);
    raster?.clear();
    const palette = palettes[paletteIndex];
    let more = false;
    ready = true;
    if (diagrams[name].solid) {
      const zoom = 2 ** (Number(view.level) + view.phase);
      if (diagrams[name].trajectory) {
        if (!trajectories.has(name)) trajectories.set(name, createTrajectoryRenderer(context, name));
        more = trajectories.get(name)({ zoom, options, palette, moving, dot });
      } else {
        solids ??= createSolidRenderer();
        const drawing = solids.draw(name, { width: canvas.width, height: canvas.height, zoom, options, palette, moving });
        context.drawImage(drawing.image, 0, 0, canvas.width, canvas.height);
        ({ more, ready } = drawing);
      }
    } else {
      drawVectorExhibit(context, { name, view, scale: frameOf(name, view).scale, palette, options, moving, dot });
    }
    settled = !moving && !more;
    notify();
    return more;
  }

  return {
    // Whether the finished picture of the last draw() is on the canvas.
    get settled() {
      return isSettled();
    },
    // False while the shader of a solid is compiled. Until then there is only a backdrop.
    get ready() {
      return ready;
    },
    // Whether another draw() has to wait for the GPU.
    get busy() {
      return Boolean(solids?.busy);
    },
    whenSettled() {
      return isSettled() ? Promise.resolve() : new Promise((resolve) => waiting.push(resolve));
    },
    // Sizes the canvas for an area in CSS pixels, by default at the device's resolution. A raster
    // exhibit stays on it; the others are gone until the next draw().
    resize(width, height, ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3700000 / (width * height)))) {
      aspect = width / height;
      dot = ratio;
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width === pixelWidth && canvas.height === pixelHeight) return;
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      if (isRaster()) raster.resize(frameOf);
    },
    // Draws a view.
    //   moving     the view or the options change with every frame, so the picture may be coarser
    //   ahead(ms)  the view expected that many ms from now, if that is known. Raster exhibits
    //              are computed for it in advance, so that they stay sharp in a zoom
    // Returns whether drawing the same view again would improve the picture; raster exhibits
    // improve by themselves and report through the callbacks instead.
    draw(name, view, paletteIndex, options = initialExhibitOptions(name), { moving = false, ahead } = {}) {
      return draw({ name, view, paletteIndex, options, moving, ahead });
    },
    // Stops computing. The canvas keeps its picture.
    cancel() {
      raster?.cancel();
    },
    dispose() {
      raster?.clear();
      solids?.dispose();
      solids = last = undefined;
      waiting = [];
    },
  };
}
