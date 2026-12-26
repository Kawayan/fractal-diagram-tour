import { viewUnit } from '../../view/classic-view.js';

// A frame is the part of the plane that a picture shows:
//   view           the camera at its center
//   scale          its height in world units at zoom level 0
//   width, height  its size in pixels

const unit = Number(viewUnit);
// Frames that are more zoom levels apart than this have nothing to show each other.
const farthest = 40;

const stepOf = ({ scale, height }) => scale / height;

// Where a frame lies on another one, in pixels of that one: its top left corner, and the size
// of its pixels. The distance of the centers is taken before it is rounded to a double, so
// the place is right at any depth.
export function placeFrame(frame, onto) {
  const depth = Number(onto.view.level - frame.view.level);
  if (Math.abs(depth) > farthest) return;
  const shift = BigInt(Math.abs(depth));
  const perUnit = 2 ** Math.min(0, depth) / unit / stepOf(onto);
  const distance = (from, to) => Number(depth > 0 ? (to << shift) - from : to - (from << shift)) * perUnit;
  const ratio = stepOf(frame) / stepOf(onto) * 2 ** depth;
  return {
    ratio,
    x: (onto.width - ratio * frame.width) / 2 + distance(onto.view.x, frame.view.x),
    y: (onto.height - ratio * frame.height) / 2 - distance(onto.view.y, frame.view.y),
  };
}

// The same in whole pixels, or nothing if the pixels are not of the same size. On the second
// frame, both show the same grid of points within half a pixel then, best at its center.
export function alignFrame(frame, onto) {
  const place = placeFrame(frame, onto);
  if (!place || !(Math.abs(place.ratio - 1) * Math.max(onto.width, onto.height) <= 1)) return;
  const align = (start, size) => Math.round(size / 2 - (size / 2 - start) / place.ratio);
  const x = align(place.x, onto.width), y = align(place.y, onto.height);
  if (Number.isSafeInteger(x) && Number.isSafeInteger(y)) return { x, y };
}

// How far two frames are apart, in zoom levels and in heights of the first one.
export function gapBetween(frame, other) {
  const place = placeFrame(other, frame);
  if (!place) return { levels: Infinity, shift: Infinity };
  const x = place.x + (place.ratio * other.width - frame.width) / 2, y = place.y + (place.ratio * other.height - frame.height) / 2;
  return { levels: Math.abs(Math.log2(place.ratio * other.height / frame.height)), shift: Math.hypot(x, y) / frame.height };
}

// The frame of a rectangle in the pixels of a frame, on the same grid.
export function cutFrame(frame, { x, y, width, height }) {
  const step = stepOf(frame);
  const toFixed = (pixels) => BigInt(Math.round(pixels * step * unit));
  return {
    view: {
      ...frame.view,
      x: frame.view.x + toFixed(x + width / 2 - frame.width / 2),
      y: frame.view.y - toFixed(y + height / 2 - frame.height / 2),
    },
    scale: step * height, width, height,
  };
}

// The same part of the plane in fewer pixels. It may reach a little beyond the edges.
export function shrinkFrame(frame, share) {
  const height = Math.max(1, Math.ceil(frame.height * share));
  const width = Math.max(1, Math.ceil(frame.width * height / frame.height));
  return { ...frame, width, height };
}
