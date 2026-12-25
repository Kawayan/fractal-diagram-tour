// Dielectric breakdown model (Niemeyer, Pietronero and Wiesmann, 1984).
// The cluster is held at potential 0 and a surrounding circle at potential 1.
// Each step solves Laplace's equation on the lattice and adds one empty site
// next to the cluster with probability proportional to phi^eta. eta = 1
// reproduces DLA statistics, eta = 0 grows a compact Eden cluster, and larger
// eta values give thinner, lightning-like branches.
//
// The lattice starts small and doubles whenever the outer circle needs more room.
// Each new site mostly disturbs the potential nearby, so most relaxation is local;
// sweeps over the whole domain carry the change outward. Those whole-domain sweeps
// share a fixed budget of cell updates per step, so a large cluster sweeps less
// often instead of slowing every step down.
const initialLimit = 128;
const localSweeps = 12;
const localRadius = 16;
const maxGlobalSweeps = 2;
const globalSweepBudget = 120000;
const relaxation = 1.86;
// The outer circle sits this many cluster radii from the center.
const boundaryFactor = 1.6;

const FREE = 0, CLUSTER = 1, OUTSIDE = 2;

export function createDbmState(seedPoints, random, eta) {
  const state = { points: seedPoints.map((point) => [...point]), perimeter: [], random, eta,
    reach: 1, boundary: 0, sweepCredit: 0, weights: new Float64Array(0) };
  allocate(state, initialLimit);
  const { kind, phi, number, center, size } = state;
  for (const [index, [x, y]] of state.points.entries()) {
    const cell = center + y * size + x;
    kind[cell] = CLUSTER;
    phi[cell] = 0;
    number[cell] = index;
    state.reach = Math.max(state.reach, Math.hypot(x, y));
  }
  expandBoundary(state);
  for (const [x, y] of state.points) addPerimeterNeighbors(state, state.center + y * state.size + x);
  relax(state, 160);
  return state;
}

// Sets up a lattice of the given half-width, carrying over the previous one if any.
function allocate(state, limit) {
  const size = 2 * limit + 1;
  const center = limit * size + limit;
  const phi = new Float32Array(size * size).fill(1);
  const kind = new Uint8Array(size * size).fill(OUTSIDE);
  const number = new Int32Array(size * size);
  const perimeterIndex = new Int32Array(size * size).fill(-1);
  if (state.phi) {
    const old = state.limit;
    for (let y = -old; y <= old; y++) {
      const from = state.center + y * state.size - old;
      const to = center + y * size - old;
      phi.set(state.phi.subarray(from, from + 2 * old + 1), to);
      kind.set(state.kind.subarray(from, from + 2 * old + 1), to);
      number.set(state.number.subarray(from, from + 2 * old + 1), to);
    }
    state.perimeter = state.perimeter.map((cell) => {
      const [x, y] = coordinates(state, cell);
      return center + y * size + x;
    });
    state.perimeter.forEach((cell, index) => { perimeterIndex[cell] = index; });
  }
  Object.assign(state, { limit, size, center, phi, kind, number, perimeterIndex });
}

function coordinates({ center, size, limit }, cell) {
  const x = ((cell - center) % size + size + limit) % size - limit;
  return [x, Math.round((cell - center - x) / size)];
}

function boundaryRadius(reach) {
  return Math.ceil(reach * boundaryFactor + 12);
}

function expandBoundary(state) {
  const radius = boundaryRadius(state.reach);
  if (radius <= state.boundary) return;
  let { limit } = state;
  while (radius > limit - 2) limit *= 2;
  if (limit !== state.limit) allocate(state, limit);
  const { kind, center, size } = state;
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
  const { size } = state;
  for (const neighbor of [cell - 1, cell + 1, cell - size, cell + size]) addPerimeter(state, neighbor);
}

function relax(state, sweeps, cx = 0, cy = 0, radius = state.boundary) {
  const { phi, kind, boundary, center, size } = state;
  const low = (value) => Math.max(-boundary, value - radius);
  const high = (value) => Math.min(boundary, value + radius);
  for (let sweep = 0; sweep < sweeps; sweep++) {
    // Red-black ordering keeps each half-sweep independent of its own updates.
    for (let parity = 0; parity < 2; parity++) {
      for (let y = low(cy); y <= high(cy); y++) {
        const rowStart = center + y * size;
        // Only the disc inside the outer circle can hold free sites.
        const span = Math.floor(Math.sqrt(boundary * boundary - y * y));
        const left = Math.max(low(cx), -span);
        const right = Math.min(high(cx), span);
        for (let x = left + ((y + left + parity) & 1); x <= right; x += 2) {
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
  const { perimeter, phi, random, eta } = state;
  let total = 0;
  if (state.weights.length < perimeter.length) state.weights = new Float64Array(2 * perimeter.length);
  const { weights } = state;
  for (let index = 0; index < perimeter.length; index++) {
    const value = Math.max(0, phi[perimeter[index]]);
    weights[index] = eta === 0 ? 1 : value ** eta;
    total += weights[index];
  }
  let chosen = Math.floor(random() * perimeter.length);
  if (total > 0) {
    let target = random() * total;
    for (let index = 0; index < perimeter.length; index++) {
      target -= weights[index];
      if (target < 0) {
        chosen = index;
        break;
      }
    }
  }
  const cell = perimeter[chosen];
  const [x, y] = coordinates(state, cell);
  const { size, kind, number, points } = state;
  // The shallowest particle next to the site.
  let parent = -1;
  for (const neighbor of [cell - 1, cell + 1, cell - size, cell + size]) {
    if (kind[neighbor] !== CLUSTER) continue;
    if (parent < 0 || points[number[neighbor]][2] < points[parent][2]) parent = number[neighbor];
  }
  removePerimeter(state, cell);
  kind[cell] = CLUSTER;
  phi[cell] = 0;
  number[cell] = points.length;
  points.push([x, y, points[parent][2] + 1, parent]);
  state.reach = Math.max(state.reach, Math.hypot(x, y));
  addPerimeterNeighbors(state, cell);
  expandBoundary(state);
  relax(state, localSweeps, x, y, localRadius);
  // A small domain gets the full number of sweeps every step; a larger one is
  // swept every few steps so that the work per step stays bounded.
  const cells = Math.PI * state.boundary ** 2;
  state.sweepCredit = Math.min(state.sweepCredit + globalSweepBudget, maxGlobalSweeps * cells);
  const sweeps = Math.floor(state.sweepCredit / cells);
  state.sweepCredit -= sweeps * cells;
  relax(state, sweeps);
}
