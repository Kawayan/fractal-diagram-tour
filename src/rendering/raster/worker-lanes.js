// ms that the first worker may take to start, and the others, whose code is there by then.
const longestFirstStart = 20000, longestStart = 8000;

// Opens the lanes of a pool. A lane is a worker, or the main thread where workers are not
// allowed: { index, up, post(message, transfer), close() }, with the lists `runs` and `live` for
// what the pool has it do.
//
// The first worker starts alone, because it is ready much sooner then, and the others follow
// once their code is in the browser's cache. A worker that does not start, or breaks, is left
// out from then on.
//   onMessage(lane, message)  see task-runner.js for the messages
//   onReady()                 there are more lanes that are up
//   onLost(lane)              its tasks have to be given to others
export function createLanes({ size, createWorker, loadRunner, onMessage, onReady, onLost }) {
  const lanes = [];
  let count = size; // the lanes there are, or will be once all workers are created
  let complete = false; // whether all workers are created
  let kernel; // the compiled module, or null if it cannot be loaded
  let loader; // the lane that has been asked for the kernel

  function openWorker() {
    const worker = createWorker();
    const lane = {
      index: lanes.length, up: false, runs: [], live: [],
      post: (message, transfer) => worker.postMessage(message, transfer),
      close: () => worker.terminate(),
    };
    worker.onmessage = ({ data }) => receive(lane, data);
    worker.onerror = (event) => {
      event.preventDefault?.();
      lose(lane);
    };
    worker.onmessageerror = () => lose(lane);
    lanes.push(lane);
  }

  // The same code on this thread, in short slices.
  function openLocal() {
    const lane = { index: -1, up: true, runs: [], live: [], close() {} };
    const runner = loadRunner().then(({ createTaskRunner }) => createTaskRunner((message) => {
      queueMicrotask(() => receive(lane, message));
    }));
    lane.post = (message) => runner.then((run) => run(message), (error) => {
      if (message.id) receive(lane, { id: message.id, error: String(error?.message ?? error), free: true });
    });
    lanes.push(lane);
    if (kernel) lane.post({ kernel });
    askForKernel();
  }

  // Creates workers until there are so many. Some embedded browsers disallow them. A worker that
  // is not up after some ms is given up, because the parts of a picture wait for each other.
  function open(number, ms) {
    try {
      while (lanes.length < number) openWorker();
    } catch {
      complete = true;
    }
    if (!lanes.length) openLocal();
    complete ||= lanes.length === size;
    if (complete) count = lanes.length;
    const timer = setTimeout(() => {
      for (const lane of [...lanes]) if (!lane.up) lose(lane);
    }, ms);
    timer.unref?.();
  }

  // One lane fetches and compiles the kernel for all of them. Nobody waits for it, because the
  // JavaScript loops draw the same pictures.
  function askForKernel() {
    if (kernel !== undefined || lanes.includes(loader)) return;
    loader = lanes.find(({ up }) => up);
    loader?.post({ loadKernel: true });
  }

  // `module` is null when there is no kernel.
  function shareKernel(from, module) {
    kernel = module;
    if (kernel) for (const lane of lanes) if (lane !== from) lane.post({ kernel });
  }

  function lose(lane) {
    if (!lanes.includes(lane)) return;
    lanes.splice(lanes.indexOf(lane), 1);
    lane.close();
    // When the first worker does not start, the others will not either.
    complete = true;
    if (!lanes.length) openLocal();
    count = lanes.length;
    askForKernel();
    onLost(lane);
  }

  function receive(lane, message) {
    if (!lanes.includes(lane)) return;
    if (!lane.up) {
      lane.up = true;
      askForKernel();
      if (!complete) open(size, longestStart);
      onReady();
    }
    if (message.kernel !== undefined) shareKernel(lane, message.kernel);
    else onMessage(lane, message);
  }

  return {
    // The lanes there are. The list stays the same while they come and go.
    list: lanes,
    get count() {
      return count;
    },
    get complete() {
      return complete;
    },
    // Has to be called before the first task.
    open() {
      if (!lanes.length) open(1, longestFirstStart);
    },
  };
}
