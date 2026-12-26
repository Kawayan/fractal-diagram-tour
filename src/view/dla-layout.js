import { dlaModels } from '../diagrams/diagram-catalog.js';

// Cluster-cluster aggregation has no seed shape, so it is always shown alone.
export function dlaComparing(options) {
  return Boolean(options?.compare) && options.model !== dlaModels.cca;
}

// The clusters of a comparison stand side by side in a wide picture and one below the other in a
// high one, unless `columns` tells it.
export function dlaPanels(width, height, columns = width >= height) {
  const length = columns ? width : height;
  const extent = Math.floor(length / 3);
  const offset = Math.floor((length - extent * 3) / 2);
  return [0, 1, 2].map((shape) => ({
    shape,
    x: columns ? offset + shape * extent : 0,
    y: columns ? 0 : offset + shape * extent,
    width: columns ? extent : width,
    height: columns ? height : extent,
  }));
}
