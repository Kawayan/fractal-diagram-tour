import { renderDla } from '../../diagrams/dla.js';
import { renderAutomaton, renderBuddhabrot, renderPointExhibit } from '../../diagrams/point-exhibits.js';
import { dlaComparing, dlaPanels } from '../../view/dla-layout.js';
import { renderButterfly } from '../../diagrams/hofstadter.js';
import { renderLyapunov } from '../../diagrams/lyapunov.js';
import { renderLogisticBifurcation } from '../../diagrams/logistic-bifurcation.js';
import { renderRauzy } from '../../diagrams/rauzy.js';
import { renderHyperbolic } from '../../diagrams/hyperbolic.js';
import { makeColorRamp, renderEscapeTime, shallowViewport } from './mandelbrot.js';

function renderDlaPanels({ options, view, scale, width, height, palette }, viewport, isCurrent) {
  const compare = dlaComparing(options) && Math.max(width, height) >= 3;
  const panels = compare ? dlaPanels(width, height) : [{ shape: options.shape, x: 0, y: 0, width, height }];
  for (const panel of panels) {
    const panelScale = compare ? scale * panel.height / Math.min(panel.width, panel.height) : scale;
    panel.viewport = shallowViewport(view, panelScale, panel.width, panel.height);
  }
  return renderDla(options, panels, width, height, makeColorRamp(palette), isCurrent);
}

const renderPoints = ({ name, options, width, height, preview, palette }, viewport, isCurrent) =>
  renderPointExhibit(name, options, viewport, width, height, preview, makeColorRamp(palette), isCurrent);

// The raster exhibits with a renderer of their own, by name. Each gets the job, the
// viewport (the top-left sample and the step per pixel) and isCurrent, and returns the
// RGBA pixels as an ArrayBuffer, or nothing once the job is stale.
const renderers = {
  rauzy: ({ width, height, preview, palette, thumbnail }, viewport, isCurrent) =>
    renderRauzy(viewport, width, height, preview, palette, isCurrent, thumbnail),
  dla: renderDlaPanels,
  fern: renderPoints,
  flame: renderPoints,
  dejong: renderPoints,
  clifford: renderPoints,
  gumowskiMira: renderPoints,
  henon: renderPoints,
  ikeda: renderPoints,
  tinkerbell: renderPoints,
  butterfly: ({ width, height, preview, palette }, viewport, isCurrent) =>
    renderButterfly(viewport, width, height, preview, makeColorRamp(palette), isCurrent),
  hyperbolic: ({ options, width, height, preview, palette }, viewport, isCurrent) =>
    renderHyperbolic(viewport, width, height, preview, options.tiling, makeColorRamp(palette), isCurrent),
  lyapunov: ({ width, height, preview, palette }, viewport, isCurrent) =>
    renderLyapunov(viewport, width, height, preview, makeColorRamp(palette), isCurrent),
  logisticBifurcation: ({ width, height, preview, palette }, viewport, isCurrent) =>
    renderLogisticBifurcation(viewport, width, height, preview, makeColorRamp(palette), isCurrent),
  buddha: ({ options, width, height, palette }, viewport, isCurrent) =>
    renderBuddhabrot(options, viewport, width, height, makeColorRamp(palette), isCurrent),
  automaton: ({ options, width, height, palette }, viewport) =>
    renderAutomaton(options.rule, viewport, width, height, makeColorRamp(palette)),
};

// Renders one raster job. Exhibits without an entry above are escape-time fractals.
export async function renderRaster(job, isCurrent, kernel, onKernelError) {
  const render = renderers[job.name];
  if (!render) return renderEscapeTime(job, isCurrent, kernel, onKernelError);
  return render(job, shallowViewport(job.view, job.scale, job.width, job.height), isCurrent);
}
