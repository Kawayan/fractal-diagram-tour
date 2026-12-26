import { batchSize, emptyStream, margin } from '../rendering/raster/density-cells.js';
import { allLight, brightness, densityAt, followOrbit, longestOrbit, orbitX, orbitY, pick, tints } from './buddhabrot-orbits.js';
import { exhibitRandom } from './random.js';

// Orbits through a small part of the Buddhabrot, by the Metropolis algorithm: from a point c
// with an orbit through the picture, a small change leads to many others.

// A point c with the part of its orbit that lies in the picture: the positions in pixels of
// `count` points, and how many pixels each of the `steady` points moves per unit of c.
const createPlace = () => ({
  x: 0, y: 0, length: 0, count: 0, steady: 0, frequency: 0,
  columns: new Float32Array(2 * longestOrbit), rows: new Float32Array(2 * longestOrbit), speeds: new Float32Array(2 * longestOrbit),
});
// Faster points jump about for the least change of c that a number can hold. An orbit with no
// other points in the picture is left out, because a walk would not find away from it and draw
// it as a few glaring dots. Together they have less than a hundredth of the light.
const topSpeed = 1e12;

// Follows the orbit of the point and keeps what lies in the picture.
function look(place, { pace, rowPace, firstColumn, firstRow, width, height }) {
  const { columns, rows, speeds } = place;
  const length = place.length = followOrbit(place.x, place.y);
  let count = 0, last = -1;
  const low = -margin, right = width + margin, bottom = height + margin;
  for (let n = 0; n < length; n++) {
    const row = firstRow + rowPace * orbitX[n];
    if (!(row > low && row < bottom)) continue;
    const shift = pace * orbitY[n], one = firstColumn + shift, other = firstColumn - shift;
    if (one > low && one < right) {
      columns[count] = one;
      rows[count] = row;
      speeds[count++] = last = n;
    }
    if (other > low && other < right) {
      columns[count] = other;
      rows[count] = row;
      speeds[count++] = last = n;
    }
  }
  let dx = 1, dy = 0, steady = 0;
  for (let n = 0, at = 0; n <= last; n++) {
    if (speeds[at] === n) {
      const speed = pace * Math.sqrt(dx * dx + dy * dy);
      for (; at < count && speeds[at] === n; at++) if (speed < topSpeed) speeds[steady++] = speed;
    }
    const x = 2 * orbitX[n], y = 2 * orbitY[n], nextX = x * dx - y * dy + 1;
    dy = x * dy + y * dx;
    dx = nextX;
  }
  place.count = count;
  place.steady = steady;
  // How often the place comes up. The error of the picture is least if that is in proportion
  // to the light and to the square root of the points in the picture per step.
  place.frequency = steady && brightness[length] * Math.sqrt(count / (length + count));
}

// Moves from place to place so that each comes up with its frequency. Most steps move one
// point of the orbit, any one of them, by a distance between a part of a pixel and the size
// of the picture.
function createWalk(chart, frame, random) {
  const nearest = 0.5, farthest = Math.max(frame.width, frame.height), ratio = farthest / nearest;
  const walk = { here: createPlace(), left: createPlace(), start, step };

  function start({ x, y }) {
    Object.assign(walk.here, { x, y });
    look(walk.here, frame);
  }

  // The share of the steady points of an orbit for which the change of c is a step of this kind.
  function movable({ steady, speeds }, change) {
    const low = nearest / change, high = farthest / change;
    let sum = 0;
    for (let i = 0; i < steady; i++) sum += speeds[i] >= low && speeds[i] <= high ? 1 : 0;
    return sum / steady;
  }

  // Tries one step and tells whether it was taken. The place before is then in `left`.
  function step() {
    const { here, left: next } = walk;
    let odds;
    if (random() < 0.1) {
      const density = pick(chart, next, random);
      look(next, frame);
      odds = densityAt(chart, here.x, here.y) / density;
    } else {
      const change = nearest * ratio ** random() / here.speeds[random() * here.steady | 0], angle = 2 * Math.PI * random();
      next.x = here.x + change * Math.cos(angle);
      next.y = here.y + change * Math.sin(angle);
      look(next, frame);
      odds = next.steady && movable(next, change) / movable(here, change);
    }
    if (!(odds * next.frequency > random() * here.frequency)) return false;
    walk.here = next;
    walk.left = here;
    return true;
  }
  return walk;
}

// Takes `count` of the places, each as often as its weight says.
function resample(places, count) {
  const sum = places.reduce((total, { weight }) => total + weight, 0);
  const result = [];
  let end = 0, index = -1;
  for (let k = 0; k < count; k++) {
    while (end <= sum * (k + 0.5) / count) end += places[++index].weight;
    result.push(places[index]);
  }
  return result;
}

// How often the place would come up if the picture showed the middle half of the view.
function frequencyInMiddle({ length, count, columns, rows }, { width, height }) {
  let inside = 0;
  for (let i = 0; i < count; i++) {
    const column = 2 * columns[i] - (width - 1) / 2, row = 2 * rows[i] - (height - 1) / 2;
    if (column > -margin && column < width + margin && row > -margin && row < height + margin) inside++;
  }
  return brightness[length] * Math.sqrt(inside / (length + inside || 1));
}

// Places for a zoomed view in proportion to their frequency, and the integral of the
// frequency, which decides about the brightness of the picture. It starts from a larger part
// of the figure, which many orbits meet, and closes in on the view by halves, following
// `effort` orbits for each. Few orbits carry much of the light, so the first and largest
// part gets more. Returns nothing if no orbit seems to meet the view, or once pause() tells
// that the picture is not wanted any more.
const widePart = 0.25, wideTries = 4, stepsPerHalf = 2;
export async function findPlaces(chart, viewport, width, height, frameOf, effort, seed, pause) {
  const random = exhibitRandom(seed), place = createPlace();
  const middleX = viewport.left + viewport.step * (width - 1) / 2, middleY = viewport.top - viewport.step * (height - 1) / 2;
  let halvings = Math.max(0, Math.ceil(Math.log2(widePart / (viewport.step * height))));
  const frameAt = (step) => frameOf({ left: middleX - step * (width - 1) / 2, top: middleY + step * (height - 1) / 2, step });
  let frame = frameAt(viewport.step * 2 ** halvings), found = [], integral = 0;
  const tries = wideTries * effort;
  for (let k = 0; k < tries; k++) {
    if ((k & 63) === 0 && !(await pause())) return;
    const density = pick(chart, place, random);
    look(place, frame);
    if (!place.frequency) continue;
    found.push({ x: place.x, y: place.y, weight: place.frequency / density });
    integral += place.frequency / density / tries;
  }
  const count = Math.ceil(effort / stepsPerHalf);
  for (; found.length && halvings; halvings--) {
    const walk = createWalk(chart, frame, random), places = resample(found, count);
    let sum = 0;
    found = [];
    for (const [index, start] of places.entries()) {
      if ((index & 31) === 0 && !(await pause())) return;
      walk.start(start);
      for (let k = 0; k < stepsPerHalf; k++) {
        walk.step();
        // Rounding may have moved the only point of an orbit out of the picture.
        const { here } = walk, weight = here.frequency && frequencyInMiddle(here, frame) / here.frequency;
        sum += weight;
        if (weight) found.push({ x: here.x, y: here.y, weight });
      }
    }
    integral *= sum / (count * stepsPerHalf);
    frame = frameAt(viewport.step * 2 ** (halvings - 1));
  }
  return found.length ? { places: resample(found, count), integral } : undefined;
}

// Orbits through a small part of the figure. A stream follows several walks in turn.
const walksPerStream = 8, stepsPerTurn = 64;
export function closeStream(chart, frame, { places, integral }, stream) {
  const random = exhibitRandom(9000 + stream), walk = createWalk(chart, frame, random);
  // Streams begin at places far apart. Some places have no steady point in this frame.
  const starts = [];
  for (let k = stream * walksPerStream; starts.length < walksPerStream && k < stream * walksPerStream + places.length; k++) {
    const place = places[k * 197 % places.length];
    walk.start(place);
    if (walk.here.frequency) starts.push(place);
  }
  if (!starts.length) return emptyStream;
  let turn = 0, stepsLeft = stepsPerTurn, waiting = 0, weight = 0;
  walk.start(starts[0]);
  return (batch) => {
    let filled = 0, steps = 0;
    while (filled < batchSize) {
      if (!waiting) {
        if (!stepsLeft--) {
          starts[turn % starts.length] = { x: walk.here.x, y: walk.here.y };
          walk.start(starts[++turn % starts.length]);
          stepsLeft = stepsPerTurn;
        }
        let stay = 1;
        while (!walk.step()) stay++;
        steps += stay;
        waiting = walk.left.count;
        weight = stay * brightness[walk.left.length] / walk.left.frequency;
      }
      const { columns, rows, length } = walk.left, hue = tints[length];
      for (; waiting && filled < batchSize; filled++) {
        waiting--;
        batch.columns[filled] = columns[waiting];
        batch.rows[filled] = rows[waiting];
        batch.hues[filled] = hue;
        batch.weights[filled] = weight;
      }
    }
    batch.count = filled;
    return steps * 2 * allLight / integral;
  };
}
