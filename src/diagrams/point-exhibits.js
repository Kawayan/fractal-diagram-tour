import { advanceCca, ccaBox, ccaParticles, createCcaState, largestCcaCluster } from './cca.js';
import { createDbmState, stepDbm } from './dbm.js';
import { measureDlaDimension } from './dla-dimension.js';
import { yieldTask } from './yield-task.js';

export function exhibitRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

export async function renderBuddhabrot(options, { left, top, step }, width, height, colors, isCurrent) {
  const random = exhibitRandom(1731);
  const orbitX = new Float64Array(220);
  const orbitY = new Float64Array(220);
  const density = new Uint32Array(width * height);
  let slice = performance.now();
  for (let sample = 0; sample < options.samples; sample++) {
    const cx = -2.15 + 3.1 * random(), cy = 2.8 * (random() - 0.5);
    let x = 0, y = 0, n = 0;
    while (n < orbitX.length && x * x + y * y <= 4) {
      const nextX = x * x - y * y + cx;
      y = 2 * x * y + cy;
      x = nextX;
      orbitX[n] = x;
      orbitY[n++] = y;
    }
    if (n >= 5 && n < orbitX.length) {
      for (let i = 0; i < n - 1; i++) {
        const column = Math.round((orbitY[i] - left) / step);
        const row = Math.round((top - orbitX[i]) / step);
        if (column >= 0 && column < width && row >= 0 && row < height) density[row * width + column]++;
      }
    }
    if ((sample & 255) === 0 && performance.now() - slice > 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      slice = performance.now();
    }
  }
  const pixels = new Uint32Array(density.length);
  for (let i = 0; i < pixels.length; i++) {
    const light = Math.min(0.49, 0.05 + Math.log1p(density[i]) * 0.095);
    pixels[i] = density[i] ? colors[Math.floor(light * (colors.length - 2))] : colors.at(-1);
  }
  return pixels.buffer;
}

const automatonCache = new Map();

export function automatonRows(rule) {
  if (automatonCache.has(rule)) return automatonCache.get(rule);
  const height = 256, width = 2 * height - 1;
  const cells = Array.from({ length: height }, () => new Uint8Array(width));
  cells[0][height - 1] = 1;
  for (let y = 1; y < height; y++) {
    const previous = cells[y - 1];
    for (let x = height - 1 - y; x <= height - 1 + y; x++) {
      const neighborhood = (previous[x - 1] << 2) | (previous[x] << 1) | previous[x + 1];
      cells[y][x] = (rule >> neighborhood) & 1;
    }
  }
  automatonCache.set(rule, cells);
  return cells;
}

export function renderAutomaton(rule, { left, top, step }, width, height, colors) {
  const cells = automatonRows(rule);
  const gridWidth = cells[0].length;
  const pixels = new Uint32Array(width * height).fill(colors.at(-1));
  for (let row = 0; row < height; row++) {
    const source = cells[Math.floor((1 - top + row * step) * 128)];
    if (!source) continue;
    const color = colors[Math.floor(colors.length * (0.19 + row / height * 0.26))];
    for (let column = 0; column < width; column++) {
      const cell = Math.floor(gridWidth / 2 + (left + column * step) * 128);
      if (source[cell]) pixels[row * width + column] = color;
    }
  }
  return pixels.buffer;
}

export function createDensityOrbit(name, preset) {
  const random = exhibitRandom(21);
  let x = 0.01;
  let y = 0;
  let tint = 0;
  const branchCount = preset ? 5 : 3;
  const rotation = Array.from({ length: branchCount }, (_, branch) => {
    const angle = branch * 2 * Math.PI / branchCount;
    return [Math.cos(angle), Math.sin(angle)];
  });
  return () => {
    const choice = random();
    if (name === 'dejong' || name === 'clifford') {
      const next = name === 'dejong' ? Math.sin(1.4 * y) - Math.cos(-2.3 * x) : Math.sin(-1.4 * y) + Math.cos(-1.4 * x);
      y = name === 'dejong' ? Math.sin(2.4 * x) - Math.cos(-2.1 * y) : Math.sin(1.6 * x) + 0.7 * Math.cos(1.6 * y);
      x = next;
      return [0.56 * x, 0.56 * y, choice];
    }
    if (name === 'fern') {
      if (choice < 0.01) [x, y] = [0, 0.16 * y];
      else if (choice < 0.86) [x, y] = [0.85 * x + 0.04 * y, -0.04 * x + 0.85 * y + 1.6];
      else if (choice < 0.93) [x, y] = [0.2 * x - 0.26 * y, 0.23 * x + 0.22 * y + 1.6];
      else [x, y] = [-0.15 * x + 0.28 * y, 0.26 * x + 0.24 * y + 0.44];
      return [x * 0.26, (y - 5) * 0.23, Math.min(1, y / 10)];
    }
    const branch = Math.floor(choice * branchCount);
    const [cos, sin] = rotation[branch];
    const u = (x * cos - y * sin) * 0.54 + 0.61 * cos;
    const v = (x * sin + y * cos) * 0.54 + 0.61 * sin;
    const radius = u * u + v * v;
    if (preset) {
      // A blend of affine and sinusoidal variations forms five folded lobes.
      x = 0.7 * u + 0.3 * Math.sin(2.4 * u);
      y = 0.7 * v + 0.3 * Math.sin(2.4 * v);
    } else {
      x = u * Math.sin(radius) - v * Math.cos(radius);
      y = u * Math.cos(radius) + v * Math.sin(radius);
    }
    tint = (tint + (branch + 0.5) / branchCount) / 2;
    return [x, y, tint];
  };
}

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

// Each point is [x, y, depth], where depth counts attachments back to the seed.
// model 0 is the random-walk DLA; model 1 is the dielectric breakdown model with
// exponent eta / 10. The DBM can stop early when a branch reaches its lattice edge,
// so the returned cluster may hold fewer points than requested.
export async function growDla(seed, count, isCurrent, shape = 0, stick = 100, model = 0, eta = 20) {
  if (cachedDlaSeed !== seed) {
    cachedDlaSeed = seed;
    cachedDlaStates.clear();
  }
  const key = model ? `${shape}:dbm:${eta}` : `${shape}:${stick}`;
  if (!cachedDlaStates.has(key)) {
    if (cachedDlaStates.size >= dlaStateLimit) cachedDlaStates.delete(cachedDlaStates.keys().next().value);
    const points = dlaSeedPoints(shape);
    const random = exhibitRandom(seed);
    if (model) {
      const dbm = createDbmState(points, random, eta / 10);
      cachedDlaStates.set(key, { dbm, points: dbm.points, initialCount: points.length });
    } else {
      const reach = shape ? 8.4 : 1;
      cachedDlaStates.set(key, { points, initialCount: points.length, random, reach,
        grid: createDlaGrid(256, points) });
    }
  }
  const state = cachedDlaStates.get(key);
  const total = count + state.initialCount - 1;
  let slice = performance.now();
  if (state.dbm) {
    while (state.points.length < total && stepDbm(state.dbm)) {
      if (performance.now() - slice > 12) {
        await yieldTask();
        if (!isCurrent()) return;
        slice = performance.now();
      }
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
      const parent = Math.max(dlaCell(grid, x - 1, y), dlaCell(grid, x + 1, y), dlaCell(grid, x, y - 1), dlaCell(grid, x, y + 1));
      // A walker that touches the cluster sticks with the chosen probability, otherwise it keeps walking.
      if (parent) {
        if (probability >= 1 || random() < probability) {
          // Attach to the shallowest touching branch so the depth stays a shortest path.
          let depth = Infinity;
          for (const value of [dlaCell(grid, x - 1, y), dlaCell(grid, x + 1, y), dlaCell(grid, x, y - 1), dlaCell(grid, x, y + 1)]) {
            if (value) depth = Math.min(depth, value);
          }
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
    if (performance.now() - slice > 12) {
      await yieldTask();
      if (!isCurrent()) return;
      slice = performance.now();
    }
  }
  return points.slice(0, total);
}

function dlaGrowthArguments(options, shape) {
  return [shape, options.stick ?? 100, options.model ?? 0, options.eta ?? 20];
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
  if (options.model === 2) {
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
    const points = await growDla(options.seed, options.particles, isCurrent, ...dlaGrowthArguments(options, shape));
    if (!points) return;
    // Report the particle count when the cluster stopped short of the request.
    const grown = points.length - dlaSeedPoints(shape).length + 1;
    measures.push({ shape, ...measureDlaDimension(points), stoppedAt: grown < options.particles ? grown : undefined });
  }
  return measures;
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
  const cca = options.model === 2;
  for (const panel of panels) {
    const state = cca && await ccaState(options, isCurrent);
    const points = cca ? state && ccaPoints(state, options.color ?? 0)
      : await growDla(options.seed, options.particles, isCurrent, ...dlaGrowthArguments(options, panel.shape));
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

export async function renderPointExhibit(name, options, viewport, width, height, preview, colors, isCurrent) {
  const { left, top, step } = viewport;
  const pixels = new Uint32Array(width * height).fill(colors.at(-1));
  const density = new Uint32Array(pixels.length);
  const tints = new Float32Array(pixels.length);
  const orbit = createDensityOrbit(name, options?.preset);
  const samples = preview ? 130000 : 2200000;
  let slice = performance.now();
  for (let i = -24; i < samples; i++) {
    const [x, y, tint] = orbit();
    const column = Math.round((x - left) / step);
    const row = Math.round((top - y) / step);
    if (i >= 0 && column >= 0 && column < width && row >= 0 && row < height) {
      const index = row * width + column;
      density[index]++;
      tints[index] += tint;
    }
    if ((i & 4095) === 0 && performance.now() - slice > 8) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!isCurrent()) return;
      slice = performance.now();
    }
  }
  const ramp = new Uint8Array(colors.buffer);
  const rgba = new Uint8Array(pixels.buffer);
  const normalization = name === 'fern' ? 3.1 : 4.1;
  for (let i = 0; i < density.length; i++) {
    if (!density[i]) continue;
    const brightness = Math.min(1, 0.22 + Math.log1p(density[i]) / normalization);
    const color = Math.floor((0.14 + 0.30 * tints[i] / density[i]) * (colors.length - 2));
    for (let channel = 0; channel < 3; channel++) {
      rgba[i * 4 + channel] = Math.round(ramp[color * 4 + channel] * brightness);
    }
  }
  return pixels.buffer;
}
