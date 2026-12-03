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
