import { advanceCca, ccaBox, ccaParticles, createCcaState, largestCcaCluster } from './cca.js';
import { createDbmState, stepDbm } from './dbm.js';
import { dlaModels } from './diagram-catalog.js';
import { measureDlaDimension } from './dla-dimension.js';
import { exhibitRandom } from './point-exhibits.js';
import { timeSlicer } from './yield-task.js';

// The random-walk cluster lives on a square grid of half-width `radius` that doubles
// as the cluster grows. Each cell holds the particle depth + 1, or 0 when empty.
// Occupied blocks at several sizes bound how far a walker is from the cluster.
const dlaBlockShifts = [7, 6, 5, 4, 3, 2];
const dlaGridMargin = 160;

function createDlaGrid(radius, points) {
  const side = 2 * radius;
  const grid = { radius, side, cells: new Int32Array(side * side),
    blocks: dlaBlockShifts.map((shift) => ({ shift, side: side >> shift, cells: new Uint8Array((side >> shift) ** 2) })) };
  for (const [x, y, depth] of points) setDlaCell(grid, x, y, depth);
  return grid;
}

function setDlaCell(grid, x, y, depth) {
  const gx = x + grid.radius;
  const gy = y + grid.radius;
  grid.cells[gy * grid.side + gx] = depth + 1;
  for (const block of grid.blocks) block.cells[(gy >> block.shift) * block.side + (gx >> block.shift)] = 1;
}

function dlaCell(grid, x, y) {
  const gx = x + grid.radius;
  const gy = y + grid.radius;
  return gx < 0 || gy < 0 || gx >= grid.side || gy >= grid.side ? 0 : grid.cells[gy * grid.side + gx];
}

// When the 3x3 blocks around a walker are empty, every particle is at least one block
// away, so a circle two sites smaller than the block is free of particles.
function dlaEmptyRadius(grid, x, y) {
  const gx = x + grid.radius;
  const gy = y + grid.radius;
  for (const { shift, side, cells } of grid.blocks) {
    const bx = gx >> shift;
    const by = gy >> shift;
    if (bx < 1 || by < 1 || bx >= side - 1 || by >= side - 1) continue;
    const top = (by - 1) * side + bx;
    const middle = top + side;
    const bottom = middle + side;
    if (!(cells[top - 1] | cells[top] | cells[top + 1] | cells[middle - 1] | cells[middle] | cells[middle + 1] |
      cells[bottom - 1] | cells[bottom] | cells[bottom + 1])) return (1 << shift) - 2;
  }
  return 0;
}

let cachedDlaSeed;
const cachedDlaStates = new Map();
const dlaStateLimit = 4;

export function dlaSeedPoints(shape) {
  if (shape === 0) return [[0, 0, 0]];
  if (shape === 1) return Array.from({ length: 17 }, (_, i) => [i - 8, 0, 0]);
  const points = [];
  for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
    const r = x * x + y * y;
    if (r >= 43 && r <= 70) points.push([x, y, 0]);
  }
  return points;
}

// Grows the cluster described by `options` (seed, particles, stick, model and eta) from
// the given seed shape. Each point is [x, y, depth], where depth counts attachments
// back to the seed. The dielectric breakdown model grows with exponent eta / 10 and can
// stop early when a branch reaches its lattice edge, so the returned cluster may hold
// fewer points than requested. Returns undefined when isCurrent() turns false.
export async function growDla(options, isCurrent, shape = options.shape ?? 0) {
  const { seed, particles: count, stick = 100, model = dlaModels.walk, eta = 20 } = options;
  const dbm = model === dlaModels.dbm;
  if (cachedDlaSeed !== seed) {
    cachedDlaSeed = seed;
    cachedDlaStates.clear();
  }
  const key = dbm ? `${shape}:dbm:${eta}` : `${shape}:${stick}`;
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
    while (state.points.length < total && stepDbm(state.dbm)) {
      if (!await pause()) return;
    }
    return state.points.slice(0, total);
  }
  const { random, points } = state;
  const probability = stick / 100;
  while (points.length < total) {
    if (state.reach + dlaGridMargin > state.grid.radius) state.grid = createDlaGrid(state.grid.radius * 2, points);
    const { grid } = state;
    const launch = state.reach + 6;
    const angle = random() * 2 * Math.PI;
    let x = Math.round(launch * Math.cos(angle));
    let y = Math.round(launch * Math.sin(angle));
    for (;;) {
      const distance = Math.hypot(x, y);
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
      // Cells store depth + 1, so the shallowest touching neighbor gives the new depth directly.
      let depth = Infinity;
      for (const value of [dlaCell(grid, x - 1, y), dlaCell(grid, x + 1, y), dlaCell(grid, x, y - 1), dlaCell(grid, x, y + 1)]) {
        if (value) depth = Math.min(depth, value);
      }
      // A walker that touches the cluster sticks with the chosen probability, otherwise it keeps walking.
      if (depth !== Infinity) {
        if (probability >= 1 || random() < probability) {
          points.push([x, y, depth]);
          setDlaCell(grid, x, y, depth);
          state.reach = Math.max(state.reach, distance);
          break;
        }
      } else {
        // Far from every particle, the walk first leaves a circle around it at a uniformly
        // random point, so one jump replaces many single steps.
        const jump = Math.max(distance - state.reach - 2, dlaEmptyRadius(grid, x, y));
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
      if (!dlaCell(grid, nextX, nextY)) [x, y] = [nextX, nextY];
    }
    if (!await pause()) return;
  }
  return points.slice(0, total);
}

let cachedCca;

// For cluster-cluster aggregation the timeline counts merges: particles - 1 of them.
async function ccaState(options, isCurrent) {
  if (cachedCca?.seed !== options.seed) cachedCca = { seed: options.seed, state: createCcaState(options.seed) };
  const { state } = cachedCca;
  return await advanceCca(state, options.particles - 1, isCurrent) ? state : undefined;
}

const ccaHash = (label) => (Math.imul(label + 1, 0x9e3779b1) >>> 0) / 2 ** 32;

// Points in the periodic box, centered on the origin, with a palette position as the third value.
function ccaPoints(state, mode) {
  const sizes = new Map(state.clusters.map((label) => [label, state.members[label].length]));
  const half = ccaBox / 2;
  const points = [];
  for (let particle = 0; particle < ccaParticles; particle++) {
    const x = ((state.x[particle] % ccaBox) + ccaBox) % ccaBox - half;
    const y = ((state.y[particle] % ccaBox) + ccaBox) % ccaBox - half;
    const label = state.label[particle];
    const value = mode === 1 ? Math.hypot(x, y) / (half * Math.SQRT2)
      : mode === 2 ? Math.log(sizes.get(label)) / Math.log(ccaParticles)
      : ccaHash(label);
    points.push([x, y, value]);
  }
  return points;
}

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
    // Report the particle count when the cluster stopped short of the request.
    const grown = points.length - dlaSeedPoints(shape).length + 1;
    measures.push({ shape, ...measureDlaDimension(points), stoppedAt: grown < options.particles ? grown : undefined });
  }
  return measures;
}

// The raster worker and its main-thread fallback both report DLA measurements with each frame.
export function measureRasterJob(job, isCurrent) {
  return job.name === 'dla' ? measureDla(job.options, isCurrent) : undefined;
}

function dlaColorValue(mode, points) {
  if (mode === 1) {
    let reach = 1;
    for (const [x, y] of points) reach = Math.max(reach, Math.hypot(x, y));
    return ([x, y]) => 0.08 + 0.8 * Math.hypot(x, y) / reach;
  }
  if (mode === 2) {
    let depth = 1;
    for (const point of points) depth = Math.max(depth, point[2]);
    return (point) => 0.08 + 0.8 * point[2] / depth;
  }
  return (point, index) => 0.18 + 0.32 * index / points.length;
}

// Outlines the periodic box; clusters leaving one edge come back through the opposite one.
function drawCcaBox(pixels, panel, width, size, color) {
  const { left, top, step } = panel.viewport;
  const edge = (ccaBox / 2 + 0.5) * size;
  const [x0, x1] = [-edge, edge].map((x) => Math.round(panel.x + (x - left) / step));
  const [y0, y1] = [edge, -edge].map((y) => Math.round(panel.y + (top - y) / step));
  const inside = (x, y) => x >= panel.x && x < panel.x + panel.width && y >= panel.y && y < panel.y + panel.height;
  for (let x = Math.max(x0, panel.x); x <= Math.min(x1, panel.x + panel.width - 1); x++) {
    if (inside(x, y0)) pixels[y0 * width + x] = color;
    if (inside(x, y1)) pixels[y1 * width + x] = color;
  }
  for (let y = Math.max(y0, panel.y); y <= Math.min(y1, panel.y + panel.height - 1); y++) {
    if (inside(x0, y)) pixels[y * width + x0] = color;
    if (inside(x1, y)) pixels[y * width + x1] = color;
  }
}

export async function renderDla(options, panels, width, height, colors, isCurrent) {
  const pixels = new Uint32Array(width * height).fill(colors.at(-1));
  const cca = options.model === dlaModels.cca;
  for (const panel of panels) {
    const state = cca && await ccaState(options, isCurrent);
    const points = cca ? state && ccaPoints(state, options.color ?? 0) : await growDla(options, isCurrent, panel.shape);
    if (!points || !isCurrent()) return;
    const { left, top, step } = panel.viewport;
    const size = 1 / 74;
    const radius = Math.max(1, 0.64 * size / step);
    const recentStart = options.highlightFrom === undefined || cca
      ? points.length
      : points.length - (options.particles - options.highlightFrom);
    const colorValue = cca ? (point) => 0.08 + 0.8 * point[2] : dlaColorValue(options.color ?? 0, points);
    if (cca) drawCcaBox(pixels, panel, width, size, colors[Math.floor((colors.length - 2) * 0.05)]);
    for (const [index, point] of points.entries()) {
      const [x, y] = point;
      const px = panel.x + (x * size - left) / step;
      const py = panel.y + (top - y * size) / step;
      const recent = index >= recentStart;
      const color = recent ? 0xff72edff : colors[Math.floor((colors.length - 2) * colorValue(point, index))];
      const drawRadius = recent ? Math.max(1.6, radius * 1.2) : radius;
      if (px + drawRadius < panel.x || px - drawRadius > panel.x + panel.width - 1) continue;
      const lowY = Math.max(panel.y, Math.ceil(py - drawRadius));
      const highY = Math.min(panel.y + panel.height - 1, Math.floor(py + drawRadius));
      const radiusSquared = drawRadius ** 2;
      // Each row of a disk is a contiguous span of native-resolution pixels.
      for (let row = lowY; row <= highY; row++) {
        const halfSpan = Math.sqrt(Math.max(0, radiusSquared - (row - py) ** 2));
        const lowX = Math.max(panel.x, Math.ceil(px - halfSpan));
        const highX = Math.min(panel.x + panel.width - 1, Math.floor(px + halfSpan));
        if (lowX <= highX) pixels.fill(color, row * width + lowX, row * width + highX + 1);
      }
    }
  }
  return pixels.buffer;
}
