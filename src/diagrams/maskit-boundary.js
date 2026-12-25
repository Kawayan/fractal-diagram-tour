import { maskitCenter, traceMaskitBoundary } from './maskit.js';

// The boundary as a polyline in the pixels of a picture, sorted into strips of columns.
const stripWidth = 4;
// The rim of the slice is drawn up to this distance from the boundary, in pixels.
const rimReach = 2;

// The bands of rows of one picture share its boundary.
let latest = {};
export function boundaryIn(viewport, width, height) {
  const key = [viewport.left, viewport.top, viewport.step, width, height].join();
  if (latest.key !== key) latest = { key, locate: traceBoundary(viewport, width, height) };
  return latest.locate;
}

function traceBoundary({ left, top, step }, width, height) {
  const lists = Array.from({ length: Math.ceil(width / stripWidth) + 2 }, () => []);
  const column = (x) => (x - left) / step, row = (y) => (top + maskitCenter - y) / step;
  const last = 2 * Math.ceil((left + (width + 1) * step) / 2);
  for (let shift = 2 * Math.ceil((left - step) / 2); shift <= last; shift += 2) {
    let x0, y0;
    traceMaskitBoundary(([x, y]) => {
      const x1 = column(x + shift), y1 = row(y);
      // A strip also holds the segments up to half its width away.
      const from = Math.max(0, Math.floor(Math.min(x0, x1) / stripWidth + 0.5));
      const to = Math.min(lists.length - 1, Math.floor(Math.max(x0, x1) / stripWidth + 1.5));
      for (let strip = from; strip <= to; strip++) lists[strip].push(x0, y0, x1, y1);
      [x0, y0] = [x1, y1];
    }, (one, other, ratio) => {
      const ax = column(one[0] + shift), ay = row(one[1]), bx = column(other[0] + shift), by = row(other[1]);
      const size = Math.max(Math.abs(ax - bx), Math.abs(ay - by));
      // The boundary between two cusps stays within a few chord lengths of them.
      const margin = 3 * size + 4;
      return size > 0.5 * Math.max(1, ratio / 2) && Math.max(ax, bx) > -margin && Math.min(ax, bx) < width + margin
        && Math.max(ay, by) > -margin && Math.min(ay, by) < height + margin;
    });
  }
  // The highest and lowest row of each strip come first.
  const strips = lists.map((segments) => {
    const rows = segments.filter((_, index) => index % 2);
    return Float64Array.from([rows.reduce((a, b) => Math.min(a, b), Infinity), rows.reduce((a, b) => Math.max(a, b), -Infinity), ...segments]);
  });
  // The distance of a point to the boundary in pixels, negative below the slice. It is only
  // measured up to rimReach.
  return (x, y) => {
    const segments = strips[Math.max(0, Math.min(strips.length - 1, Math.floor(x / stripWidth) + 1))];
    if (y < segments[0] - rimReach) return rimReach;
    if (y > segments[1] + rimReach) return -rimReach;
    let inside = true, least = rimReach * rimReach;
    for (let at = 2; at < segments.length; at += 4) {
      const x0 = segments[at] - x, y0 = segments[at + 1] - y, x1 = segments[at + 2] - x, y1 = segments[at + 3] - y;
      const dx = x1 - x0, dy = y1 - y0;
      // An odd number of segments lies above points outside the slice.
      if (x0 > 0 !== x1 > 0 && y0 - dy * x0 / dx <= 0) inside = !inside;
      if (y0 > rimReach && y1 > rimReach || y0 < -rimReach && y1 < -rimReach) continue;
      const share = Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy || 1)));
      const nearX = x0 + share * dx, nearY = y0 + share * dy;
      least = Math.min(least, nearX * nearX + nearY * nearY);
    }
    return inside ? Math.sqrt(least) : -Math.sqrt(least);
  };
}
