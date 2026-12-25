import { viewUnit } from '../../view/classic-view.js';

// The world coordinates of a raster picture in doubles: its top-left sample and the step
// between samples. `scale` is the height of the view in world units at zoom level 0.
export function shallowViewport(view, scale, width, height) {
  const zoomScale = 2 ** -Number(view.level);
  const step = scale * zoomScale / height;
  const left = Number(view.x) / Number(viewUnit) * zoomScale - (width - 1) * step / 2;
  const top = Number(view.y) / Number(viewUnit) * zoomScale + (height - 1) * step / 2;
  return { left, top, step };
}
