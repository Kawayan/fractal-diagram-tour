import { toViewFixed, viewUnit } from '../view/classic-view.js';

// The picture in fixed-point view coordinates, for figures that can be drawn at any zoom level.
// Their large parts are divided there. What is at most a few times larger than the picture
// goes on in canvas pixels.
//   size      one exhibit unit
//   limit     the size from which on parts are handed over to canvas pixels
//   box       a rectangle [left, bottom, right, top] that holds all of these parts
//   visible   whether a rectangle (left, top, right, bottom) is on screen
export function fixedPlane({ view, width, height, factor, yScale }) {
  const halfWidth = toViewFixed((width / 2 + 16) / factor);
  const halfHeight = toViewFixed((height / 2 + 16) / (factor * yScale));
  const extent = halfWidth > halfHeight ? halfWidth : halfHeight;
  return {
    size: viewUnit << view.level,
    limit: 8n * extent,
    box: [-32n * extent, -32n * extent, 32n * extent, 32n * extent],
    visible: (left, top, right, bottom) =>
      right >= -halfWidth && left <= halfWidth && bottom <= halfHeight && top >= -halfHeight,
  };
}
