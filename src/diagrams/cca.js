import { timeSlicer } from './yield-task.js';

// Cluster-cluster aggregation (Meakin; Kolb, Botet and Jullien, 1983).
// Particles start scattered in a periodic box. A randomly chosen cluster takes
// one lattice step at a time, and clusters that touch merge, until a single
// cluster remains. In two dimensions the clusters have D close to 1.44.
export const ccaParticles = 10000;
// The box keeps the particles at about 6.4% of its sites.
export const ccaBox = 394;
const checkpointInterval = 64;
// Late merges can take many moves of large clusters, so a checkpoint is also kept
// after this many particle moves, which bounds the replay when rewinding.
const checkpointWork = 5e5;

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
    // Wrapped coordinates, kept alongside to index the grid without a modulo.
    wx: new Int32Array(ccaParticles),
    wy: new Int32Array(ccaParticles),
    label: new Int32Array(ccaParticles),
    contacts: [],
    work: 0,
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
    state.wx[particle] = wrap(state.x[particle]);
    state.wy[particle] = wrap(state.y[particle]);
    state.grid[state.wx[particle] + state.wy[particle] * ccaBox] = label;
  }
  state.clusters = state.members.flatMap((list, label) => list.length ? [label] : []);
}

function saveCheckpoint(state) {
  state.work = 0;
  state.checkpoints.push({ merges: state.merges, rng: state.rng,
    x: state.x.slice(), y: state.y.slice(), label: state.label.slice() });
}

function restore(state, checkpoint) {
  state.merges = checkpoint.merges;
  state.rng = checkpoint.rng;
  state.work = 0;
  state.x.set(checkpoint.x);
  state.y.set(checkpoint.y);
  rebuild(state, checkpoint.label);
  state.checkpoints.length = state.checkpoints.indexOf(checkpoint) + 1;
}

const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function moveCluster(state) {
  const { clusters, members, grid, x, y, wx, wy, contacts } = state;
  const label = clusters[Math.floor(nextRandom(state) * clusters.length)];
  const [dx, dy] = steps[Math.floor(nextRandom(state) * 4)];
  const list = members[label];
  // Clusters never touch between steps, so a one-site move cannot overlap another.
  for (const particle of list) grid[wx[particle] + wy[particle] * ccaBox] = -1;
  for (const particle of list) {
    x[particle] += dx;
    y[particle] += dy;
    wx[particle] = (wx[particle] + dx + ccaBox) % ccaBox;
    wy[particle] = (wy[particle] + dy + ccaBox) % ccaBox;
    grid[wx[particle] + wy[particle] * ccaBox] = label;
  }
  // Collect each touching cluster once, with the particle and direction of its contact.
  contacts.length = 0;
  for (const particle of list) {
    const px = wx[particle], py = wy[particle] * ccaBox;
    const left = px ? px - 1 : ccaBox - 1, right = px === ccaBox - 1 ? 0 : px + 1;
    const up = py ? py - ccaBox : ccaBox * (ccaBox - 1), down = py === ccaBox * (ccaBox - 1) ? 0 : py + ccaBox;
    touch(grid[left + py], label, contacts, particle, -1, 0);
    touch(grid[right + py], label, contacts, particle, 1, 0);
    touch(grid[px + up], label, contacts, particle, 0, -1);
    touch(grid[px + down], label, contacts, particle, 0, 1);
  }
  state.work += list.length;
  const before = state.merges;
  for (const [other, particle, sx, sy] of contacts) merge(state, label, other, particle, sx, sy);
  // Checkpoints are taken only after a whole move, so replaying from one repeats it exactly.
  if (state.merges !== before && (Math.floor(state.merges / checkpointInterval) !== Math.floor(before / checkpointInterval)
    || state.work >= checkpointWork)) saveCheckpoint(state);
}

function touch(other, label, contacts, particle, sx, sy) {
  if (other === -1 || other === label || contacts.some((contact) => contact[0] === other)) return;
  contacts.push([other, particle, sx, sy]);
}

function merge(state, label, other, particle, sx, sy) {
  const { members, x, y, wx, wy } = state;
  const absorbed = members[other];
  // Find the touching particle of the other cluster and shift that cluster by whole
  // box lengths so the pair is adjacent in unwrapped coordinates too.
  const targetX = x[particle] + sx;
  const targetY = y[particle] + sy;
  const touching = absorbed.find((index) => wx[index] === wrap(targetX) && wy[index] === wrap(targetY));
  const shiftX = targetX - x[touching];
  const shiftY = targetY - y[touching];
  for (const index of absorbed) {
    x[index] += shiftX;
    y[index] += shiftY;
    state.label[index] = label;
    state.grid[wx[index] + wy[index] * ccaBox] = label;
    members[label].push(index);
  }
  members[other] = [];
  state.clusters.splice(state.clusters.indexOf(other), 1);
  state.merges++;
}

// Advances (or rewinds through a checkpoint) until at least `merges` merges happened.
export async function advanceCca(state, merges, isCurrent) {
  const target = Math.min(merges, ccaParticles - 1);
  if (state.merges > target) {
    const checkpoint = state.checkpoints.findLast((saved) => saved.merges <= target);
    restore(state, checkpoint);
  }
  const pause = timeSlicer(isCurrent);
  while (state.merges < target) {
    moveCluster(state);
    if (!await pause()) return false;
  }
  return true;
}

export function largestCcaCluster(state) {
  let largest = state.clusters[0];
  for (const label of state.clusters) if (state.members[label].length > state.members[largest].length) largest = label;
  return state.members[largest];
}
