import { diagrams } from '../diagrams/diagram-catalog.js';

// scripts/build-assets.mjs draws the opening view of every exhibit into one picture,
// in the order of the catalog, row by row.
export const thumbnailColumns = 10;
export const thumbnailRows = Math.ceil(Object.keys(diagrams).length / thumbnailColumns);
const places = new Map(Object.keys(diagrams).map((name, index) => [name, [index % thumbnailColumns, Math.floor(index / thumbnailColumns)]]));

export const thumbnails = { url: new URL('../../assets/thumbnails.webp', import.meta.url).href };

export function thumbnailStyle(name) {
  const [column, row] = places.get(name);
  return `background-image: url("${thumbnails.url}"); background-size: ${100 * thumbnailColumns}% ${100 * thumbnailRows}%; `
    + `background-position: ${100 * column / (thumbnailColumns - 1)}% ${100 * row / (thumbnailRows - 1)}%`;
}
