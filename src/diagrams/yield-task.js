// Lets other work run between slices without the 4 ms clamp of nested timers.
// Node has setImmediate, and an open MessageChannel there would keep the process alive.
let yieldChannel;
const yieldQueue = [];
export function yieldTask() {
  if (typeof setImmediate === 'function') return new Promise((resolve) => setImmediate(resolve));
  if (!yieldChannel) {
    yieldChannel = new MessageChannel();
    yieldChannel.port1.onmessage = () => yieldQueue.shift()?.();
  }
  return new Promise((resolve) => {
    yieldQueue.push(resolve);
    yieldChannel.port2.postMessage(0);
  });
}

// Returns pause(): after `budget` ms of work it yields once and reports whether the
// caller is still current, so long loops can stop as soon as their result is stale.
export function timeSlicer(isCurrent, budget = 12) {
  let start = performance.now();
  return async () => {
    if (performance.now() - start <= budget) return true;
    await yieldTask();
    start = performance.now();
    return isCurrent();
  };
}
