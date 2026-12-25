import { splitLevel } from './camera.js';
import { toViewFixedText } from './classic-view.js';

// The point and zoom level that a highlight of an exhibit shows. Its coordinates are
// numbers, functions of the options, or, for places deeper than numbers can tell, the
// decimal digits in `at`.
export function sightTarget({ x, y, at, zoom }, options, { toFixed }) {
  if (at) {
    const level = BigInt(splitLevel(zoom)[0]);
    return { x: toViewFixedText(at[0], level), y: toViewFixedText(at[1], level), level, zoom };
  }
  const value = (coordinate) => toFixed(typeof coordinate === 'function' ? coordinate(options) : coordinate);
  return { x: value(x), y: value(y), level: 0n, zoom };
}
