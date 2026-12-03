import { yieldTask } from './yield-task.js';

// Cluster-cluster aggregation (Meakin; Kolb, Botet and Jullien, 1983).
// Particles start scattered in a periodic box. A randomly chosen cluster takes
// one lattice step at a time, and clusters that touch merge, until a single
// cluster remains. In two dimensions the clusters have D close to 1.44.
export const ccaParticles = 3000;
export const ccaBox = 216;
const checkpointInterval = 64;

function nextRandom(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let mixed = Math.imul(state.rng ^ (state.rng >>> 15), state.rng | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
}

const wrap = (value) => ((value % ccaBox) + ccaBox) % ccaBox;

export function createCcaState(seed) {
  const state = {
    rng: seed >>> 0,
    // Unwrapped coordinates keep each cluster contiguous across the periodic edges.
    x: new Int32Array(ccaParticles),
    y: new Int32Array(ccaParticles),
    label: new Int32Array(ccaParticles),
    grid: new Int32Array(ccaBox * ccaBox).fill(-1),
    members: [],
    clusters: [],
    merges: 0,
    checkpoints: [],
  };
  for (let particle = 0; particle < ccaParticles; particle++) {
    let cell;
    do cell = Math.floor(nextRandom(state) * ccaBox * ccaBox);
    while (state.grid[cell] !== -1 || neighborCells(cell).some((neighbor) => state.grid[neighbor] !== -1));
    state.x[particle] = cell % ccaBox;
    state.y[particle] = Math.floor(cell / ccaBox);
    state.grid[cell] = particle;
  }
  state.grid.fill(-1);
  rebuild(state, Int32Array.from({ length: ccaParticles }, (_, index) => index));
  saveCheckpoint(state);
  return state;
}

function neighborCells(cell) {
  const x = cell % ccaBox;
  const y = Math.floor(cell / ccaBox);
  return [wrap(x - 1) + y * ccaBox, wrap(x + 1) + y * ccaBox, x + wrap(y - 1) * ccaBox, x + wrap(y + 1) * ccaBox];
}

// The grid stores the cluster label of each occupied cell.
function rebuild(state, labels) {
  state.label.set(labels);
  state.grid.fill(-1);
  state.members = Array.from({ length: ccaParticles }, () => []);
  for (let particle = 0; particle < ccaParticles; particle++) {
    const label = state.label[particle];
    state.members[label].push(particle);
    state.grid[wrap(state.x[particle]) + wrap(state.y[particle]) * ccaBox] = label;
  }
  state.clusters = state.members.flatMap((list, label) => list.length ? [label] : []);
}

function saveCheckpoint(state) {
  state.checkpoints.push({ merges: state.merges, rng: state.rng,
    x: state.x.slice(), y: state.y.slice(), label: state.label.slice() });
}

function restore(state, checkpoint) {
  state.merges = checkpoint.merges;
  state.rng = checkpoint.rng;
  state.x.set(checkpoint.x);
  state.y.set(checkpoint.y);
  rebuild(state, checkpoint.label);
  state.checkpoints.length = state.checkpoints.indexOf(checkpoint) + 1;
}

const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function moveCluster(state) {
  const { clusters, members, grid, x, y } = state;
  const label = clusters[Math.floor(nextRandom(state) * clusters.length)];
  const [dx, dy] = steps[Math.floor(nextRandom(state) * 4)];
  const list = members[label];
  // Clusters never touch between steps, so a one-site move cannot overlap another.
  for (const particle of list) grid[wrap(x[particle]) + wrap(y[particle]) * ccaBox] = -1;
  for (const particle of list) {
    x[particle] += dx;
    y[particle] += dy;
    grid[wrap(x[particle]) + wrap(y[particle]) * ccaBox] = label;
  }
  const contacts = new Map();
  for (const particle of list) {
    for (const [sx, sy] of steps) {
      const other = grid[wrap(x[particle] + sx) + wrap(y[particle] + sy) * ccaBox];
      if (other !== -1 && other !== label && !contacts.has(other)) contacts.set(other, [particle, sx, sy]);
    }
  }
  for (const [other, [particle, sx, sy]] of contacts) merge(state, label, other, particle, sx, sy);
}

function merge(state, label, other, particle, sx, sy) {
  const { members, x, y, grid } = state;
  const absorbed = members[other];
  // Find the touching particle of the other cluster and shift that cluster by whole
  // box lengths so the pair is adjacent in unwrapped coordinates too.
  const targetX = x[particle] + sx;
  const targetY = y[particle] + sy;
  const touching = absorbed.find((index) => wrap(x[index]) === wrap(targetX) && wrap(y[index]) === wrap(targetY));
  const shiftX = targetX - x[touching];
  const shiftY = targetY - y[touching];
  for (const index of absorbed) {
    x[index] += shiftX;
    y[index] += shiftY;
    state.label[index] = label;
    grid[wrap(x[index]) + wrap(y[index]) * ccaBox] = label;
    members[label].push(index);
  }
  members[other] = [];
  state.clusters.splice(state.clusters.indexOf(other), 1);
  state.merges++;
  if (state.merges % checkpointInterval === 0) saveCheckpoint(state);
}

// Advances (or rewinds through a checkpoint) until at least `merges` merges happened.
export async function advanceCca(state, merges, isCurrent) {
  const target = Math.min(merges, ccaParticles - 1);
  if (state.merges > target) {
    const checkpoint = state.checkpoints.findLast((saved) => saved.merges <= target);
    restore(state, checkpoint);
  }
  let slice = performance.now();
  while (state.merges < target) {
    moveCluster(state);
    if (performance.now() - slice > 8) {
      await yieldTask();
      if (!isCurrent()) return false;
      slice = performance.now();
    }
  }
  return true;
}

export function largestCcaCluster(state) {
  let largest = state.clusters[0];
  for (const label of state.clusters) if (state.members[label].length > state.members[largest].length) largest = label;
  return state.members[largest];
}
