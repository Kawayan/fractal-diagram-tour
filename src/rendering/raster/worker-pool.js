import { createRasterWorker } from './raster-worker-assets.js';
import { createLanes } from './worker-lanes.js';

const mostWorkers = 8;
// ms after which a background task gets a turn without further preemption.
const longestWait = 400;
// How often a task may lose its worker before it is given up.
const mostLosses = 2;

const workerCount = () => Math.max(1, Math.min(mostWorkers, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1));

// Runs raster jobs and long computations away from the main thread.
//
// Each lane, see worker-lanes.js, carries out its tasks one after the other. A second short
// task may already wait in a lane, so that it goes on while the main thread is busy; an idle
// lane takes such a task over. What a broken worker was doing is given to the others.
export function createWorkerPool({
  size = workerCount(), createWorker = createRasterWorker, loadRunner = () => import('./task-runner.js'),
} = {}) {
  const workers = createLanes({ size, createWorker, loadRunner, onMessage: receive, onReady: schedule, onLost: reassign });
  const lanes = workers.list;
  let scheduled = false;
  let lastId = 0;
  let lastBackground = 0;
  const waiting = [];
  // What the lanes are doing, by the id of the message. A lane counts all its `runs`, of which only
  // the `live` ones are still wanted; the others end at their next pause.
  const runs = new Map();
  const homes = new Map();

  const remove = (list, each) => {
    const index = list.indexOf(each);
    if (index >= 0) list.splice(index, 1);
  };

  function dropRuns(task) {
    for (const run of task.runs) {
      if (!runs.has(run.id)) continue;
      run.dropped = true;
      remove(run.lane.live, run);
      run.lane.post({ stop: run.id });
    }
    task.runs = [];
  }

  function reassign(lane) {
    const stranded = new Set(lane.live.map(({ task }) => task));
    for (const { id } of lane.runs) runs.delete(id);
    for (const task of stranded) {
      dropRuns(task);
      if (++task.losses > mostLosses) task.onError?.(new Error('The worker broke'));
      else waiting.push(task);
    }
    schedule();
  }

  function receive(lane, { id, free, error, ...reply }) {
    const run = runs.get(id);
    if (!run) return;
    if (free) {
      runs.delete(id);
      remove(lane.runs, run);
      remove(lane.live, run);
      schedule();
    }
    if (run.dropped) return;
    const { task } = run;
    run.finished ||= Boolean(reply.final);
    const missing = free && task.job && run === task.runs[0] && !run.finished;
    if (error !== undefined || missing) {
      dropRuns(task);
      task.onError?.(new Error(error ?? 'The renderer returned no picture'));
      return;
    }
    if (reply.pixels) task.onPixels?.(reply.pixels, { ...reply, lane: lane.index, parts: task.runs.length });
    if (reply.measures) task.onMeasures?.(reply.measures);
    if ('result' in reply) task.onResult?.(reply.result);
  }

  function start(task, chosen) {
    if (task.background) lastBackground = performance.now();
    const channels = chosen.slice(1).map(() => new MessageChannel());
    task.runs = chosen.map((lane) => {
      const run = { id: ++lastId, task, lane, dropped: false };
      runs.set(run.id, run);
      lane.runs.push(run);
      lane.live.push(run);
      return run;
    });
    task.runs.forEach(({ id, lane }, part) => {
      if (task.compute) return lane.post({ id, compute: task.compute, args: task.args });
      const ports = part ? [channels[part - 1].port2] : channels.map(({ port1 }) => port1);
      lane.post({ id, job: { ...task.job, part, parts: chosen.length }, ports }, ports);
    });
  }

  // Exhibits that keep their state between jobs always go to the same lane.
  function homeOf(name) {
    let home = homes.get(name);
    if (!lanes.includes(home)) {
      const used = [...homes.values()];
      const count = (lane) => used.filter((each) => each === lane).length;
      // The last lanes are those that background tasks may keep busy.
      const ready = lanes.slice(0, Math.ceil(0.75 * lanes.length)).filter(({ up }) => up);
      if (!ready.length) return lanes[0];
      home = ready.reduce((best, lane) => count(lane) < count(best) ? lane : best);
      homes.set(name, home);
    }
    return home;
  }

  function hasRoom(lane, task) {
    const { live, up } = lane;
    if (!live.length) return up;
    return live.length === 1 && !task.background && !task.long && !live[0].task.long;
  }

  // The lanes for a task, or nothing while it has to wait.
  function choose(task, lanesFor) {
    if (task.parts > 1) {
      // The parts wait for each other, so they need lanes of their own.
      if (!workers.complete) return;
      const most = Math.min(task.parts, task.background ? Math.max(1, Math.floor(lanes.length / 2)) : lanesFor.length);
      const idle = lanesFor.filter((lane) => !lane.live.length);
      return idle.length >= Math.ceil(most / 2) ? idle.slice(0, most) : undefined;
    }
    const free = lanesFor.filter((lane) => hasRoom(lane, task));
    if (!free.length) return;
    if (task.pinned) {
      const home = homeOf(task.pinned);
      return hasRoom(home, task) ? [home] : undefined;
    }
    const cost = (lane) => 4 * lane.live.length + (lane.runs.length ? 1 : 0) - (lane.index === task.home ? 1.5 : 0);
    return [free.reduce((best, lane) => cost(lane) < cost(best) ? lane : best)];
  }

  // Takes a lane back from a long background task, when nothing else is left for this one.
  function makeRoom(task, lanesFor) {
    const candidates = task.pinned ? [homeOf(task.pinned)] : lanesFor;
    const inTheWay = candidates.map((lane) => lane.live.find((run) => run.task.background && run.task.long));
    if (!inTheWay.length || inTheWay.includes(undefined)) return;
    const { task: other } = inTheWay[0];
    if (performance.now() - other.since >= longestWait) return;
    dropRuns(other);
    waiting.push(other);
  }

  // Lets idle lanes take over what waits in a busy one.
  function balance() {
    for (const lane of lanes) {
      if (!lane.up || lane.live.length) continue;
      const run = lanes.flatMap(({ live }) => live.slice(1)).findLast(({ task }) => task.runs.length === 1 && !task.pinned);
      if (!run) return;
      const { task } = run;
      dropRuns(task);
      start(task, [lane]);
    }
  }

  function distribute() {
    scheduled = false;
    const now = performance.now();
    const late = waiting.find((task) => task.background);
    const urgent = late && now - Math.max(lastBackground, late.since) > longestWait ? late : undefined;
    waiting.sort((a, b) => (b === urgent) - (a === urgent) || a.background - b.background || a.rank - b.rank || a.order - b.order);
    const kept = lanes.length >= 4 && waiting.some(({ background }) => background) ? Math.floor(lanes.length / 4) : 0;
    const foreground = lanes.slice(0, lanes.length - kept);
    for (const task of [...waiting]) {
      const lanesFor = task.background ? lanes : foreground;
      let chosen = choose(task, lanesFor);
      if (!chosen && !task.background) {
        makeRoom(task, lanesFor);
        chosen = choose(task, lanesFor);
      }
      if (chosen) {
        remove(waiting, task);
        start(task, chosen);
      } else if (task.parts > 1) {
        break; // Lanes stay idle until there are enough of them.
      }
    }
    balance();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(distribute);
  }

  function add(task) {
    workers.open();
    Object.assign(task, { rank: task.rank ?? 1, order: task.order ?? 0, background: Boolean(task.background), long: Boolean(task.long), runs: [], losses: 0, since: performance.now() });
    waiting.push(task);
    schedule();
    return {
      cancel() {
        remove(waiting, task);
        dropRuns(task);
      },
    };
  }

  return {
    // How many tasks can be carried out at the same time.
    get size() {
      return workers.count;
    },
    // Whether the workers are there, so that a task begins at once.
    get up() {
      return workers.complete && lanes.some(({ up }) => up);
    },
    // Renders a raster job as soon as a lane is free. Returns { cancel() }.
    //   job                    see render-raster.js
    //   parts                  the most lanes that share the samples of a picture
    //   rank, order            lower ones come first
    //   background             the picture is not on the page: its tasks come after all others
    //   long                   no other task waits behind this one
    //   pinned                 the name of an exhibit whose jobs all go to the same lane
    //   home                   the lane that has done the first pass of the same rows
    //   onPixels(pixels, { final, share, time, lane, parts })
    //   onMeasures(measures)   measurements that follow the picture
    //   onError(error)
    run: add,
    // Calls a function in computations.js in a worker.
    compute: (name, ...args) => new Promise((resolve, reject) => {
      add({ compute: name, args, long: true, onResult: resolve, onError: reject });
    }),
  };
}

let shared;

// The workers are created when they are first needed, and all pictures of the page share them.
export function sharedPool() {
  shared ??= createWorkerPool();
  return shared;
}

// Runs one of the functions in computations.js away from the main thread.
export const compute = (name, ...args) => sharedPool().compute(name, ...args);
