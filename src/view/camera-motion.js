import { shift, splitLevel } from './camera.js';

// The path of a camera between two views: it zooms out, pans and zooms in at the same time,
// so that the picture always seems to move at the same speed. After J. J. van Wijk and
// W. A. A. Nuij, "Smooth and efficient zooming and panning" (2003). The formulas are
// evaluated as logarithms, because deep views differ by factors far outside the range of
// numbers, and the center is computed from the nearer end, so that both ends are exact.

const curvature = 1.4; // How far a move zooms out; about the value people prefer.
const speed = 1.15; // Path lengths per second.
const longest = 9000; // ms

const log2 = Math.LN2;

function logMagnitude(value) {
  const magnitude = value < 0n ? -value : value;
  if (magnitude === 0n) return -Infinity;
  const extra = Math.max(0, magnitude.toString(16).length * 4 - 53);
  return extra * log2 + Math.log(Number(magnitude >> BigInt(extra)));
}

const logAdd = (a, b) => a === -Infinity ? b : b === -Infinity ? a
  : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)));
const logCosh = (x) => Math.abs(x) + Math.log1p(Math.exp(-2 * Math.abs(x))) - log2;
// Of a positive number.
const logSinh = (x) => x < 1e-3 ? Math.log(x) + x * x / 6 : x + Math.log1p(-Math.exp(-2 * x)) - log2;
// The arsinh of a number given by its sign and logarithm.
const arsinh = (sign, log) => sign * (log > 18 ? log + log2 : Math.asinh(Math.exp(log)));

// Multiplies by a factor given as a logarithm, with the precision of a double at any size.
function scaled(value, logFactor) {
  if (logFactor === -Infinity) return 0n;
  const exponent = Math.floor(logFactor / log2) - 52;
  return shift(value * BigInt(Math.round(Math.exp(logFactor - exponent * log2))), BigInt(exponent));
}

// Starts and stops gently, with a long even stretch between: a fifth of the time to speed
// up and a third to slow down.
function travelled(time) {
  const start = 0.2, stop = 0.33, top = 1 / (1 - (start + stop) / 2);
  // The integral of a speed that rises as a smoothstep.
  const ramp = (t) => t * t * t * (1 - t / 2);
  if (time < start) return top * start * ramp(time / start);
  if (time > 1 - stop) return 1 - top * stop * ramp((1 - time) / stop);
  return top * (start / 2 + time - start);
}

// Plans the way from a view to { x, y, level, zoom }: a point in fixed point, as in
// camera.js, and the zoom level to arrive at. `extent` is the shorter side of the view at
// zoom level 0 in world units, `unit` one world unit in fixed point.
export function planTour(from, target, extent, { unit, yScale = 1, minLevel }) {
  const startZoom = Number(from.level) + from.phase;
  const targetLevel = BigInt(Math.floor(target.zoom));
  const deepest = [from.level, targetLevel, target.level].reduce((a, b) => a > b ? a : b);
  const work = deepest + 32n;
  const startX = shift(from.x, work - from.level), startY = shift(from.y, work - from.level);
  const endX = shift(target.x, work - target.level), endY = shift(target.y, work - target.level);
  const deltaX = endX - startX, deltaY = endY - startY;

  // Logarithms of the distance and of the widths at both ends, in world units.
  const logUnit = Math.log(Number(unit)) + Number(work) * log2;
  const distance = logAdd(2 * logMagnitude(deltaX), 2 * (logMagnitude(deltaY) + Math.log(yScale))) / 2 - logUnit;
  const startWidth = Math.log(extent) - startZoom * log2, endWidth = Math.log(extent) - target.zoom * log2;
  const spread = 2 * Math.log(curvature) + distance;
  // Below a thousandth of the narrower view, the pan is too small to see as one.
  const panning = distance > Math.min(startWidth, endWidth) - 7;

  let startAngle = 0, endAngle = 0, length;
  if (panning) {
    // b₀ and b₁ of the paper: (w₁² − w₀² ± ρ⁴u²) / (2 w ρ² u), for both ends.
    const parameter = (width, plus) => {
      const positive = plus ? logAdd(2 * endWidth, 2 * spread) : 2 * endWidth;
      const negative = plus ? 2 * startWidth : logAdd(2 * startWidth, 2 * spread);
      const larger = Math.max(positive, negative);
      const difference = larger + Math.log(-Math.expm1(-Math.abs(positive - negative)));
      return arsinh(positive >= negative ? 1 : -1, difference - log2 - width - spread);
    };
    startAngle = -parameter(startWidth, true);
    endAngle = -parameter(endWidth, false);
    length = (endAngle - startAngle) / curvature;
  } else {
    length = Math.abs(endWidth - startWidth) / curvature;
  }
  const duration = Math.round(Math.min(longest, 1000 * length / speed));

  function widthAt(s) {
    if (!panning) return startWidth + (endWidth - startWidth) * (length ? s / length : 1);
    return startWidth + logCosh(startAngle) - logCosh(curvature * s + startAngle);
  }

  // The logarithm of the share of the way that lies between an end and the point at a
  // path length s from it.
  function share(s, width, angle) {
    if (!panning) {
      const zoomed = length ? s / length : 1;
      return Math.log(zoomed);
    }
    return logSinh(curvature * s) - (spread - width) - logCosh(curvature * s + angle);
  }

  function viewAt(x, y, zoom) {
    const [whole, phase] = splitLevel(zoom), level = BigInt(whole);
    return { x: shift(x, level - work), y: shift(y, level - work), level, phase };
  }

  return {
    duration,
    viewAt(elapsed) {
      if (elapsed >= duration) return viewAt(endX, endY, target.zoom);
      if (elapsed <= 0) return { ...from };
      const done = travelled(elapsed / duration), s = length * done;
      let zoom = (Math.log(extent) - widthAt(s)) / log2;
      if (minLevel !== undefined) zoom = Math.max(Number(minLevel), zoom);
      if (done < 0.5) {
        const part = share(s, startWidth, startAngle);
        return viewAt(startX + scaled(deltaX, part), startY + scaled(deltaY, part), zoom);
      }
      const part = share(length - s, endWidth, -endAngle);
      return viewAt(endX - scaled(deltaX, part), endY - scaled(deltaY, part), zoom);
    },
  };
}
