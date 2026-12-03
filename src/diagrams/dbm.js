// Dielectric breakdown model (Niemeyer, Pietronero and Wiesmann, 1984).
// The cluster is held at potential 0 and a surrounding circle at potential 1.
// Each step solves Laplace's equation on the lattice and adds one empty site
// next to the cluster with probability proportional to phi^eta. eta = 1
// reproduces DLA statistics, eta = 0 grows a compact Eden cluster, and larger
// eta values give thinner, lightning-like branches.
const limit = 260;
const size = 2 * limit + 1;
const center = limit * size + limit;
// Each new site mostly disturbs the potential nearby, so most relaxation is local;
// a few sweeps over the whole domain carry the change outward.
const localSweeps = 12;
const localRadius = 16;
const globalSweeps = 2;
const relaxation = 1.86;
// The outer circle sits this many cluster radii from the center.
const boundaryFactor = 1.6;

const FREE = 0, CLUSTER = 1, OUTSIDE = 2;

export function createDbmState(seedPoints, random, eta) {
  const phi = new Float32Array(size * size).fill(1);
  const kind = new Uint8Array(size * size).fill(OUTSIDE);
  const depth = new Int32Array(size * size);
  const points = seedPoints.map((point) => [...point]);
  const perimeter = [];
  const perimeterIndex = new Int32Array(size * size).fill(-1);
  const state = { phi, kind, depth, points, perimeter, perimeterIndex, random, eta, reach: 1, boundary: 0, halted: false };
  for (const [x, y, pointDepth] of points) {
    const cell = center + y * size + x;
    kind[cell] = CLUSTER;
    phi[cell] = 0;
    depth[cell] = pointDepth;
    state.reach = Math.max(state.reach, Math.hypot(x, y));
  }
  expandBoundary(state);
  for (const [x, y] of points) addPerimeterNeighbors(state, center + y * size + x);
  relax(state, 160);
  return state;
}

function boundaryRadius(reach) {
  return Math.min(limit - 2, Math.ceil(reach * boundaryFactor + 12));
}

function expandBoundary(state) {
  const radius = boundaryRadius(state.reach);
  if (radius <= state.boundary) return;
  const { kind } = state;
  for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
    const cell = center + y * size + x;
    // Newly enclosed sites start at the outer potential and relax with the rest.
    if (kind[cell] === OUTSIDE && x * x + y * y < radius * radius) kind[cell] = FREE;
  }
  state.boundary = radius;
}

function addPerimeter(state, cell) {
  if (state.kind[cell] !== FREE || state.perimeterIndex[cell] !== -1) return;
  state.perimeterIndex[cell] = state.perimeter.length;
  state.perimeter.push(cell);
}

function removePerimeter(state, cell) {
  const { perimeter, perimeterIndex } = state;
  const index = perimeterIndex[cell];
  if (index === -1) return;
  const last = perimeter.pop();
  if (last !== cell) {
    perimeter[index] = last;
    perimeterIndex[last] = index;
  }
  perimeterIndex[cell] = -1;
}

function addPerimeterNeighbors(state, cell) {
  for (const neighbor of [cell - 1, cell + 1, cell - size, cell + size]) addPerimeter(state, neighbor);
}

function relax(state, sweeps, cx = 0, cy = 0, radius = state.boundary) {
  const { phi, kind, boundary } = state;
  const low = (value) => Math.max(-boundary, value - radius);
  const high = (value) => Math.min(boundary, value + radius);
  for (let sweep = 0; sweep < sweeps; sweep++) {
    // Red-black ordering keeps each half-sweep independent of its own updates.
    for (let parity = 0; parity < 2; parity++) {
      for (let y = low(cy); y <= high(cy); y++) {
        const rowStart = center + y * size;
        const left = low(cx);
        for (let x = left + ((y + left + parity) & 1); x <= high(cx); x += 2) {
          const cell = rowStart + x;
          if (kind[cell] !== FREE) continue;
          const average = (phi[cell - 1] + phi[cell + 1] + phi[cell - size] + phi[cell + size]) / 4;
          phi[cell] += relaxation * (average - phi[cell]);
        }
      }
    }
  }
}

export function stepDbm(state) {
  if (state.halted) return false;
  const { perimeter, phi, random, eta } = state;
  let total = 0;
  const weights = new Float64Array(perimeter.length);
  for (const [index, cell] of perimeter.entries()) {
    const value = Math.max(0, phi[cell]);
    weights[index] = eta === 0 ? 1 : value ** eta;
    total += weights[index];
  }
  if (!(total > 0)) {
    state.halted = true;
    return false;
  }
  let target = random() * total;
  let chosen = perimeter.length - 1;
  for (let index = 0; index < weights.length; index++) {
    target -= weights[index];
    if (target < 0) {
      chosen = index;
      break;
    }
  }
  const cell = perimeter[chosen];
  const x = ((cell - center) % size + size + limit) % size - limit;
  const y = Math.round((cell - center - x) / size);
  let parentDepth = Infinity;
  for (const neighbor of [cell - 1, cell + 1, cell - size, cell + size]) {
    if (state.kind[neighbor] === CLUSTER) parentDepth = Math.min(parentDepth, state.depth[neighbor]);
  }
  removePerimeter(state, cell);
  state.kind[cell] = CLUSTER;
  phi[cell] = 0;
  state.depth[cell] = parentDepth + 1;
  state.points.push([x, y, parentDepth + 1]);
  state.reach = Math.max(state.reach, Math.hypot(x, y));
  addPerimeterNeighbors(state, cell);
  expandBoundary(state);
  relax(state, localSweeps, x, y, localRadius);
  relax(state, globalSweeps);
  // Stop before the cluster reaches the fixed lattice edge.
  if (state.reach >= limit / boundaryFactor - 8) state.halted = true;
  return true;
}
