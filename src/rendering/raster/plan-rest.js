import { alignFrame, cutFrame } from './frames.js';
import { costOf } from './pace.js';
import { areaOf, covers, enclose, intersect, subtract } from './regions.js';
import { ranks } from './scene.js';

const spareRoom = 0.25; // of the shorter side of the view, on each side of a canvas for moves
const patience = 90; // ms for which a view may wait for its first picture without a preview
const aroundView = 4; // how much wider the surroundings are than the view
const aroundTime = 400; // ms that all workers together may take for the surroundings

// The picture of a 'pixels' exhibit whose grid the view lies on, with the whole view on its
// canvas. Pixels that are there need not be computed again after a move. `drift` is how far the
// view will move soon, so that there is room for its next edges as well.
export function gridUnderView(scene, drift = { x: 0, y: 0 }) {
  let best, most = 0;
  for (const picture of scene.picturesOf(scene.request)) {
    const area = picture.grid && picture.full && scene.viewIn(picture.frame);
    const seen = area && intersect(area, picture.whole);
    if (!seen) continue;
    const known = areaOf([seen]) - areaOf(subtract([seen], picture.known));
    const worth = known + (areaOf([seen]) === areaOf([area]) ? 1 : 0) + (picture.working ? 1 : 0);
    if (worth > most) [best, most] = [picture, worth];
  }
  if (!best) return;
  const view = scene.viewIn(best.frame), area = enclose(view, { ...view, x: view.x + drift.x, y: view.y + drift.y });
  if (covers([best.whole], area)) return best;
  // The view is about to leave the canvas: go on with a larger one around it.
  const margin = Math.round(spareRoom * Math.min(view.width, view.height));
  const box = { x: area.x - margin, y: area.y - margin, width: area.width + 2 * margin, height: area.height + 2 * margin };
  if (!best.finished) {
    best.moveTo(box);
    return best;
  }
  const larger = scene.create(cutFrame(best.frame, box), 'target');
  larger.adopt(best);
  return larger;
}

function pictureOfView(scene) {
  const { frame } = scene.request;
  return scene.picturesOf(scene.request).find((picture) => {
    const corner = picture.full && (picture.working || picture.isFine()) && alignFrame(frame, picture.frame);
    return corner && !corner.x && !corner.y && picture.frame.width === frame.width && picture.frame.height === frame.height;
  });
}

// Draws the view in full, with a preview first if there is little to see until then.
export function planRest(scene) {
  const { request, pool } = scene;
  const target = (scene.kind === 'pixels' ? gridUnderView(scene) : pictureOfView(scene)) ?? scene.create(request.frame, 'target');
  scene.target = target;
  target.purpose = 'target';
  const area = scene.viewIn(target.frame) ?? target.whole;
  const isPoor = scene.canvas.isConnected && scene.coarsenessIn(request.frame) > 2 * scene.coarsenessAt(scene.quickShare());
  for (const picture of scene.pictures) {
    if (picture === target || !picture.working) continue;
    const helps = isPoor ? 'preview' : scene.isDone() && 'around';
    if (picture.purpose !== helps || picture.request.key !== request.key) scene.abandon(picture);
  }
  const wait = target.timeLeft(area) / scene.lanes + (pool.up ? 0 : patience);
  if (isPoor && wait > patience && !scene.isWaitingFor('preview')) scene.startPreview();
  target.want?.(area, { fine: true, rank: ranks.target });
}

// Draws one coarse picture of the surroundings, so that a move or a step back never shows a border.
export function planSurroundings(scene) {
  const { request: { frame, name }, request } = scene;
  const grow = (aroundView - 1) / 2;
  const wide = cutFrame(frame, {
    x: -Math.round(grow * frame.width), y: -Math.round(grow * frame.height), width: aroundView * frame.width, height: aroundView * frame.height,
  });
  const share = Math.min(1 / aroundView, scene.kind === 'pixels'
    ? Math.sqrt(aroundTime * scene.lanes / costOf(name, 0) / (wide.width * wide.height)) : scene.quickShare(wide));
  if (scene.coarsenessIn(wide) <= 1.5 * scene.coarsenessAt(share)) return;
  for (const picture of scene.picturesOf(request)) if (picture.purpose === 'around') scene.remove(picture);
  const picture = scene.create(wide, 'around', share);
  picture.want?.(picture.whole, { rank: ranks.around });
}
