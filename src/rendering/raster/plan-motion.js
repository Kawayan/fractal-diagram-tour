import { alignFrame, gapBetween, placeFrame } from './frames.js';
import { costOf } from './pace.js';
import { gridUnderView } from './plan-rest.js';
import { enclose, intersect } from './regions.js';
import { ranks } from './scene.js';

export const slideAhead = 160; // ms of a move for which the edges are computed in advance
const farthestSlide = 0.5; // of the shorter side of the view that these edges may be wide
const slowSlide = 40; // ms that the edges may take without a preview
const longestWork = 220; // ms that a picture may take while the view moves
const quickEnd = 60; // ms that the first picture of the end of a motion may take
const developTime = 450; // ms that a picture made of samples needs to be worth it
// Pictures of a zoom are this many levels, or heights of the view, apart.
const zoomSpacing = 0.08, shiftSpacing = 0.2;
// While a picture is made for the end of its zoom or move, this share of it may pass by.
const zoomPerPicture = 0.5, shiftPerPicture = 0.35;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const areNear = (frame, other, spacing = 1) => {
  const { levels, shift } = gapBetween(frame, other);
  return Math.max(levels / zoomSpacing, shift / shiftSpacing) < spacing;
};

// A move without a zoom needs only the edge that comes into view. Returns whether it is one.
function slide(scene) {
  const { request } = scene, soon = placeFrame(scene.frameIn(slideAhead), request.frame);
  if (soon && Math.abs(soon.ratio - 1) > 1e-6) return false;
  const far = farthestSlide * Math.min(request.frame.width, request.frame.height);
  const [x, y] = (request.ahead && soon ? [soon.x, soon.y] : [request.drift.x, request.drift.y]).map((by) => Math.round(clamp(by, -far, far)));
  const picture = gridUnderView(scene, { x, y });
  if (!picture) return false;
  scene.target = picture;
  picture.purpose = 'target';
  const area = scene.viewIn(picture.frame), box = enclose(area, { ...area, x: area.x + x, y: area.y + y });
  for (const other of scene.pictures) if (other !== picture && other.working && other.purpose !== 'preview') scene.abandon(other);
  picture.want(box, { fine: true, rank: ranks.target, broad: true });
  if (picture.timeLeft(area) / scene.lanes > slowSlide && !scene.isWaitingFor('preview')
    && scene.coarsenessIn(request.frame) > 1.5 * scene.coarsenessAt(scene.quickShare())) scene.startPreview();
  return true;
}

// Whether a picture in the making will still show something of the coming views.
function isUseful(scene, { frame }) {
  const { width, height } = scene.request.frame;
  return [0, 250].some((ms) => {
    const place = placeFrame(frame, scene.frameIn(ms));
    if (!place || place.ratio > 3 || place.ratio * frame.height < 0.25 * height) return false;
    const { x, y, ratio } = place;
    return Boolean(intersect({ x, y, width: ratio * frame.width, height: ratio * frame.height }, { x: 0, y: 0, width, height }));
  });
}

// ms until there is a picture at full resolution.
function fullTime(scene) {
  if (scene.kind === 'samples') return developTime;
  const { name, frame: { width, height } } = scene.request;
  return 4 + costOf(name, 1) * width * height / scene.lanes;
}

function start(scene, frame, share, fine = false) {
  const picture = scene.create(frame, 'ahead', share);
  picture.want?.(picture.whole, { fine, rank: ranks.ahead });
}

// Without a known course, the present view is drawn as well as the time allows.
function sharpen(scene, coarseness) {
  const share = clamp(Math.sqrt(longestWork / fullTime(scene)), scene.quickShare(), 1);
  if (1 / share > coarseness / 1.2) return;
  start(scene, scene.request.frame, share > 0.8 ? 1 : share);
}

// The motion is about to end: draws the view as it will stay, in full. If that takes long, a
// coarser picture comes first, because the wheel may well be turned further before it is done.
function planEnd(scene, end, inWork) {
  const isEnd = (picture) => picture.full && alignFrame(end, picture.frame);
  for (const picture of inWork) if (picture.grid && !isEnd(picture) && picture.share(picture.whole) < 0.5) scene.abandon(picture);
  const share = clamp(Math.sqrt(quickEnd / fullTime(scene)), scene.quickShare(), 1);
  if (inWork.some((picture) => picture.full && !isEnd(picture) && picture.working)) return;
  if (scene.kind === 'pixels' && share < 0.7 && scene.coarsenessIn(end) > 1.3 / share) {
    if (!inWork.some((picture) => !picture.full && areNear(end, picture.frame))) start(scene, end, share);
    return;
  }
  const last = scene.picturesOf(scene.request).find((picture) => isEnd(picture) && (picture.working || picture.isFine(picture.whole)));
  if (last) last.want?.(last.whole, { fine: true, rank: ranks.ahead });
  else start(scene, end, 1, true);
}

// On a known course, draws the views that will be reached when their pictures are done. Each
// is first seen smaller, in the middle of the last one, and grows with it until it fills the
// view, so that the picture stays sharp and no change is seen.
function planAhead(scene, inWork) {
  const { kind, request, pool } = scene, end = scene.frameIn(1000);
  if (kind === 'pixels' && areNear(scene.frameIn(100), end, 0.7)) return planEnd(scene, end, inWork);
  if (kind === 'pixels') {
    // The last bands of a picture leave workers idle, so the next one may begin.
    if (inWork.some((picture) => picture.tasks > pool.size) || inWork.length > 1) return;
  } else {
    const running = scene.picturesOf(request).find((picture) => picture.working);
    if (running && (!running.canvas || (kind === 'samples' && running.full && performance.now() - running.started < developTime))) return;
  }
  const full = fullTime(scene), quick = scene.quickShare();
  const before = inWork.reduce((sum, picture) => sum + picture.timeLeft(picture.whole), 0) / scene.lanes;
  const speed = gapBetween(scene.frameIn(0), scene.frameIn(60));
  const share = clamp(Math.min(
    zoomPerPicture * 60 / (speed.levels * full), shiftPerPicture * 60 / (speed.shift * full), longestWork / full), quick * quick, 1);
  let ms = before + 2 * (kind === 'samples' ? full : share * full);
  let next = scene.frameIn(ms);
  if (areNear(next, end, 0.7)) return planEnd(scene, end, inWork);
  const own = scene.picturesOf(request).filter((picture) => picture.full);
  const spacing = kind === 'samples' ? 3 : 1;
  const latest = own.findLast(({ purpose }) => purpose !== 'around');
  const limit = ms + 500;
  while (latest && areNear(next, latest.frame, spacing)) {
    ms += 40;
    if (ms > limit) {
      // There is time to antialias the one that comes next.
      if (isUseful(scene, latest)) latest.want?.(latest.whole, { fine: true, rank: ranks.ahead });
      return;
    }
    next = scene.frameIn(ms);
  }
  if (kind !== 'pixels') for (const picture of own) if (picture.working) picture.stop();
  start(scene, next, Math.sqrt(share));
}

// Keeps a moving view as sharp as the time allows.
export function planMotion(scene) {
  const { request } = scene;
  if (scene.kind === 'pixels' && slide(scene)) return;
  scene.target = undefined;
  for (const picture of scene.pictures) {
    if (!picture.working) continue;
    if (picture.request.key !== request.key || picture.purpose === 'around' || !isUseful(scene, picture)) scene.abandon(picture);
    // Antialiasing is for pictures that are about to be reached.
    else if (picture.purpose === 'target') picture.want?.(picture.whole, { rank: ranks.target });
  }
  const inWork = scene.picturesOf(request).filter((picture) => picture.working && !picture.covers(picture.whole));
  const coarseness = scene.coarsenessIn(request.frame);
  if (coarseness > 1.5 * scene.coarsenessAt(scene.quickShare())) {
    if (!scene.isWaitingFor('preview')) scene.startPreview();
  } else if (request.ahead) {
    planAhead(scene, inWork);
  } else if (!inWork.length && coarseness > 1.2) {
    sharpen(scene, coarseness);
  }
}
