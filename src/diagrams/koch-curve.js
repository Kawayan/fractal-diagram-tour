import { smooth } from './smooth.js';

const altitude = Math.sqrt(3) / 2;

// Divides the edge from (x1, y1) to (x2, y2) of a Koch curve in fixed point, where y is measured
// in units of the triangle altitude. The curve bulges to the right of its direction.
export function divideKochEdge([x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const ax = x1 + dx / 3n, ay = y1 + dy / 3n, bx = x2 - dx / 3n, by = y2 - dy / 3n;
  const peakX = x1 + dx / 2n + dy / 4n, peakY = y1 + dy / 2n - dx / 3n;
  return [[x1, y1, ax, ay], [ax, ay, peakX, peakY], [peakX, peakY, bx, by], [bx, by, x2, y2]];
}

// Whether a Koch curve from (x, y) stays outside of the bounds: everything that an edge is ever
// replaced by lies in a disc.
function isOutside(x, y, dx, dy, [left, top, right, bottom]) {
  const centerX = x + dx / 2 - 0.144 * dy, centerY = y + dy / 2 + 0.144 * dx, reach = 0.52 * Math.hypot(dx, dy);
  return centerX + reach < left || centerX - reach > right || centerY + reach < top || centerY - reach > bottom;
}

// The start and the vector of the four edges that replace one, with a triangle that is `tall`
// times as high as its side.
function divideEdge(x, y, dx, dy, tall) {
  const a = dx / 3, b = dy / 3, upX = a / 2 - b * tall, upY = b / 2 + a * tall;
  return [[x, y, a, b], [x + a, y + b, upX, upY], [x + a + upX, y + b + upY, a - upX, b - upY], [x + 2 * a, y + 2 * b, a, b]];
}

// Adds a Koch curve from (x, y) on, without its end, until its edges are about `finest` canvas
// pixels long. The last generation grows out of the one before it as the edges get longer.
// Parts outside the bounds stay straight.
export function addKochCurve(add, x, y, dx, dy, finest, bounds) {
  const generations = Math.max(0, Math.log(Math.hypot(dx, dy) / finest) / Math.log(3));
  const growth = altitude * smooth((generations % 1) / 0.35);
  const divide = ([x, y, dx, dy], remaining) => {
    if (!remaining || isOutside(x, y, dx, dy, bounds)) add(x, y);
    else for (const edge of divideEdge(x, y, dx, dy, remaining === 1 ? growth : altitude)) divide(edge, remaining - 1);
  };
  divide([x, y, dx, dy], Math.floor(generations));
}

// Calls `visit` with the generation and the corners [x, y] of every triangle that the first
// `depth` generations of a Koch curve from (x, y) add within the bounds.
export function visitKochTriangles(visit, x, y, dx, dy, depth, bounds) {
  const divide = ([x, y, dx, dy], generation) => {
    if (generation > depth || isOutside(x, y, dx, dy, bounds)) return;
    const edges = divideEdge(x, y, dx, dy, altitude);
    visit(generation, edges.slice(1).map(([cornerX, cornerY]) => [cornerX, cornerY]));
    for (const edge of edges) divide(edge, generation + 1);
  };
  divide([x, y, dx, dy], 1);
}
