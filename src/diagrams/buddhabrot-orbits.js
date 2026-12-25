import { exhibitRandom } from './random.js';
import { timeSlicer } from './yield-task.js';

// The orbits of z² + c that the Buddhabrot adds up, and a chart of the points c worth taking.

// With the real axis upright, and turned upside down about this height, the figure looks like a
// seated Buddha.
export const buddhabrotMiddle = -0.54;

// Orbits that take longer to escape are left out. They are rare.
export const longestOrbit = 4096;
const shortestOrbit = 12;
export const orbitX = new Float64Array(longestOrbit), orbitY = new Float64Array(longestOrbit);
let followed = 0;

// Follows the orbit of c into orbitX and orbitY. Returns its length, or 0 if it does not
// escape within `limit` steps.
export function followOrbit(cx, cy, limit = longestOrbit) {
  // The two largest parts of the Mandelbrot set are known in closed form.
  const square = cy * cy, near = cx - 0.25, radius = near * near + square;
  followed = 0;
  if (radius * (radius + near) <= 0.25 * square || (cx + 1) * (cx + 1) + square <= 0.0625) return 0;
  let x = 0, y = 0, keptX = 0, keptY = 0, check = 16;
  for (let n = 0; n < limit; n++) {
    const nextX = x * x - y * y + cx;
    y = 2 * x * y + cy;
    x = nextX;
    if (x * x + y * y > 4) {
      followed = n;
      return n;
    }
    orbitX[n] = x;
    orbitY[n] = y;
    // An orbit that comes back to where it was goes round forever.
    if (Math.abs(x - keptX) + Math.abs(y - keptY) < 1e-12) return 0;
    if (n === check) {
      keptX = x;
      keptY = y;
      check *= 2;
    }
  }
  followed = limit;
  return 0;
}

// The brightness of the points of an orbit, and its hue. Without this weight every octave of
// lengths gives the same light. Long orbits draw the finest lace, so they get a little more;
// the shortest ones only draw the outlines of a few circles.
export const brightness = new Float64Array(longestOrbit), tints = new Float64Array(longestOrbit);
for (let length = shortestOrbit; length < longestOrbit; length++) {
  brightness[length] = Math.min(1, Math.log2(length / shortestOrbit)) * length ** 0.2;
  tints[length] = 1 - Math.max(0, Math.min(1, Math.log(length / 16) / Math.log(2048 / 16)));
}
// The light of all orbits together: brightness times points, integrated over the plane of c.
export const allLight = 70;

const region = { left: -2.02, width: 2.52, height: 1.24 };
const across = 256, down = 126, lookups = 4096;
// A chart of the upper half plane that tells how often to take c from each cell. A few tries
// show what light the orbits give for the steps they take; the error is least if the chart
// follows the square root of the light squared per step.
async function drawChart() {
  const pause = timeSlicer(() => true, 8);
  const random = exhibitRandom(4711), tries = 4, limit = 512;
  const squares = new Float64Array(across * down), steps = new Float64Array(across * down);
  for (let index = 0; index < squares.length; index++) {
    const column = index % across, row = (index - column) / across;
    for (let k = 0; k < tries; k++) {
      let length = followOrbit(region.left + region.width * (column + random()) / across, region.height * (row + random()) / down, limit);
      steps[index] += 10 + followed;
      // It stays forever or comes back out very late.
      if (followed === limit) length = limit;
      squares[index] += brightness[length] ** 2 * length;
      steps[index] += 2 * length;
    }
    if ((index & 63) === 0) await pause();
  }
  const chances = new Float64Array(squares.length), ends = new Float64Array(squares.length);
  let sum = 0;
  for (let index = 0; index < chances.length; index++) {
    const column = index % across, row = (index - column) / across;
    let light = 0, effort = 0;
    for (let y = Math.max(0, row - 1); y <= Math.min(down - 1, row + 1); y++) {
      for (let x = Math.max(0, column - 1); x <= Math.min(across - 1, column + 1); x++) {
        light += squares[y * across + x];
        effort += steps[y * across + x];
      }
    }
    sum += chances[index] = Math.sqrt(light / effort);
  }
  // No cell is left out, because the tries may have missed something.
  const least = 0.1 * sum / chances.length;
  sum = 0;
  for (let index = 0; index < chances.length; index++) ends[index] = sum += chances[index] = Math.max(least, chances[index]);
  const starts = new Uint32Array(lookups);
  for (let k = 0, index = 0; k < lookups; k++) {
    while (ends[index] <= sum * k / lookups) index++;
    starts[k] = index;
  }
  // From here on per area of the whole plane, which has two such halves.
  const share = 2 * sum * region.width * region.height / (across * down);
  return { ends, starts, sum, densities: chances.map((chance) => chance / share) };
}

// Finished even if the picture that asked for it is no longer wanted, because all need it.
let chart;
export const lightChart = () => (chart ??= drawChart());

// How often the chart leads to a point, per area.
export function densityAt({ densities }, x, y) {
  const column = Math.floor((x - region.left) / region.width * across), row = Math.floor(Math.abs(y) / region.height * down);
  return column >= 0 && column < across && row < down ? densities[row * across + column] : 0;
}

// Takes a random point c by the chart.
export function pick({ ends, starts, sum, densities }, place, random) {
  const part = random(), wanted = part * sum;
  let index = starts[part * lookups | 0];
  while (ends[index] <= wanted) index++;
  const column = index % across;
  place.x = region.left + region.width * (column + random()) / across;
  place.y = region.height * ((index - column) / across + random()) / down;
  if (random() < 0.5) place.y = -place.y;
  return densities[index];
}
