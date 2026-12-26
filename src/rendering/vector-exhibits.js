import { fromViewFixed } from '../view/classic-view.js';
import { hueOf, toneOf } from './color-ramp.js';
import { drawAmmannBeenker } from '../diagrams/ammann-beenker.js';
import { drawPlant } from '../diagrams/plants.js';
import { drawCantorDust } from '../diagrams/cantor-dust.js';
import { drawCircleInversion } from '../diagrams/circle-inversion.js';
import { drawApollonian, drawFordCircles } from '../diagrams/circle-packings.js';
import { drawExhibitPath } from '../diagrams/curves.js';
import { drawKleinian } from '../diagrams/kleinian-picture.js';
import { drawPenrose } from '../diagrams/penrose.js';
import { drawPinwheel } from '../diagrams/pinwheel.js';
import { drawPythagorasTree } from '../diagrams/pythagoras.js';
import { drawSelfSimilar } from '../diagrams/self-similar.js';
import { drawTakagi } from '../diagrams/takagi.js';
import { diagrams } from '../diagrams/diagram-catalog.js';

// Each vector exhibit draws from one frame, on a backdrop that is already painted:
//   context, name, view, options, width, height
//   moving        the view is moving, so speed matters more than the last detail
//   dot           canvas pixels per CSS pixel, for line widths
//   palette       the palette, for figures that mix their own colors
//   tone          the CSS color for a brightness in [0, 1], from the ink to the lightest tone
//   hue           the CSS color for a position on the cyclic gradient, in cycles
//   appearance    [background, low, mid, high] colors
//   project       exhibit coordinates to canvas pixels
//   projectFixed  fixed-point view coordinates to canvas pixels
//   unit          canvas pixels per exhibit unit; factor is the same per view unit
//   visible       whether a canvas rectangle (left, top, right, bottom) is on screen
const vectorExhibits = {
  takagi: drawTakagi,
  ammannBeenker: drawAmmannBeenker,
  pythagoras: drawPythagorasTree,
  cantor: drawCantorDust,
  ford: drawFordCircles,
  plant: drawPlant,
  penrose: drawPenrose,
  pinwheel: drawPinwheel,
  inversion: drawCircleInversion,
  kleinian: drawKleinian,
  apollonian: drawApollonian,
  carpet: drawSelfSimilar,
  triangle: drawSelfSimilar,
  koch: drawSelfSimilar,
};

// Draws one exhibit made of lines and fills, with the backdrop behind it. The view is
// `scale` view units tall on the canvas, which has `dot` pixels per CSS pixel.
export function drawVectorExhibit(context, { name, view, scale, palette, options, moving, dot = 1 }) {
  const { width, height } = context.canvas;
  const [background, low, mid, high, edge] = palette.geometry;
  const factor = height / scale;
  const { yScale } = diagrams[name];
  const project = (x, y) => [width / 2 + x * factor, height / 2 - y * factor * yScale];
  const zoom = 2 ** Number(view.level);
  const centerX = fromViewFixed(view.x), centerY = fromViewFixed(view.y);
  const frame = {
    context, name, view, options, moving, dot, width, height, factor, yScale,
    unit: factor * zoom,
    palette,
    tone: toneOf(palette),
    hue: hueOf(palette),
    appearance: [background, low, mid, high],
    project: (x, y) => project(x * zoom - centerX, y * zoom - centerY),
    projectFixed: (x, y) => project(fromViewFixed(x), fromViewFixed(y)),
    visible: (left, top, right, bottom) => right >= 0 && left <= width && bottom >= 0 && top <= height,
  };
  const backdrop = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.68);
  backdrop.addColorStop(0, background);
  backdrop.addColorStop(1, edge);
  context.fillStyle = backdrop;
  context.fillRect(0, 0, width, height);
  const gradient = context.createLinearGradient(0, height, width, 0);
  gradient.addColorStop(0, low);
  gradient.addColorStop(0.5, mid);
  gradient.addColorStop(1, high);
  context.fillStyle = gradient;
  context.strokeStyle = gradient;
  context.beginPath();
  // Curves with a playback position share one drawing routine.
  (options?.progress !== undefined ? drawExhibitPath : vectorExhibits[name])(frame);
}
