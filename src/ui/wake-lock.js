let wanted = false;
let lock;

// Keeps the screen on, for example while the grand tour runs, where the browser can.
export async function keepAwake(value) {
  wanted = value;
  if (!wanted) {
    lock?.release();
    lock = undefined;
  } else if (!lock && document.visibilityState === 'visible') {
    try {
      const next = await navigator.wakeLock?.request('screen');
      if (!next) return;
      next.addEventListener('release', () => {
        if (lock === next) lock = undefined;
      });
      if (wanted && !lock) lock = next;
      else next.release();
    } catch {
      // The battery may be low, or the page not allowed to; the tour runs all the same.
    }
  }
}

// The browser lets go of the lock when the tab is hidden.
document.addEventListener('visibilitychange', () => {
  if (wanted) keepAwake(true);
});
