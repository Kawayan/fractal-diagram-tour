import { advanceCca, createCcaState, largestCcaCluster } from './cca.js';
import { createDbmState, stepDbm } from './dbm.js';
import { dlaModels } from './diagram-catalog.js';
import { measureDlaDimension } from './dla-dimension.js';
import { exhibitRandom } from './random.js';
import { timeSlicer } from './yield-task.js';

// The random-walk cluster lives on a square grid of half-width `radius` that doubles
// as the cluster grows. Each cell holds the number of its particle + 1, or 0 when empty.
// Occupied blocks at several sizes bound how far a walker is from the cluster.
const dlaBlockShifts = [2, 3, 4, 5, 6, 7];
const dlaGridMargin = 160;

function createDlaGrid(radius, points) {
  const side = 2 * radius;
  const grid = { radius, side, cells: new Int32Array(side * side),
    blocks: dlaBlockShifts.map((shift) => new Uint8Array((side >> shift) ** 2)) };
  for (const [index, [x, y]] of points.entries()) setDlaCell(grid, x, y, index);
  return grid;
}

function setDlaCell({ radius, side, cells, blocks }, x, y, index) {
  const gx = x + radius, gy = y + radius;
  cells[gy * side + gx] = index + 1;
  for (let i = 0; i < blocks.length; i++) {
    const shift = dlaBlockShifts[i];
    blocks[i][(gy >> shift) * (side >> shift) + (gx >> shift)] = 1;
  }
}

// When the 3x3 blocks around a walker are empty, every particle is at least one block
// away, so a circle two sites smaller than the block is free of particles. The largest
// such block counts. The blocks around it contain those of every smaller size.
function dlaEmptyRadius({ radius, side, blocks }, x, y) {
  const gx = x + radius, gy = y + radius;
  let free = 0;
  for (let i = 0; i < blocks.length; i++) {
    const shift = dlaBlockShifts[i], width = side >> shift, cells = blocks[i];
    const bx = gx >> shift, by = gy >> shift;
    if (bx < 1 || by < 1 || bx >= width - 1 || by >= width - 1) break;
    const middle = by * width + bx, top = middle - width, bottom = middle + width;
    if (cells[top - 1] | cells[top] | cells[top + 1] | cells[middle - 1] | cells[middle] | cells[middle + 1] |
      cells[bottom - 1] | cells[bottom] | cells[bottom + 1]) break;
    free = (1 << shift) - 2;
  }
  return free;
}

let cachedDlaSeed;
const cachedDlaStates = new Map();
const dlaStateLimit = 4;

function dlaSeedPoints(shape) {
  if (shape === 0) return [[0, 0, 0]];
  if (shape === 1) return Array.from({ length: 17 }, (_, i) => [i - 8, 0, 0]);
  const points = [];
  for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
    const r = x * x + y * y;
    if (r >= 43 && r <= 70) points.push([x, y, 0]);
  }
  return points;
}

const clusterKey = ({ stick = 100, model = dlaModels.walk, eta = 20 }, shape) =>
  model === dlaModels.dbm ? `${shape}:dbm:${eta}` : `${shape}:${stick}`;

// How many particles of a cluster are in memory already.
export function grownParticles(options, shape) {
  const state = cachedDlaSeed === options.seed ? cachedDlaStates.get(clusterKey(options, shape)) : undefined;
  return state ? state.points.length - state.initialCount + 1 : 1;
}

// Grows the cluster described by `options` (seed, particles, stick, model and eta) from
// the given seed shape. Each point is [x, y, depth, parent]: parent is the number of the
// particle it touched (missing for the seed itself), and depth counts attachments back to
// the seed. The dielectric breakdown model grows with exponent eta / 10. Returns undefined when isCurrent() turns false.
export async function growDla(options, isCurrent, shape = options.shape ?? 0) {
  const { seed, particles: count, stick = 100, model = dlaModels.walk, eta = 20 } = options;
  const dbm = model === dlaModels.dbm;
  if (cachedDlaSeed !== seed) {
    cachedDlaSeed = seed;
    cachedDlaStates.clear();
  }
  const key = clusterKey(options, shape);
  if (!cachedDlaStates.has(key)) {
    if (cachedDlaStates.size >= dlaStateLimit) cachedDlaStates.delete(cachedDlaStates.keys().next().value);
    const points = dlaSeedPoints(shape);
    const random = exhibitRandom(seed);
    if (dbm) {
      const lattice = createDbmState(points, random, eta / 10);
      cachedDlaStates.set(key, { dbm: lattice, points: lattice.points, initialCount: points.length });
    } else {
      const reach = shape ? 8.4 : 1;
      cachedDlaStates.set(key, { points, initialCount: points.length, random, reach,
        grid: createDlaGrid(256, points) });
    }
  }
  const state = cachedDlaStates.get(key);
  const total = count + state.initialCount - 1;
  const pause = timeSlicer(isCurrent);
  if (state.dbm) {
    while (state.points.length < total) {
      stepDbm(state.dbm);
      if (!await pause()) return;
    }
    return state.points.slice(0, total);
  }
  const { points } = state;
  while (points.length < total) {
    if (state.reach + dlaGridMargin > state.grid.radius) state.grid = createDlaGrid(state.grid.radius * 2, points);
    points.push(walkToCluster(state, stick / 100));
    if (!await pause()) return;
  }
  return points.slice(0, total);
}

// Lets one particle walk from outside until it sticks, and returns it.
function walkToCluster(state, probability) {
  const { grid, random, reach, points } = state;
  const { cells, side, radius } = grid;
  const launch = reach + 6;
  const angle = random() * 2 * Math.PI;
  let x = Math.round(launch * Math.cos(angle)), y = Math.round(launch * Math.sin(angle));
  for (;;) {
    const distance = Math.sqrt(x * x + y * y); // much faster than Math.hypot()
    if (distance > 2 * launch) {
      // A 2D walk always comes back. Its first hit on the launch circle follows the
      // exterior Poisson kernel, a wrapped Cauchy distribution around its own angle.
      const ratio = launch / distance;
      const turn = 2 * Math.atan((1 - ratio) / (1 + ratio) * Math.tan(Math.PI * (random() - 0.5)));
      const direction = Math.atan2(y, x) + turn;
      x = Math.round(launch * Math.cos(direction));
      y = Math.round(launch * Math.sin(direction));
      continue;
    }
    const gx = x + radius, gy = y + radius, cell = gy * side + gx;
    // The shallowest particle that the walker touches.
    let parent = -1;
    if (gx > 0 && gy > 0 && gx < side - 1 && gy < side - 1
      && cells[cell - 1] | cells[cell + 1] | cells[cell - side] | cells[cell + side]) {
      for (const neighbor of [cell - 1, cell + 1, cell - side, cell + side]) {
        const index = cells[neighbor] - 1;
        if (index >= 0 && (parent < 0 || points[index][2] < points[parent][2])) parent = index;
      }
    }
    // A walker that touches the cluster sticks with the chosen probability, otherwise it keeps walking.
    if (parent >= 0) {
      if (probability >= 1 || random() < probability) {
        setDlaCell(grid, x, y, points.length);
        state.reach = Math.max(reach, distance);
        return [x, y, points[parent][2] + 1, parent];
      }
    } else {
      // Far from every particle, the walk first leaves a circle around it at a uniformly
      // random point, so one jump replaces many single steps.
      const jump = Math.max(distance - reach - 2, dlaEmptyRadius(grid, x, y));
      if (jump >= 3) {
        const direction = random() * 2 * Math.PI;
        x = Math.round(x + jump * Math.cos(direction));
        y = Math.round(y + jump * Math.sin(direction));
        continue;
      }
    }
    const direction = Math.floor(random() * 4);
    const nextX = direction < 2 ? x + (direction ? 1 : -1) : x;
    const nextY = direction < 2 ? y : y + (direction === 2 ? -1 : 1);
    const nx = nextX + radius, ny = nextY + radius;
    if (nx < 0 || ny < 0 || nx >= side || ny >= side || !cells[ny * side + nx]) {
      x = nextX;
      y = nextY;
    }
  }
}

let cachedCca;

// For cluster-cluster aggregation the timeline counts merges: particles - 1 of them.
export async function ccaState(options, isCurrent) {
  if (cachedCca?.seed !== options.seed) cachedCca = { seed: options.seed, state: createCcaState(options.seed) };
  const { state } = cachedCca;
  return await advanceCca(state, options.particles - 1, isCurrent) ? state : undefined;
}

// The latest measurement for each seed shape.
const measured = new Map();

// Measures each displayed cluster after rendering; the grown clusters are already cached.
export async function measureDla(options, isCurrent) {
  if (options.model === dlaModels.cca) {
    const state = await ccaState(options, isCurrent);
    if (!state) return;
    // Measure the largest cluster in its unwrapped coordinates, centered on its mean.
    const list = largestCcaCluster(state);
    const centerX = Math.round(list.reduce((sum, index) => sum + state.x[index], 0) / list.length);
    const centerY = Math.round(list.reduce((sum, index) => sum + state.y[index], 0) / list.length);
    const points = [[0, 0, 0], ...list.map((index) => [state.x[index] - centerX, state.y[index] - centerY, 1])];
    return [{ shape: 0, ...measureDlaDimension(points), clusters: state.clusters.length, largest: list.length }];
  }
  const shapes = options.compare ? [0, 1, 2] : [options.shape];
  const measures = [];
  for (const shape of shapes) {
    const points = await growDla(options, isCurrent, shape);
    if (!points) return;
    const key = `${options.seed}:${clusterKey(options, shape)}`, last = measured.get(shape);
    // While particles keep arriving, a measurement stays good until the cluster is 3% larger.
    const recent = options.highlightFrom !== undefined && last?.count <= points.length && points.length <= 1.03 * last.count;
    if (last?.key !== key || last.count !== points.length && !recent) {
      measured.set(shape, { key, count: points.length, dimension: measureDlaDimension(points) });
    }
    measures.push({ shape, ...measured.get(shape).dimension });
  }
  return measures;
}

// The raster worker and its main-thread fallback both report DLA measurements with each frame.
export function measureRasterJob(job, isCurrent) {
  return job.name === 'dla' ? measureDla(job.options, isCurrent) : undefined;
}
