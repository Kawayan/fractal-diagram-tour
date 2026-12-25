// Parts of a picture as lists of rectangles in whole pixels that do not overlap.

export function intersect(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x, height = Math.min(a.y + a.height, b.y + b.height) - y;
  if (width > 0 && height > 0) return { x, y, width, height };
}

// The smallest rectangle around two others.
export function enclose(a, b) {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export const areaOf = (rects) => rects.reduce((sum, { width, height }) => sum + width * height, 0);

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// The columns that rectangles cover in the rows from top to bottom, as [from, to, from, to, ...].
function columnsIn(rects, top, bottom) {
  const inside = rects.filter(({ y, height }) => y <= top && y + height >= bottom).sort((a, b) => a.x - b.x);
  const columns = [];
  for (const { x, width } of inside) {
    if (columns.length && x <= columns.at(-1)) columns[columns.length - 1] = Math.max(columns.at(-1), x + width);
    else columns.push(x, x + width);
  }
  return columns;
}

// What is left of sorted columns without others.
function without(columns, others) {
  const left = [];
  for (let index = 0; index < columns.length; index += 2) {
    let from = columns[index];
    const to = columns[index + 1];
    for (let other = 0; other < others.length && from < to; other += 2) {
      if (others[other + 1] <= from || others[other] >= to) continue;
      if (others[other] > from) left.push(from, others[other]);
      from = others[other + 1];
    }
    if (from < to) left.push(from, to);
  }
  return left;
}

// Cuts the rows of rectangles where the covered columns change, and nowhere else. The same
// area always gives the same few rectangles, however many parts it was put together from.
function partition(rects, columnsOf) {
  const edges = [...new Set(rects.flatMap(({ y, height }) => [y, y + height]))].sort((a, b) => a - b);
  const slabs = [];
  for (let index = 1; index < edges.length; index++) {
    const top = edges[index - 1], bottom = edges[index], columns = columnsOf(top, bottom), last = slabs.at(-1);
    const same = last?.bottom === top && last.columns.length === columns.length && columns.every((column, at) => column === last.columns[at]);
    if (same) last.bottom = bottom;
    else if (columns.length) slabs.push({ top, bottom, columns });
  }
  const parts = [];
  for (const { top, bottom, columns } of slabs) {
    for (let index = 0; index < columns.length; index += 2) {
      parts.push({ x: columns[index], y: top, width: columns[index + 1] - columns[index], height: bottom - top });
    }
  }
  return parts;
}

const unite = (rects) => rects.length > 1 ? partition(rects, (top, bottom) => columnsIn(rects, top, bottom)) : rects;

// What is left of rectangles without others.
export function subtract(rects, holes) {
  const near = holes.filter((hole) => rects.some((rect) => overlaps(rect, hole)));
  if (!near.length) return rects;
  const low = Math.min(...rects.map(({ y }) => y)), high = Math.max(...rects.map(({ y, height }) => y + height));
  return partition([...rects, ...near], (top, bottom) => {
    return bottom <= low || top >= high ? [] : without(columnsIn(rects, top, bottom), columnsIn(near, top, bottom));
  });
}

export const covers = (rects, rect) => !subtract([rect], rects).length;

export function createRegion(rects = []) {
  let parts = unite(rects);
  return {
    get rects() {
      return parts;
    },
    add(rect) {
      parts = unite([...parts, rect]);
    },
    // The parts of a rectangle that are not in the region.
    missing: (rect) => subtract([rect], parts),
    covers: (rect) => covers(parts, rect),
    has: (x, y) => parts.some((rect) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height),
  };
}
