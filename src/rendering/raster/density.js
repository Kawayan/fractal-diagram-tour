import { timeSlicer } from '../../diagrams/yield-task.js';
import { addBatch, batchSize, createBatch, createCells, settleCells } from './density-cells.js';
import { developCells, lightBehind } from './density-picture.js';

// Pictures made of points of light. Brightness follows the logarithm of the density,
// measured against the density of the whole figure, so it neither changes while points are
// added nor with the view.

// The points come from this many independent streams, whatever the number of workers.
const allStreams = 64;
// While the view moves there is little time to add up points, in ms, and every stream takes
// some of it to start.
const movingTime = 11, movingStreams = 4;
// When a worker passes on what it has added up, in ms since it began.
const rounds = [40, 120, 260, 520, 1000, 1700, 2600];
// The first pictures are worked out at half the size.
const quickRounds = 2;
// What the workers pass on after the sums of their cells: the batches of this round, the
// points of the whole figure they stand for, the sums of the weights and of their squares,
// and whether these were the last batches.
const tallies = 5;

// Adds up points and emits better and better pictures.
//   createStream(index)  gives a function that writes the next batch of points of a stream and
//                        returns how many points of the whole figure they stand for. The
//                        streams are independent of each other.
//   backdrop(x, y, to)   optional: writes the tone and hue behind the points at a place of the
//                        world, a dim surface that the points lie on
//   points               how many points the finished picture takes at most
// The second argument of emit is the share of the work that is done.
export async function renderDensity(job, viewport, { createStream, points, exposure, backdrop }, isCurrent, emit, gather) {
  const { width, height, viewHeight, pass, part = 0, parts = 1, palette } = job;
  const pause = timeSlicer(isCurrent, 8);
  let half, whole;
  const behind = backdrop && ((halved) => {
    if (!halved) return whole ??= lightBehind(backdrop, viewport, width, height, pass === 0, pause);
    const { left, top, step } = viewport, quick = { left: left + step / 2, top: top - step / 2, step: 2 * step };
    return half ??= lightBehind(backdrop, quick, Math.ceil(width / 2), Math.ceil(height / 2), true, pause);
  });
  const frame = { width, height, viewHeight, step: viewport.step, palette, behind };
  const cells = createCells(width, height);
  const batch = createBatch();
  const batches = Math.ceil(points / batchSize);
  const streams = [], streamCount = pass === 0 ? movingStreams : allStreams;
  const start = performance.now();
  let next = 0, added = 0, total = 0, shown = 0;
  async function addUntil(deadline) {
    let turns = 0;
    for (; next < batches; next++) {
      const stream = next % streamCount;
      if (stream % parts !== part) continue;
      if (performance.now() - start > deadline) break;
      streams[stream] ??= createStream(stream);
      total += streams[stream](batch);
      addBatch(cells, batch);
      added++;
      if ((++turns & 7) === 0 && !(await pause())) return false;
    }
    settleCells(cells);
    return true;
  }
  if (pass === 0) return await addUntil(movingTime) ? developCells(cells, total, exposure, frame, pause) : undefined;
  for (const [round, deadline] of rounds.entries()) {
    if (!(await addUntil(deadline))) return;
    const complete = next >= batches;
    if (part) {
      const sums = new Float32Array(added ? cells.data.length + tallies : tallies);
      if (added) sums.set(cells.data);
      sums.set([added, total, cells.weights, cells.squares, complete ? 1 : 0], sums.length - tallies);
      gather.send(sums.buffer);
      cells.data.fill(0);
      cells.weights = cells.squares = added = total = 0;
      continue;
    }
    const others = await gather.receive();
    if (!others) return;
    let allComplete = complete;
    for (const buffer of others) {
      const sums = new Float32Array(buffer), length = sums.length - tallies;
      for (let index = 0; index < length; index++) cells.data[index] += sums[index];
      added += sums[length];
      total += sums[length + 1];
      cells.weights += sums[length + 2];
      cells.squares += sums[length + 3];
      allComplete &&= sums[length + 4] === 1;
    }
    if (allComplete || round === rounds.length - 1) return developCells(cells, total, exposure, frame, pause);
    if (added < 1.5 * shown) continue;
    shown = added;
    const picture = await developCells(cells, total, exposure, frame, pause, round < quickRounds);
    if (!picture) return;
    emit(picture, Math.max(deadline / rounds.at(-1), next / batches));
  }
}
