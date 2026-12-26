import { batchSize, emptyStream } from '../rendering/raster/density-cells.js';
import { orbitIndex, pickPieces, piecesInPicture, playChaosGame } from './chaos-game.js';
import { exhibitRandom } from './random.js';

// Barnsley's fern. Its four maps as [a, b, c, d, e, f] with x' = ax + by + e and
// y' = cx + dy + f: the stem, the fern without its two lowest leaflets, and these two.
const fernMaps = [
  [0, 0, 0, 0.16, 0, 0],
  [0.85, 0.04, -0.04, 0.85, 0, 1.6],
  [0.2, -0.26, 0.23, 0.22, 0, 1.6],
  [-0.15, 0.28, 0.26, 0.24, 0, 0.44],
];
// How often each map is taken. Large and small leaflets get the same brightness when the
// share of a map is its area scale to the power of half the dimension of the fern, 0.918.
const fernShares = [0.012, 0.7349, 0.1231, 0.13];
// The density grows with the resolution, because the leaflets are full of gaps.
export const fernGrowth = 0.16;

// Points on the rim of the fern, clockwise.
const rim = [
  [0, 0], [-0.55, 1.7], [-2.19, 3.6], [-2.1, 4.3], [0.2, 9.2], [1.35, 9.99],
  [1.62, 9.95], [2.05, 7.1], [2.66, 4.6], [2.6, 3.5], [1.8, 0.9], [1.2, 0.1],
];

const chain = ([a, b, c, d, e, f], [p, q, r, s, t, u]) => [
  a * p + b * r, a * q + b * s, c * p + d * r, c * q + d * s, a * t + b * u + e, c * t + d * u + f,
];

// Every leaflet gets lighter from its base to its tip and is darker on the side below its
// rib. At every level this adds to the shading of the smaller leaflets that it consists of.
const shadeShare = 0.45;
function shade(x, y) {
  const across = Math.max(-1, Math.min(1, x * 0.8));
  return 0.02 + 0.055 * y + 0.4 * (0.5 + across * (0.75 - 0.25 * across * across));
}

const affine = ([a, b, c, d, e, f], leaflet) => (orbits, from, to, stride, shift) => {
  const { x, y, light } = orbits;
  for (let n = from; n < to; n++) {
    const i = orbitIndex(n, stride, shift), oldX = x[i], oldY = y[i];
    x[i] = a * oldX + b * oldY + e;
    y[i] = c * oldX + d * oldY + f;
    if (leaflet) light[i] += shadeShare * (shade(oldX, oldY) - light[i]);
  }
};

// The stem is a line; it is drawn as a round stalk. The low digits of the old position serve
// as random numbers.
const stalk = 0.03;
function moveToStem({ x, y, light }, from, to, stride, shift) {
  for (let n = from; n < to; n++) {
    const i = orbitIndex(n, stride, shift);
    const across = 1000 * x[i], along = 1000 * y[i];
    const side = 2 * (across - Math.floor(across)) - 1;
    x[i] = stalk * side;
    y[i] = 1.6 * (along - Math.floor(along));
    light[i] = 0.75 - 0.35 * side * side;
  }
}

const maps = fernMaps.map((map, index) => ({ share: fernShares[index], move: index ? affine(map, index > 1) : moveToStem }));

function fernOrbits(seed) {
  const orbits = { x: new Float64Array(batchSize), y: new Float64Array(batchSize), light: new Float64Array(batchSize).fill(0.5) };
  const step = playChaosGame(maps, orbits, exhibitRandom(seed));
  for (let i = 0; i < 60; i++) step();
  return { orbits, step };
}

// Streams of points of the fern in a view. `viewHeight` is the height of the view in pixels,
// of which the picture may be a part.
export async function fernPoints({ left, top, step }, width, height, { quick = false, viewHeight = height, pause }) {
  // A piece is the map from the fern to its place in the picture, and for all leaflets that
  // it is a part of the map to the place within the leaflet.
  const place = [0.26 / step, 0, 0, -0.23 / step, -left / step, (top + 1.15) / step];
  const leaflet = (map) => {
    const size = Math.hypot(map[1], map[3]) * 10;
    // Leaflets much larger than the picture do not darken all of it.
    const part = Math.max(0, Math.min(1, (3 - Math.log2(size / viewHeight)) / 2));
    return { map: [1, 0, 0, 1, 0, 0], part };
  };
  const whole = { map: place, share: 1, leaflets: [leaflet(place)] };
  const split = (piece) => fernMaps.map((map, index) => {
    const next = chain(piece.map, map);
    const leaflets = piece.leaflets.map((outer) => ({ ...outer, map: chain(outer.map, map) }));
    if (index > 1) leaflets.push(leaflet(piece.map));
    return { map: next, share: piece.share * fernShares[index], leaflets: leaflets.filter(({ part }) => part > 0) };
  });
  const columns = new Float64Array(rim.length), rows = new Float64Array(rim.length);
  function outline({ map: [a, b, c, d, e, f] }) {
    rim.forEach(([x, y], index) => {
      columns[index] = a * x + b * y + e;
      rows[index] = c * x + d * y + f;
    });
    return [columns, rows];
  }
  const pieces = await piecesInPicture(whole, split, outline, 0, width, height, quick ? 1200 : 6000, pause);
  if (!pieces) return;
  if (!pieces.length) return () => emptyStream;
  const share = pieces.reduce((sum, piece) => sum + piece.share, 0);
  return (stream) => {
    const { orbits: { x, y, light: inner }, step: move } = fernOrbits(1000 + stream);
    const next = pickPieces(pieces, stream);
    const light = new Float64Array(batchSize);
    return ({ columns, rows, hues, weights }) => {
      move();
      const { map: [a, b, c, d, e, f], leaflets } = next();
      for (let i = 0; i < batchSize; i++) {
        columns[i] = a * x[i] + b * y[i] + e;
        rows[i] = c * x[i] + d * y[i] + f;
      }
      light.set(inner);
      for (let k = leaflets.length - 1; k >= 0; k--) {
        const { map: [p, q, r, s, t, u], part } = leaflets[k];
        const share = shadeShare * part;
        for (let i = 0; i < batchSize; i++) light[i] += share * (shade(p * x[i] + q * y[i] + t, r * x[i] + s * y[i] + u) - light[i]);
      }
      for (let i = 0; i < batchSize; i++) {
        hues[i] = Math.max(0, Math.min(1, 2.4 * light[i] - 0.6));
        weights[i] = 6 * light[i] * light[i] * light[i];
      }
      return batchSize / share;
    };
  };
}
