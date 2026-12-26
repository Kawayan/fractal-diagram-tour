import { diagrams } from '../../diagrams/diagram-catalog.js';
import { dlaComparing, dlaPanels } from '../../view/dla-layout.js';
import { assess, fills } from './compositor.js';
import { alignFrame, cutFrame, placeFrame, shrinkFrame } from './frames.js';
import { createGridPicture } from './grid-picture.js';
import { costOf } from './pace.js';
import { enclose } from './regions.js';
import { createSampledPicture, previewGrain } from './sampled-picture.js';

// What comes first when the workers are busy. Antialiasing comes two ranks later.
export const ranks = { preview: 0, target: 1, ahead: 2, around: 5 };

const previewTime = 26; // ms that all workers together may take for a preview
const sampledPreview = 1e5; // pixels of a preview made of samples
// How many pictures are kept: those on the way, and finished ones.
const mostPassing = 5, mostFinished = 5;
// Pixels of all pictures that are kept, of four bytes each.
const mostPixels = 28e6;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const panesOf = ({ name, options }) => name === 'dla' && dlaComparing(options)
  ? (width, height) => dlaPanels(width, height, options.columns) : undefined;

// The pictures of a canvas, what it is asked to show, and how the two fit together. The
// planners in plan-rest.js and plan-motion.js decide by this what the workers compute next.
//   request  the last request, see raster-renderer.js
//   shown    the request whose exhibit, palette and options are on the canvas
//   target   the picture for the view at rest
export function createScene({ canvas, pool, onChange, onError, onMeasures }) {
  let pictures = [];

  const scene = {
    canvas, pool, panesOf,
    request: undefined, shown: undefined, target: undefined,
    get pictures() {
      return pictures;
    },
    get kind() {
      return diagrams[scene.request.name].raster;
    },
    // How many workers share the work on one picture evenly.
    get lanes() {
      return scene.kind === 'pixels' ? pool.size : 1;
    },
    get isVisible() {
      return Boolean(canvas.isConnected) && !globalThis.document?.hidden;
    },

    picturesOf: ({ key }) => pictures.filter((picture) => picture.request.key === key),
    // A picture for later is shown once it is complete, that of the present view as it grows.
    canShow: (picture) => picture.purpose === 'target' || picture.covers(picture.whole),
    layersOf: (request) => scene.picturesOf(request).filter(scene.canShow),
    isWaitingFor: (purpose) => scene.picturesOf(scene.request).some((picture) => picture.working && picture.purpose === purpose),
    // How coarse a frame looks with what there is, see assess().
    coarsenessIn: (frame, request = scene.request) => assess(scene.layersOf(request), frame, panesOf(request)),

    // Whether there is a picture of the whole frame.
    canFill: (frame, request) => fills(scene.layersOf(request), frame, panesOf(request)),

    // Where the view lies on a frame of the same grid of pixels. The compositor puts the frame on
    // the view in the same way, so both agree on the pixels that are seen.
    viewIn(frame) {
      const { frame: view } = scene.request, corner = alignFrame(frame, view);
      return corner && { x: -corner.x, y: -corner.y, width: view.width, height: view.height };
    },
    // The view expected some ms from now, or the present one.
    frameIn(ms) {
      const { frame, ahead, time } = scene.request;
      const view = ahead?.(ms + performance.now() - time);
      return view ? { ...frame, view, scale: frame.scale * 2 ** (frame.view.phase - view.phase) } : frame;
    },
    // Whether the finished picture of the view at rest is there.
    isDone() {
      const { request, target } = scene;
      return Boolean(target) && !request.moving && target.request.key === request.key && target.isFine(scene.viewIn(target.frame) ?? target.whole);
    },

    // Begins a picture. `share` is that of the resolution; one below 1 makes it a preview.
    create(frame, purpose, share = 1) {
      const { kind, request } = scene, small = share < 1 ? shrinkFrame(frame, share) : frame;
      const sizes = { viewHeight: request.frame.height * small.height / frame.height, dot: request.dot * small.height / frame.height };
      const settings = { pool, request, frame: small, sizes, purpose, background: !canvas.isConnected, onChange, onError };
      const picture = kind === 'pixels' ? createGridPicture({ ...settings, firstPass: share < 1 ? 0 : 1 })
        : createSampledPicture({ ...settings, kind, pass: share < 1 ? 0 : 1, rank: ranks[purpose], onMeasures });
      pictures.push(picture);
      return picture;
    },
    remove(picture) {
      pictures = pictures.filter((each) => each !== picture);
      picture.release();
      if (picture === scene.target) scene.target = undefined;
    },
    // Ends the work on a picture, and forgets it unless there is something to see on it.
    abandon(picture) {
      picture.stop();
      if (!picture.canvas || !scene.canShow(picture)) scene.remove(picture);
    },
    clear() {
      for (const picture of pictures) picture.release();
      pictures = [];
      scene.shown = scene.target = undefined;
    },

    // The share of the resolution at which a picture arrives within the time for a preview. The
    // time for samples hardly depends on the number of pixels, and neither does much of the time
    // for a picture that one worker computes as a whole.
    quickShare({ width, height } = scene.request.frame) {
      const lanes = pool.up ? scene.lanes : 1, least = scene.kind === 'pixels' ? 15000 : 60000;
      const pixels = scene.kind === 'samples' ? sampledPreview : clamp(previewTime * lanes / costOf(scene.request.name, 0), least, 2e6);
      return Math.min(1, Math.sqrt(pixels / (width * height)));
    },
    // How coarse a preview at a share of the resolution looks, in the measure of assess().
    coarsenessAt: (share) => (scene.kind === 'samples' ? 1 + previewGrain : 1) / share,
    // Covers the present view and that of the next moments in one coarse picture. If they are too
    // far apart, it shows the view as it will be when the picture is there.
    startPreview() {
      const { frame, ahead } = scene.request, later = ahead && placeFrame(scene.frameIn(100), frame);
      let wide = scene.frameIn(previewTime + 10);
      if (later) {
        const { x, y, ratio } = later;
        const box = enclose({ x: 0, y: 0, width: frame.width, height: frame.height }, {
          x: Math.floor(x), y: Math.floor(y), width: Math.ceil(ratio * frame.width) + 1, height: Math.ceil(ratio * frame.height) + 1,
        });
        if (Math.max(box.width / frame.width, box.height / frame.height) < 2.5) wide = cutFrame(frame, box);
      }
      const picture = scene.create(wide, 'preview', scene.quickShare(wide));
      picture.want?.(picture.whole, { rank: ranks.preview });
    },

    // Forgets pictures that are of little use: those of another exhibit as soon as they are off
    // the canvas, and the older ones if there are too many. The first finished picture stays,
    // because it is that of the initial view as a rule.
    trim() {
      const { request, shown, target } = scene;
      const idle = pictures.filter((picture) => !picture.working && picture !== target);
      // While the options keep changing, a finished picture of older ones may still wait to be shown.
      const isNext = ({ request: { name, look, time } }) => name === request.name && look === request.look && !(time < shown?.time);
      const isCurrent = (picture) => picture.request.key === request.key || picture.request.key === shown?.key || isNext(picture);
      const isForeign = ({ request: { name } }) => name !== request.name && name !== shown?.name;
      const around = idle.filter(({ purpose }) => purpose === 'around');
      const passing = idle.filter(({ finished, purpose }) => !finished && purpose !== 'around');
      const finished = idle.filter((picture) => picture.finished && !isForeign(picture)).sort((a, b) => a.finished - b.finished);
      const first = finished.find(({ request: { key } }) => key === request.key);
      const later = finished.filter((picture) => picture !== first);
      const doomed = new Set([
        ...idle.filter(isForeign), ...[...passing, ...around].filter((picture) => !isCurrent(picture)),
        ...passing.filter(isCurrent).slice(0, -mostPassing), ...around.filter(isCurrent).slice(0, -1), ...later.slice(0, 1 - mostFinished),
      ]);
      const sizeOf = ({ whole }) => whole.width * whole.height;
      let size = pictures.reduce((sum, picture) => doomed.has(picture) ? sum : sum + sizeOf(picture), 0);
      for (const picture of [...later, ...passing, first]) {
        if (size <= mostPixels) break;
        if (!picture || doomed.has(picture) || (picture.request.key === shown?.key && shown.key !== request.key)) continue;
        doomed.add(picture);
        size -= sizeOf(picture);
      }
      for (const picture of doomed) scene.remove(picture);
    },
  };
  return scene;
}
