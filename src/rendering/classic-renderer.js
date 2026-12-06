import { mandelbrotPixelBudget, shallowViewport } from './raster/mandelbrot.js';
import { createRasterRenderer } from './raster/raster-renderer.js';
import { fromViewFixed, toViewFixed, viewUnit } from '../view/classic-view.js';
import { dlaComparing, dlaPanels } from '../view/dla-layout.js';
import { palettes } from './palettes.js';
import { drawApollonian, drawCantorDust, drawExhibitPath, drawFordCircles, drawPenrose, drawPlant, drawPythagorasTree } from '../diagrams/geometric-exhibits.js';
import { createSolidRenderer } from '../diagrams/solids.js';
import { createTrajectoryRenderer } from './trajectory-renderer.js';
import { drawPinwheel } from '../diagrams/pinwheel.js';
import { drawAmmannBeenker } from '../diagrams/ammann-beenker.js';
import { drawTakagi, takagiCenter } from '../diagrams/takagi.js';
import { drawLogisticAxes } from '../diagrams/logistic-bifurcation.js';
import { drawCircleInversion } from '../diagrams/circle-inversion.js';
import { drawKleinian } from '../diagrams/kleinian.js';
import { drawMaskit } from '../diagrams/maskit.js';
import { diagrams, initialExhibitOptions, worldSpan } from '../diagrams/diagram-catalog.js';

function geometryViewport(view, width, height, factor, yScale) {
  const halfWidth = toViewFixed((width / 2 + 16) / factor);
  const halfHeight = toViewFixed((height / 2 + 16) / (factor * yScale));
  const extent = halfWidth > halfHeight ? halfWidth : halfHeight;
  return {
    size: viewUnit << view.level,
    localLimit: 8n * extent,
    visible: (left, top, right, bottom) =>
      right >= -halfWidth && left <= halfWidth && bottom <= halfHeight && top >= -halfHeight,
  };
}

// Subdivide large nodes in fixed point. Only visible, screen-sized nodes
// reach the Canvas renderer, where normal pixel coordinates are sufficient.
function visitTiles(name, view, width, height, factor, yScale, visit) {
  const viewport = geometryViewport(view, width, height, factor, yScale);
  const size = viewport.size;
  const stack = [[-size / 2n - view.x, size / 2n - view.y, size]];
  while (stack.length) {
    const [left, top, span] = stack.pop();
    if (!viewport.visible(left, top, left + span, top - span)) continue;
    if (span <= viewport.localLimit) {
      visit(left, top, span);
    } else if (name === 'triangle') {
      const half = span / 2n;
      stack.push([left + half / 2n, top, half], [left, top - half, half], [left + half, top - half, half]);
    } else {
      const third = span / 3n;
      for (let row = 0n; row < 3n; row++) {
        for (let column = 0n; column < 3n; column++) {
          if (row !== 1n || column !== 1n) stack.push([left + column * third, top - row * third, third]);
        }
      }
    }
  }
}

function visitKochEdges(view, width, height, factor, yScale, visit) {
  const viewport = geometryViewport(view, width, height, factor, yScale);
  const size = viewport.size;
  const top = 2n * size / 3n - view.y;
  const bottom = -size / 3n - view.y;
  const left = -size / 2n - view.x;
  const right = size / 2n - view.x;
  const center = -view.x;
  const stack = [[center, top, left, bottom], [left, bottom, right, bottom], [right, bottom, center, top]];
  while (stack.length) {
    const [x1, y1, x2, y2] = stack.pop();
    const dx = x2 - x1;
    const dy = y2 - y1;
    const absX = dx < 0n ? -dx : dx;
    const absY = dy < 0n ? -dy : dy;
    const extent = absX > absY ? absX : absY;
    if (!viewport.visible(
      (dx < 0n ? x2 : x1) - extent, (dy < 0n ? y1 : y2) + extent,
      (dx < 0n ? x1 : x2) + extent, (dy < 0n ? y2 : y1) - extent,
    )) continue;
    if (extent <= viewport.localLimit) {
      visit(x1, y1, x2, y2);
    } else {
      // Y is measured in units of the triangle altitude.
      const ax = x1 + dx / 3n;
      const ay = y1 + dy / 3n;
      const bx = x2 - dx / 3n;
      const by = y2 - dy / 3n;
      const peakX = x1 + dx / 2n + dy / 4n;
      const peakY = y1 + dy / 2n - dx / 3n;
      stack.push([x1, y1, ax, ay], [ax, ay, peakX, peakY], [peakX, peakY, bx, by], [bx, by, x2, y2]);
    }
  }
}

function drawCarpet({ context, view, width, height, factor, yScale, projectFixed, visible }) {
  function square(left, top, size) {
    if (!visible(left, top, left + size, top + size)) return;
    if (size <= 4) {
      context.rect(left, top, size, size);
      return;
    }
    const step = size / 3;
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        if (x !== 1 || y !== 1) square(left + x * step, top + y * step, step);
      }
    }
  }
  visitTiles('carpet', view, width, height, factor, yScale, (left, top, size) => {
    square(...projectFixed(left, top), fromViewFixed(size) * factor);
  });
  context.fill();
}

function drawTriangle({ context, view, width, height, factor, yScale, projectFixed, visible }) {
  let pendingTriangles = 0;
  function triangle(left, top, size) {
    const altitude = size * Math.sqrt(3) / 2;
    if (!visible(left, top, left + size, top + altitude)) return;
    if (size <= 4) {
      context.moveTo(left + size / 2, top);
      context.lineTo(left + size, top + altitude);
      context.lineTo(left, top + altitude);
      context.closePath();
      // Keep Canvas fills small when many triangles meet at vertices.
      if (++pendingTriangles === 128) {
        context.fill();
        context.beginPath();
        pendingTriangles = 0;
      }
      return;
    }
    const half = size / 2;
    triangle(left + half / 2, top, half);
    triangle(left, top + altitude / 2, half);
    triangle(left + half, top + altitude / 2, half);
  }
  visitTiles('triangle', view, width, height, factor, yScale, (left, top, size) => {
    triangle(...projectFixed(left, top), fromViewFixed(size) * factor);
  });
  if (pendingTriangles) context.fill();
}

function drawKoch({ context, view, width, height, factor, yScale, projectFixed, visible, appearance: [, , mid] }) {
  const altitude = Math.sqrt(3) / 2;
  function edge(x1, y1, x2, y2) {
    const dx = (x2 - x1) / 3;
    const dy = (y2 - y1) / 3;
    const margin = Math.hypot(dx, dy);
    if (!visible(Math.min(x1, x2) - margin, Math.min(y1, y2) - margin, Math.max(x1, x2) + margin, Math.max(y1, y2) + margin)) return;
    if (margin <= 1.5) {
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      return;
    }
    const peakX = (x1 + x2) / 2 - dy * altitude;
    const peakY = (y1 + y2) / 2 + dx * altitude;
    edge(x1, y1, x1 + dx, y1 + dy);
    edge(x1 + dx, y1 + dy, peakX, peakY);
    edge(peakX, peakY, x2 - dx, y2 - dy);
    edge(x2 - dx, y2 - dy, x2, y2);
  }
  visitKochEdges(view, width, height, factor, yScale, (x1, y1, x2, y2) => {
    edge(...projectFixed(x1, y1), ...projectFixed(x2, y2));
  });
  context.lineCap = 'round';
  context.lineWidth = 2.4;
  context.shadowColor = mid;
  context.shadowBlur = 14;
  context.stroke();
  context.shadowBlur = 0;
  context.lineWidth = 1.1;
  context.stroke();
}

// Each vector exhibit draws from one frame:
//   context, name, view, options, preview, width, height
//   appearance    [background, low, mid, high] colors
//   project       exhibit coordinates to canvas pixels
//   projectFixed  fixed-point view coordinates to canvas pixels
//   unit          canvas pixels per exhibit unit; factor is the same per view unit
//   visible       whether a canvas rectangle (left, top, right, bottom) is on screen
const vectorExhibits = {
  takagi({ context, options, project, unit, appearance: [background, , mid, high] }) {
    const [originX, originY] = project(-takagiCenter[0], -takagiCenter[1]);
    drawTakagi(context, options.terms, originX, originY, unit, [background, mid, high]);
  },
  ammannBeenker: ({ context, project, visible, appearance: [, low, mid] }) => drawAmmannBeenker(context, project, visible, [low, mid]),
  pythagoras: (frame) => drawPythagorasTree(frame.context, frame.options.angle, frame.project, frame.unit, frame.appearance, frame.visible, frame.preview),
  cantor: (frame) => drawCantorDust(frame.context, frame.project, frame.unit, frame.appearance, frame.visible),
  ford: (frame) => drawFordCircles(frame.context, frame.project, frame.unit, frame.appearance, frame.visible),
  plant: (frame) => drawPlant(frame.context, frame.options.preset, frame.project, frame.appearance, frame.visible),
  penrose: (frame) => drawPenrose(frame.context, frame.options.mode, frame.project, frame.visible, frame.appearance),
  pinwheel: (frame) => drawPinwheel(frame.context, frame.project, frame.visible, frame.appearance),
  inversion: (frame) => drawCircleInversion(frame.context, frame.project, frame.unit, frame.appearance, frame.visible),
  maskit: (frame) => drawMaskit(frame.context, frame.project, frame.unit, frame.appearance, frame.visible, frame.preview),
  kleinian: (frame) => drawKleinian(frame.context, frame.project, frame.unit, frame.appearance, frame.visible, frame.preview, frame.options),
  apollonian: (frame) => drawApollonian(frame.context, frame.project, frame.unit, frame.appearance, frame.visible, frame.preview),
  carpet: drawCarpet,
  triangle: drawTriangle,
  koch: drawKoch,
};
// Curves with a playback position share one drawing routine.
const drawPath = (frame) => drawExhibitPath(frame.context, frame.name, frame.options, frame.project, frame.appearance, frame.visible);
// These exhibits fill the canvas with one color instead of the gradient backdrop.
const plainBackdrop = new Set(['takagi', 'ammannBeenker']);

export function createClassicRenderer(canvas, onError, onRasterFrame, onDlaMeasure) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  let aspect;
  let nativeWidth = canvas.width, nativeHeight = canvas.height;
  let raster;
  let buffer;
  let bufferContext;
  let dlaComparisonSurface;
  let dlaComparisonContext;
  const solids = new Map();
  const trajectories = new Map();

  function drawButterflyAxes() {
    const { width, height } = canvas;
    const fontSize = Math.round(Math.max(13, height / 43));
    context.font = `${fontSize}px system-ui, sans-serif`;
    context.fillStyle = '#f0f2fc';
    context.fillText('↑ エネルギー', fontSize, height - 3 * fontSize);
    context.fillText('磁束 →', fontSize, height - fontSize);
  }

  function drawDlaLabels(context, width, height) {
    const fontSize = Math.round(Math.max(12, Math.min(width, height) / 26));
    const labels = diagrams.dla.options.shape.choices;
    context.save();
    context.font = `600 ${fontSize}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    for (const panel of dlaPanels(width, height)) {
      const center = panel.x + panel.width / 2;
      const label = labels[panel.shape];
      const labelWidth = context.measureText(label).width + fontSize;
      context.fillStyle = '#151827';
      context.fillRect(center - labelWidth / 2, panel.y + fontSize * 0.5, labelWidth, fontSize * 1.6);
      context.fillStyle = '#f0f2fc';
      context.fillText(label, center, panel.y + fontSize * 0.75);
      context.fillStyle = '#626b8b';
      if (panel.x && panel.shape) context.fillRect(panel.x, 0, 1, height);
      if (panel.y && panel.shape) context.fillRect(0, panel.y, width, 1);
    }
    context.restore();
  }

  function drawRasterAxes(job) {
    if (job.name === 'butterfly') drawButterflyAxes();
    if (job.name === 'logisticBifurcation') {
      const { width, height } = canvas;
      drawLogisticAxes(context, shallowViewport(job.view, job.scale, width, height), width, height);
    }
  }

  function present(job, image, measures) {
    if (measures) onDlaMeasure?.(measures, job);
    if (job.name === 'logisticBifurcation') {
      // Let the compositor scale the preview instead of upsampling it on every input.
      if (canvas.width !== job.width) canvas.width = job.width;
      if (canvas.height !== job.height) canvas.height = job.height;
    }
    if (job.width === canvas.width && job.height === canvas.height) {
      let source = canvas;
      if (job.name === 'dla' && dlaComparing(job.options)) {
        if (!dlaComparisonSurface) {
          dlaComparisonSurface = document.createElement('canvas');
          dlaComparisonContext = dlaComparisonSurface.getContext('2d', { alpha: false, willReadFrequently: true });
          if (!dlaComparisonContext) throw new Error('Canvas 2D unavailable');
        }
        const { width, height } = canvas;
        if (dlaComparisonSurface.width !== width) dlaComparisonSurface.width = width;
        if (dlaComparisonSurface.height !== height) dlaComparisonSurface.height = height;
        // Share the composed pixels with the recorder before the display upload.
        dlaComparisonContext.putImageData(image, 0, 0);
        drawDlaLabels(dlaComparisonContext, width, height);
        source = dlaComparisonSurface;
        context.drawImage(source, 0, 0);
      } else {
        context.putImageData(image, 0, 0);
      }
      drawRasterAxes(job);
      onRasterFrame?.(source);
      return;
    }
    if (buffer.width !== job.width || buffer.height !== job.height) {
      buffer.width = job.width;
      buffer.height = job.height;
    }
    bufferContext.putImageData(image, 0, 0);
    context.imageSmoothingQuality = 'high';
    context.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    drawRasterAxes(job);
    onRasterFrame?.();
  }

  return {
    get hasNativePixels() {
      return canvas.width === nativeWidth && canvas.height === nativeHeight;
    },
    resize(width, height) {
      aspect = width / height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1600000 / (width * height)));
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      nativeWidth = pixelWidth;
      nativeHeight = pixelHeight;
      if (canvas.width === pixelWidth && canvas.height === pixelHeight) return;
      raster?.cancel();
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    },
    cancel() {
      raster?.cancel();
    },
    dispose() {
      raster?.dispose();
      for (const solid of solids.values()) solid.dispose();
      solids.clear();
    },
    draw(name, view, paletteIndex, preview = false, dragging = false, options = initialExhibitOptions(name)) {
      const { geometry, escape } = palettes[paletteIndex];
      const [background, low, mid, high, edge = '#050710'] = geometry;
      const scale = worldSpan(name, aspect) * 2 ** -view.phase;
      if (diagrams[name].solid) {
        const zoom = 2 ** (Number(view.level) + view.phase);
        if (diagrams[name].trajectory) {
          // Let CSS scale the interaction preview. The settled frame and PNG use native pixels.
          const ratio = preview ? Math.min(1, Math.sqrt(320000 / (nativeWidth * nativeHeight))) : 1;
          const width = Math.max(1, Math.round(nativeWidth * ratio));
          const height = Math.max(1, Math.round(nativeHeight * ratio));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          if (!trajectories.has(name)) trajectories.set(name, createTrajectoryRenderer(context, name));
          trajectories.get(name)(zoom, options, geometry, preview);
          return;
        }
        if (!solids.has(name)) solids.set(name, createSolidRenderer(name));
        const image = solids.get(name).draw(canvas.width, canvas.height, zoom, options, palettes[paletteIndex].geometry, preview);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return;
      }
      if (diagrams[name].raster) {
        if (!raster) {
          buffer = document.createElement('canvas');
          bufferContext = buffer.getContext('2d', { alpha: false });
          if (!bufferContext) throw new Error('Canvas 2D unavailable');
          raster = createRasterRenderer(present, onError);
        }
        const logistic = name === 'logisticBifurcation';
        const sourceWidth = logistic ? nativeWidth : canvas.width;
        const sourceHeight = logistic ? nativeHeight : canvas.height;
        // Only the Mandelbrot set spends the whole budget of its zoom level.
        const pixelBudget = diagrams[name].pixelBudget?.[preview ? 0 : 1]
          ?? Math.min(mandelbrotPixelBudget(view.level, preview, dragging), name === 'mandelbrot' ? Infinity : preview ? 28000 : 280000);
        const ratio = Math.min(1, Math.sqrt(pixelBudget / (sourceWidth * sourceHeight)));
        const width = Math.max(1, Math.round(sourceWidth * ratio));
        const height = Math.max(1, Math.round(sourceHeight * ratio));
        raster.draw({ name, options: options && { ...options }, view, scale,
          palette: diagrams[name].rasterPalette === 'geometry' ? geometry : escape, width, height, preview });
        return;
      }
      const { width, height } = canvas;
      const factor = height / scale;
      const yScale = diagrams[name].yScale;
      const project = (x, y) => [width / 2 + x * factor, height / 2 - y * factor * yScale];
      const zoom = 2 ** Number(view.level);
      const centerX = fromViewFixed(view.x), centerY = fromViewFixed(view.y);
      const frame = {
        context, name, view, options, preview, width, height, factor, yScale,
        unit: factor * zoom,
        appearance: [background, low, mid, high],
        project: (x, y) => project(x * zoom - centerX, y * zoom - centerY),
        projectFixed: (x, y) => project(fromViewFixed(x), fromViewFixed(y)),
        visible: (left, top, right, bottom) => right >= 0 && left <= width && bottom >= 0 && top <= height,
      };
      if (plainBackdrop.has(name)) {
        context.fillStyle = background;
        context.fillRect(0, 0, width, height);
      } else {
        const gradient = context.createLinearGradient(0, height, width, 0);
        gradient.addColorStop(0, low);
        gradient.addColorStop(0.5, mid);
        gradient.addColorStop(1, high);
        const backdrop = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.68);
        backdrop.addColorStop(0, background);
        backdrop.addColorStop(1, edge);
        context.fillStyle = backdrop;
        context.fillRect(0, 0, width, height);
        context.fillStyle = gradient;
        context.strokeStyle = gradient;
        context.beginPath();
      }
      (options?.progress !== undefined ? drawPath : vectorExhibits[name])(frame);
    },
  };
}
