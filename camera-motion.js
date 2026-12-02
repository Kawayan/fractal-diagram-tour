export const smoothMotion = (value) => value * value * (3 - 2 * value);

function log2Magnitude(value) {
  const magnitude = value < 0n ? -value : value;
  if (magnitude === 0n) return -Infinity;
  const extra = Math.max(0, magnitude.toString(2).length - 53);
  return extra + Math.log2(Number(magnitude >> BigInt(extra)));
}

// The target coordinates are in the unzoomed view. Zoom is log2 of the magnification.
// Plan a camera move that first zooms out until both ends fit (or the
// zoom-out limit is reached), then pans, then zooms in. Coordinates are kept
// in fixed point at a common level so moves that start at deep zoom levels
// do not lose precision.
export function planTour(from, target, shortSpan, coordinateUnit) {
  const startZoom = Number(from.level) + from.phase;
  const targetLevel = BigInt(Math.floor(target.zoom));
  const work = (from.level > targetLevel ? from.level : targetLevel) + 32n;
  const toWork = (value, level) => value << (work - level);
  const startX = toWork(from.x, from.level);
  const startY = toWork(from.y, from.level);
  const deltaX = toWork(target.x, 0n) - startX;
  const deltaY = toWork(target.y, 0n) - startY;
  const distance = Math.max(log2Magnitude(deltaX), log2Magnitude(deltaY)) - Math.log2(Number(coordinateUnit)) - Number(work);
  // Above the zoom-out limit, both ends stay inside the shorter side of the
  // screen while panning.
  const fitZoom = Math.log2(0.4 * shortSpan) - distance;
  const middleZoom = Math.max(Math.min(-4, startZoom), Math.min(startZoom, target.zoom, fitZoom));
  const panScreens = 2 ** (distance + middleZoom) / shortSpan;
  const durations = [
    Math.min(2600, Math.max(0, startZoom - middleZoom) * 450),
    panScreens < 0.002 ? 0 : 700 + 900 * Math.min(1, panScreens / 0.4),
    Math.min(7000, Math.max(0, target.zoom - middleZoom) * 520),
  ];
  const scale = (delta, amount) => delta * BigInt(Math.round(amount * 2 ** 30)) >> 30n;

  function viewAt(x, y, zoom) {
    const whole = Math.floor(zoom);
    const level = BigInt(whole);
    return { x: x >> (work - level), y: y >> (work - level), level, phase: zoom - whole };
  }

  const duration = durations[0] + durations[1] + durations[2];
  return {
    duration,
    viewAt(elapsed) {
      if (elapsed >= duration) return viewAt(startX + deltaX, startY + deltaY, target.zoom);
      if (elapsed <= 0) return { ...from };
      let time = Math.max(0, elapsed);
      if (time < durations[0]) {
        return viewAt(startX, startY, startZoom + (middleZoom - startZoom) * smoothMotion(time / durations[0]));
      }
      time -= durations[0];
      if (time < durations[1]) {
        const amount = smoothMotion(time / durations[1]);
        return viewAt(startX + scale(deltaX, amount), startY + scale(deltaY, amount), middleZoom);
      }
      time -= durations[1];
      const amount = durations[2] ? smoothMotion(Math.min(1, time / durations[2])) : 1;
      return viewAt(startX + deltaX, startY + deltaY, middleZoom + (target.zoom - middleZoom) * amount);
    },
  };
}
