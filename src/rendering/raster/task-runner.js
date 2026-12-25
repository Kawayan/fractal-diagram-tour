import { measureRasterJob } from '../../diagrams/dla.js';
import { computations } from './computations.js';
import { loadKernel } from './kernel.js';
import { renderRaster } from './render-raster.js';

// Collects the sums of the other parts of a picture in part 0, or passes them on to it.
// See render-raster.js for how a renderer uses this.
function createGather(ports, part, onStop) {
  if (part) {
    const [port] = ports;
    return {
      send: (buffer) => port.postMessage(buffer, [buffer]),
      receive: async () => [],
      close() {
        // A part that ends early must not keep the others waiting.
        port.postMessage(null);
        port.close();
      },
    };
  }
  const queues = ports.map(() => []);
  let ready = () => {};
  let stopped = false;
  onStop(() => {
    stopped = true;
    ready();
  });
  ports.forEach((port, index) => {
    port.onmessage = ({ data }) => {
      queues[index].push(data);
      ready();
    };
  });
  return {
    send() {},
    async receive() {
      while (!stopped && queues.some((queue) => !queue.length)) await new Promise((resolve) => { ready = resolve; });
      if (stopped) return;
      return queues.map((queue) => queue[0] ? queue.shift() : null).filter(Boolean);
    },
    close() {
      for (const port of ports) port.close();
    },
  };
}

// Carries out the tasks of the pool, in a worker or, where workers are not allowed, on the
// main thread. Tasks run one after the other in the order in which they arrive and are never
// interleaved, so a renderer may keep what it has prepared until its next job.
//
// Messages to receive():
//   { id, job, ports }     renders a job; the ports lead to the other parts of its picture
//   { id, compute, args }  calls one of the functions in computations.js
//   { stop: id }           drops a task, or ends it at its next pause
//   { loadKernel: true }   fetches and compiles the kernel and passes it back
//   { kernel }             uses a compiled kernel
// Messages through post(message, transfer):
//   { ready: true }        tasks are being carried out
//   { kernel }             the compiled kernel, or null without one
//   { id, pixels, share }  a picture that will still improve; share tells how much is done
//   { id, pixels, final, time }  the finished picture, and the ms it took
//   { id, measures } or { id, result } or { id, error }
// The last message about a task has `free` set.
export function createTaskRunner(post, renderJob = renderRaster) {
  const tasks = [];
  let running;
  let kernel;

  async function useKernel(module) {
    kernel = (await WebAssembly.instantiate(module)).exports;
  }

  async function passKernel() {
    try {
      const module = await loadKernel();
      await useKernel(module);
      post({ kernel: module });
    } catch {
      // The JavaScript loops draw the same pictures, only slower.
      post({ kernel: null });
    }
  }

  async function render(task) {
    const { id, job, ports = [] } = task;
    const isCurrent = () => !task.stopped;
    const gather = createGather(ports, job.part, (stop) => { task.onStop = stop; });
    try {
      const start = performance.now();
      const pixels = await renderJob(job, isCurrent, {
        kernel,
        onKernelError() {
          kernel = undefined;
        },
        emit(picture, share) {
          if (isCurrent()) post({ id, pixels: picture, share }, [picture]);
        },
        gather,
      });
      if (!pixels || !isCurrent()) return;
      const measured = job.name === 'dla';
      post({ id, pixels, final: true, time: performance.now() - start, free: !measured }, [pixels]);
      if (!measured) return true;
      const measures = await measureRasterJob(job, isCurrent);
      if (measures && isCurrent()) post({ id, measures });
    } finally {
      gather.close();
    }
  }

  async function run(task) {
    let freed = false;
    try {
      if (task.stopped) return;
      if (task.job) {
        freed = await render(task);
      } else {
        const result = await computations[task.compute](...task.args);
        if (!task.stopped) post({ id: task.id, result });
      }
    } catch (error) {
      console.error(error);
      if (!task.stopped) post({ id: task.id, error: String(error?.message ?? error) });
    } finally {
      if (!freed) post({ id: task.id, free: true });
    }
  }

  async function work() {
    if (running) return;
    while ((running = tasks.shift())) await run(running);
  }

  return function receive(message) {
    if (message.loadKernel) {
      passKernel();
    } else if (message.kernel) {
      useKernel(message.kernel).catch(() => {});
    } else if (message.stop) {
      const task = running?.id === message.stop ? running : tasks.find(({ id }) => id === message.stop);
      if (!task) return;
      task.stopped = true;
      task.onStop?.();
    } else {
      tasks.push(message);
      work();
    }
  };
}
