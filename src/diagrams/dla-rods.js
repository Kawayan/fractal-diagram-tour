import { ccaBox, ccaParticles } from './cca.js';

// The branches of a cluster as rods, in lattice sites.

// A branch is as thick as the many particles beyond it let it be: its radius in sites grows
// with this power of their number, in steps, so that a growing cluster redraws few of them.
export const thinnest = 0.42;
const thickening = 0.2, stepsPerDoubling = 6;

// Rods as flat lists: the ends in sites with the radius there, the position on the palette's
// cycle at the near end, and how recent the particle is, from 0 to 1. `parent` is the rod
// that goes on from the far end.
const createRods = (count) => ({ count, x0: new Float32Array(count), y0: new Float32Array(count), r0: new Float32Array(count),
  x1: new Float32Array(count), y1: new Float32Array(count), r1: new Float32Array(count), parent: new Int32Array(count),
  tone: new Float32Array(count), fresh: new Float32Array(count) });

// The parts of the latest clusters that stay as they are while they grow, by panel.
const curves = [];

// Each particle leads to the one it touched. The branches follow a B-spline whose control
// points xc and yc are averages of four particles in a row. That cuts the corners of the
// lattice, so that they run in any direction.
export function curveOf(index, key, points) {
  let curve = curves[index];
  if (curve?.key !== key || curve.capacity < points.length) {
    const capacity = Math.max(1024, 2 * points.length), list = (Type) => new Type(capacity);
    curve = curves[index] = { key, capacity, count: 0, parent: list(Int32Array), depth: list(Int32Array), square: list(Float32Array),
      xc: list(Float32Array), yc: list(Float32Array), x0: list(Float32Array), y0: list(Float32Array),
      x1: list(Float32Array), y1: list(Float32Array) };
  }
  const { parent: parents, depth: depths, square, xc, yc, x0, y0, x1, y1 } = curve;
  for (let i = curve.count; i < points.length; i++) {
    const [x, y, depth, parent = i] = points[i];
    parents[i] = parent;
    depths[i] = depth;
    square[i] = x * x + y * y;
    const next = parents[parent], second = points[parent], third = points[next], fourth = points[parents[next]];
    xc[i] = (x + 3 * second[0] + 3 * third[0] + fourth[0]) / 8;
    yc[i] = (y + 3 * second[1] + 3 * third[1] + fourth[1]) / 8;
    x0[i] = (xc[i] + 4 * xc[parent] + xc[next]) / 6;
    y0[i] = (yc[i] + 4 * yc[parent] + yc[next]) / 6;
    x1[i] = x0[parent];
    y1[i] = y0[parent];
  }
  curve.count = Math.max(curve.count, points.length);
  return curve;
}

// The radius of a branch with so many particles, from a table for the small ones.
const radiusFor = (mass) => thinnest * 2 ** (thickening * Math.floor(Math.log2(mass) * stepsPerDoubling) / stepsPerDoubling);
const smallRadii = Float32Array.from({ length: 1024 }, (_, mass) => radiusFor(Math.max(1, mass)));

export function clusterRods(curve, count, options, { peak }) {
  const { parent, depth, square, xc, yc, x0, y0, x1, y1 } = curve;
  const r0 = new Float32Array(count), r1 = new Float32Array(count), tone = new Float32Array(count), fresh = new Float32Array(count);
  const mass = new Int32Array(count).fill(1), mode = options.color ?? 0;
  let reach = 1, deepest = 1;
  for (let i = count - 1; i >= 0; i--) {
    if (parent[i] !== i) mass[parent[i]] += mass[i];
    reach = Math.max(reach, square[i]);
    deepest = Math.max(deepest, depth[i]);
  }
  for (let i = 0; i < count; i++) {
    r0[i] = mass[i] < smallRadii.length ? smallRadii[mass[i]] : radiusFor(mass[i]);
    r1[i] = r0[parent[i]];
    if (mode === 1) tone[i] = 0.2 + (0.98 * peak - 0.2) * Math.sqrt(square[i] / reach);
    else if (mode === 2) tone[i] = 0.2 + (0.98 * peak - 0.2) * depth[i] / deepest;
    else tone[i] = peak * (0.42 + 0.54 * i / count);
  }
  if (options.highlightFrom !== undefined) {
    const added = options.particles - options.highlightFrom;
    for (let i = Math.max(0, Math.floor(count - added)); i < count; i++) fresh[i] = Math.min(1, i + 1 - count + added);
  }
  return { count, parent, xc, yc, x0, y0, x1, y1, r0, r1, tone, fresh };
}

const hashOf = (label) => (Math.imul(label + 1, 0x9e3779b1) >>> 0) / 2 ** 32;

// Every particle in the periodic box, centered on the origin, with rods to its neighbors on
// the right and above. Rods across an edge of the box are left out.
export function aggregateRods(state, options, { peak }) {
  const rods = createRods(2 * ccaParticles), half = ccaBox / 2, mode = options.color ?? 0;
  let count = 0;
  const add = (x, y, dx, dy, tone) => {
    rods.x0[count] = x;
    rods.y0[count] = y;
    rods.x1[count] = x + dx;
    rods.y1[count] = y + dy;
    rods.r0[count] = rods.r1[count] = 0.5;
    rods.parent[count] = count;
    rods.tone[count++] = tone;
  };
  for (let particle = 0; particle < ccaParticles; particle++) {
    const wx = state.wx[particle], wy = state.wy[particle], x = wx - half, y = wy - half, label = state.label[particle];
    const tone = mode === 1 ? 0.1 + 0.8 * Math.hypot(x, y) / (half * Math.SQRT2)
      : mode === 2 ? peak * (0.22 + 0.74 * Math.log(state.members[label].length) / Math.log(ccaParticles))
      : 0.2 + 0.68 * hashOf(label);
    const right = wx < ccaBox - 1 && state.grid[wx + 1 + wy * ccaBox] !== -1;
    const above = wy < ccaBox - 1 && state.grid[wx + (wy + 1) * ccaBox] !== -1;
    if (right || !above) add(x, y, right ? 1 : 0, 0, tone);
    if (above) add(x, y, 0, 1, tone);
  }
  return { ...rods, count, box: true };
}

// Large rods are drawn in several straight pieces along their curve.
export const piecesFor = (rods, unit) => rods.box || unit < 6 ? 1 : unit < 24 ? 3 : unit < 80 ? 6 : 12;

// The ends of a piece in sites, with the radius and the tone there.
export const piece = new Float64Array(8);

export function pieceOf(rods, index, pieces) {
  const rod = pieces === 1 ? index : Math.floor(index / pieces), next = rods.parent[rod];
  const { x0, y0, x1, y1, r0, r1, tone, xc, yc } = rods;
  if (pieces === 1) {
    piece[0] = x0[rod];
    piece[1] = y0[rod];
    piece[2] = r0[rod];
    piece[3] = tone[rod];
    piece[4] = x1[rod];
    piece[5] = y1[rod];
    piece[6] = r1[rod];
    piece[7] = tone[next];
    return rod;
  }
  const third = rods.parent[next], fourth = rods.parent[third];
  for (let end = 0; end < 2; end++) {
    const t = (index - rod * pieces + end) / pieces, u = 1 - t, at = 4 * end;
    const a = u * u * u / 6, b = (4 - 6 * t * t + 3 * t * t * t) / 6, d = t * t * t / 6, c = 1 - a - b - d;
    piece[at] = a * xc[rod] + b * xc[next] + c * xc[third] + d * xc[fourth];
    piece[at + 1] = a * yc[rod] + b * yc[next] + c * yc[third] + d * yc[fourth];
    piece[at + 2] = u * r0[rod] + t * r1[rod];
    piece[at + 3] = u * tone[rod] + t * tone[next];
  }
  return rod;
}
