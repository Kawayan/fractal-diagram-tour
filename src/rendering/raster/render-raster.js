import { renderDla } from '../../diagrams/dla-picture.js';
import { renderAutomaton } from '../../diagrams/automaton.js';
import { renderBuddhabrot } from '../../diagrams/buddhabrot.js';
import { renderInvertibleMap } from '../../diagrams/invertible-maps.js';
import { renderPointExhibit } from '../../diagrams/point-exhibits.js';
import { renderButterfly } from '../../diagrams/hofstadter.js';
import { renderLyapunov } from '../../diagrams/lyapunov.js';
import { renderLogisticBifurcation } from '../../diagrams/logistic-bifurcation.js';
import { renderRauzy } from '../../diagrams/rauzy.js';
import { renderHyperbolic } from '../../diagrams/hyperbolic.js';
import { renderMaskit } from '../../diagrams/maskit-picture.js';
import { renderComplexMap } from './complex-maps.js';
import { renderQuadratic } from './quadratic.js';
import { shallowViewport } from './viewport.js';


// The raster exhibits with a renderer of their own, by name. Each gets the job, the
// viewport (the top-left sample and the step per pixel), isCurrent, emit and gather, and
// returns the RGBA pixels as an ArrayBuffer, or nothing once the job is stale. A job
// describes one picture or a part of it:
//   name, options  the exhibit and its settings
//   view, scale    the camera, and the height of the view in world units at zoom level 0
//   palette        {cycle, peak, ink} from palettes.js
//   width, height  the size of the whole picture in pixels
//   viewHeight     the height of the view in pixels of the picture, for things whose size goes
//                  with the view: a picture may be a strip of the view, or more than it
//   dot            pixels of the picture per CSS pixel, for things of a fixed size
//   pass           0 for a small picture that has to come at once, 1 for one at full
//                  resolution, 2 to refine that
//   rows           [from, to] of the picture to compute (`raster: 'pixels'` exhibits)
//   part, parts    which share of the samples to add up (`raster: 'samples'` exhibits)
//   picture        a number shared by all jobs of one picture
// A renderer that improves its picture over time passes the pixels of each complete
// intermediate picture to emit(pixels, share). `share` tells how much of all samples it has,
// from 0 to 1, because a noisy picture must not replace a better one of a view nearby.
//
// Pictures of different sizes and views lie side by side and on top of each other, so colors
// and brightness must not depend on width and height, or on what else is in the picture, such
// as an exposure for what is in sight. After a move, the new edge of a 'pixels' exhibit is a
// picture of its own with one more pixel around it; tests/raster-parts.test.mjs compares its
// colors with those of the whole. The jobs of one picture run in several workers, but a worker
// runs one job after the other, so what they share can stay in a variable. A renderer has to
// look at isCurrent, and let messages in, about every 10 ms (see yield-task.js).
//
// The parts of a 'samples' picture run at the same time, each with its own random numbers.
// Part 0 collects the sums of the others, turns them into colors and returns the picture;
// the others return nothing. All parts take the same number of steps:
//   gather.send(buffer)     in parts 1 and up, passes the sums of a step to part 0. The
//                           buffer is moved, so send a copy of sums that are still in use.
//   await gather.receive()  in part 0, waits for one buffer from every other part. It is
//                           empty with a single part, and undefined once the job is stale.
const renderers = {
  rauzy: renderRauzy,
  dla: renderDla,
  fern: renderPointExhibit,
  flame: renderPointExhibit,
  dejong: renderPointExhibit,
  clifford: renderPointExhibit,
  gumowskiMira: renderInvertibleMap,
  henon: renderInvertibleMap,
  ikeda: renderInvertibleMap,
  tinkerbell: renderPointExhibit,
  butterfly: renderButterfly,
  hyperbolic: renderHyperbolic,
  lyapunov: renderLyapunov,
  logisticBifurcation: renderLogisticBifurcation,
  buddha: renderBuddhabrot,
  automaton: renderAutomaton,
  maskit: renderMaskit,
};

const alone = { send() {}, receive: async () => [] };

// Renders one raster job. Exhibits without an entry above are maps of the complex plane.
export async function renderRaster(job, isCurrent, { kernel, onKernelError, emit = () => {}, gather = alone } = {}) {
  if (job.name === 'mandelbrot' || job.name === 'julia') return renderQuadratic(job, isCurrent, kernel, onKernelError);
  const render = renderers[job.name];
  if (!render) return renderComplexMap(job, isCurrent);
  return render(job, shallowViewport(job.view, job.scale, job.width, job.height), isCurrent, emit, gather);
}
