// Limit sets of two-generator Kleinian groups (Mumford, Series and Wright, "Indra's Pearls").
// Grandma's recipe builds generators a and b from their traces so that the commutator
// abAB is parabolic. The limit set is then a connected curve. A depth-first search over
// reduced words draws it: each word ending in generator k carries the arc of limit points
// whose infinite tails start after k, and the arc is replaced by a polyline through three
// of its points once those points are closer than the drawing tolerance.

import { maskitTraces } from './maskit.js';

// Complex numbers are [re, im] pairs; a Möbius map is [a, b, c, d] for (az + b) / (cz + d).
const add = ([a, b], [c, d]) => [a + c, b + d];
const sub = ([a, b], [c, d]) => [a - c, b - d];
const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const div = ([a, b], [c, d]) => {
  const norm = c * c + d * d;
  return [(a * c + b * d) / norm, (b * c - a * d) / norm];
};
const scale = ([a, b], s) => [a * s, b * s];
const sqrt = ([a, b]) => {
  const radius = Math.hypot(a, b);
  const re = Math.sqrt((radius + a) / 2);
  const im = Math.sqrt(Math.max(0, (radius - a) / 2));
  return [re, b < 0 ? -im : im];
};
const abs = ([a, b]) => Math.hypot(a, b);
const I = [0, 1];

function compose([a1, b1, c1, d1], [a2, b2, c2, d2]) {
  return [add(mul(a1, a2), mul(b1, c2)), add(mul(a1, b2), mul(b1, d2)),
    add(mul(c1, a2), mul(d1, c2)), add(mul(c1, b2), mul(d1, d2))];
}

function inverse([a, b, c, d]) {
  return [d, scale(b, -1), scale(c, -1), a];
}

export function applyMobius([a, b, c, d], z) {
  return div(add(mul(a, z), b), add(mul(c, z), d));
}

// The fixed point that attracts nearby points; both coincide for a parabolic map.
export function attractingFixedPoint([a, b, c, d]) {
  if (abs(c) < 1e-14) return [Infinity, Infinity];
  const root = sqrt(add(mul(sub(a, d), sub(a, d)), scale(mul(b, c), 4)));
  const candidates = [div(add(sub(a, d), root), scale(c, 2)), div(sub(sub(a, d), root), scale(c, 2))];
  // The derivative at a fixed point z is 1 / (cz + d)^2, so the attractor has |cz + d| > 1.
  const strength = (z) => abs(add(mul(c, z), d));
  return strength(candidates[0]) >= strength(candidates[1]) ? candidates[0] : candidates[1];
}

// Grandma's recipe for traces ta and tb, taking the root of tab with the given sign.
export function grandmaGenerators(ta, tb, sign = -1) {
  const product = mul(ta, tb);
  const discriminant = sub(mul(product, product), scale(add(mul(ta, ta), mul(tb, tb)), 4));
  const tab = scale((sign > 0 ? add : sub)(product, sqrt(discriminant)), 0.5);
  const z0 = div(mul(sub(tab, [2, 0]), tb), add(sub(mul(tb, tab), scale(ta, 2)), mul(scale(I, 2), tab)));
  const a = [
    scale(ta, 0.5),
    div(add(sub(mul(ta, tab), scale(tb, 2)), scale(I, 4)), mul(add(scale(tab, 2), [4, 0]), z0)),
    div(mul(sub(sub(mul(ta, tab), scale(tb, 2)), scale(I, 4)), z0), sub(scale(tab, 2), [4, 0])),
    scale(ta, 0.5),
  ];
  const b = [scale(sub(tb, scale(I, 2)), 0.5), scale(tb, 0.5), scale(tb, 0.5), scale(add(tb, scale(I, 2)), 0.5)];
  return [a, b, inverse(a), inverse(b)];
}

// Presets: traces of a and b, and which root of the trace equation gives tab.
export const kleinianPresets = [
  { label: '首飾り', ta: [1.87, 0.1], tb: [1.87, -0.1], sign: -1 },
  { label: 'らせんの円盤', ta: [1.95, 0.02], tb: [2, 0], sign: -1 },
  { label: 'ねじれた円盤', ta: [1.8, 0.2], tb: [2, 0], sign: -1 },
];

// For each last letter k, the three tails that bound and split its arc, in drawing order:
// turning one way forever, repeating k, and turning the other way forever.
function arcAnchors(generators) {
  const word = (...letters) => letters.reduce((map, letter) => compose(map, generators[letter & 3]), [[1, 0], [0, 0], [0, 0], [1, 0]]);
  return generators.map((_, k) => [
    attractingFixedPoint(word(k + 1, k + 2, k + 3, k)),
    attractingFixedPoint(generators[k]),
    attractingFixedPoint(word(k + 3, k + 2, k + 1, k)),
  ]);
}

// The choice after the presets is a group picked on the Maskit slice; mx and my hold
// Re μ and Im μ in millionths.
export const kleinianSliceChoice = kleinianPresets.length;
export const kleinianScale = 1e6;

const limitCache = new Map();

// group is a preset index, or exhibit options with preset, mx and my.
export function kleinianGroup(group) {
  const options = typeof group === 'number' ? { preset: group } : group;
  const custom = options.preset === kleinianSliceChoice;
  const key = custom ? `${options.mx},${options.my}` : options.preset;
  if (!limitCache.has(key)) {
    const { ta, tb, sign } = custom
      ? maskitTraces([options.mx / kleinianScale, options.my / kleinianScale])
      : kleinianPresets[options.preset];
    const generators = grandmaGenerators(ta, tb, sign);
    // Keep only the latest picked group besides the presets.
    if (custom) for (const cached of limitCache.keys()) if (typeof cached === 'string') limitCache.delete(cached);
    limitCache.set(key, { generators, anchors: arcAnchors(generators) });
  }
  return limitCache.get(key);
}

// Calls segment(points, depth, first) for each finished arc, where first is the word's first letter. tolerance is in world units;
// skip(points) can prune arcs that cannot reach the view. Returns the number of arcs.
export function traceLimitSet(group, tolerance, segment, { maxDepth = 60, maxArcs = 400000, skip } = {}) {
  const { generators, anchors } = kleinianGroup(group);
  let arcs = 0;
  const stack = [];
  // Roots in reverse so that the first letter is traced first.
  for (let k = 3; k >= 0; k--) stack.push([generators[k], k, 1, k]);
  while (stack.length && arcs < maxArcs) {
    const [map, last, depth, first] = stack.pop();
    const points = anchors[last].map((point) => applyMobius(map, point));
    if (skip?.(points)) continue;
    const spread = Math.max(abs(sub(points[0], points[1])), abs(sub(points[1], points[2])));
    if (spread < tolerance || depth >= maxDepth || !Number.isFinite(spread)) {
      segment(points, depth, first);
      arcs++;
      continue;
    }
    // Children in drawing order are k + 1, k, k - 1; push them reversed.
    for (const next of [last + 3, last, last + 1]) {
      stack.push([compose(map, generators[next & 3]), next & 3, depth + 1, first]);
    }
  }
  return arcs;
}

// Draws the limit set of the chosen group. Arcs are refined to about one pixel, or a
// few pixels while the view moves, and arcs whose anchors lie far outside it are skipped.
export function drawKleinian(context, project, factor, palette, visible, preview, group) {
  const paths = [new Path2D(), new Path2D(), new Path2D()];
  const screen = (points) => points.map(([x, y]) => project(x, y));
  const skip = (points) => {
    const [[x0, y0], [x1, y1], [x2, y2]] = screen(points);
    const left = Math.min(x0, x1, x2), right = Math.max(x0, x1, x2);
    const top = Math.min(y0, y1, y2), bottom = Math.max(y0, y1, y2);
    // An arc stays close to its anchors, so a margin of twice their extent is safe.
    const margin = 2 * Math.max(right - left, bottom - top) + 4;
    return Number.isFinite(margin) && !visible(left - margin, top - margin, right + margin, bottom + margin);
  };
  traceLimitSet(group, (preview ? 2.4 : 0.9) / factor, (points, depth, first) => {
    const [[x0, y0], [x1, y1], [x2, y2]] = screen(points);
    if (![x0, y0, x1, y1, x2, y2].every(Number.isFinite)) return;
    const path = paths[first % 3];
    path.moveTo(x0, y0);
    path.lineTo(x1, y1);
    path.lineTo(x2, y2);
  }, { maxDepth: 240, maxArcs: preview ? 160000 : 600000, skip });
  context.lineWidth = 1;
  for (const [index, path] of paths.entries()) {
    context.strokeStyle = palette[index + 1];
    context.stroke(path);
  }
}
