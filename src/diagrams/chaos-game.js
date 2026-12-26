import { batchSize } from '../rendering/raster/density-cells.js';
import { exhibitRandom } from './random.js';

// Figures that consist of smaller copies of themselves: each of a few maps draws the whole
// figure as one of its pieces. The chaos game follows orbits that take one of the maps at
// random in every step.

// Returns a function that moves all orbits, as many as a batch has points, one step ahead. Each map moves its share of them
// at a time, which saves a random number and a branch per orbit. A new random arrangement
// for every step keeps the orbits independent of each other.
//   maps[k].share                                  how often the map is taken, 1 in total
//   maps[k].move(orbits, from, to, stride, shift)  moves the orbits (n * stride + shift) & (batchSize - 1)
//                                                  for n from `from` up to `to`
export function playChaosGame(maps, orbits, random) {
  return () => {
    const stride = 2 * Math.floor(random() * batchSize / 2) + 1, shift = Math.floor(random() * batchSize), rest = random();
    let total = 0, from = 0;
    for (const map of maps) {
      total += map.share;
      const to = map === maps.at(-1) ? batchSize : Math.min(batchSize, Math.floor(batchSize * total + rest));
      if (to > from) map.move(orbits, from, to, stride, shift);
      from = to;
    }
  };
}

export const orbitIndex = (n, stride, shift) => (n * stride + shift) & (batchSize - 1);

// Directions along which a piece may lie apart from the picture.
const axes = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]];
const border = 16;

// Splits a figure into pieces and leaves out those outside the picture. Pieces that waste
// many points outside of it are split first, until few points are wasted.
//   whole           the first piece; every piece has a share of all points
//   split(piece)    the pieces it consists of
//   outline(piece)  pixel positions [columns, rows] on the rim of the piece and within it
//   looseness       how much farther the piece may reach than these, relative to its size
//   work            how many outlines may be worked out
// Returns nothing once pause() tells that the picture is not wanted any more.
export async function piecesInPicture(whole, split, outline, looseness, width, height, work, pause) {
  const reaches = axes.map(([x, y]) => {
    const across = x * width / 2, down = y * height / 2;
    return [across + down, Math.abs(across) + Math.abs(down) + border * (Math.abs(x) + Math.abs(y))];
  });
  const pieces = [];
  let outlines = 0, kept = 0, wasted = 0;
  function place(piece) {
    outlines++;
    const [columns, rows] = outline(piece), count = columns.length;
    for (let axis = 0; axis < axes.length; axis++) {
      const [x, y] = axes[axis], [middle, reach] = reaches[axis];
      let low = Infinity, high = -Infinity;
      for (let i = 0; i < count; i++) {
        const at = x * columns[i] + y * rows[i];
        if (at < low) low = at;
        if (at > high) high = at;
      }
      const loose = looseness * (high - low);
      if (low - loose > middle + reach || high + loose < middle - reach) return;
    }
    let outside = 0;
    for (let i = 0; i < count; i++) {
      if (columns[i] < -border || columns[i] > width + border || rows[i] < -border || rows[i] > height + border) outside++;
    }
    const waste = piece.share * outside / count;
    pieces.push({ piece, waste });
    kept += piece.share;
    wasted += waste;
  }
  place(whole);
  for (let limit = wasted / 2; outlines < work && wasted > 0.1 * kept; limit /= 2) {
    for (let index = 0; index < pieces.length && outlines < work && wasted > 0.1 * kept; index++) {
      const { piece, waste } = pieces[index];
      if (waste < limit) continue;
      const last = pieces.pop();
      if (index < pieces.length) pieces[index--] = last;
      kept -= piece.share;
      wasted -= waste;
      split(piece).forEach(place);
      if (!(await pause())) return;
    }
  }
  return pieces.map(({ piece }) => piece);
}

// Returns a function that picks pieces so that each is taken in proportion to its share.
// The picks of a stream are spread evenly, so that all pieces fill up at the same rate.
// There must be at least one piece.
export function pickPieces(pieces, stream) {
  const ends = new Float64Array(pieces.length);
  let total = 0;
  pieces.forEach(({ share }, index) => {
    ends[index] = total += share;
  });
  let turn = exhibitRandom(5000 + stream)();
  return () => {
    turn = (turn + 0.6180339887498949) % 1;
    const wanted = turn * total;
    let low = 0, high = pieces.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ends[middle] > wanted) high = middle;
      else low = middle + 1;
    }
    return pieces[low];
  };
}
