// The orbit of z → z² + c in fixed point, rounded to doubles. The points of a deep picture
// follow it and compute only their distance to it.

export const powerOfTwo = (exponent) => exponent < -1074 ? 0 : 2 ** exponent;

// The leading digits of a fixed-point number as a double, and the exponent that belongs to them.
function splitFixed(value, precision) {
  const magnitude = value < 0n ? -value : value;
  const extra = Math.max(0, 4 * magnitude.toString(16).length - 60);
  return [Number(value >> BigInt(extra)), extra - precision];
}

function splitPoint(x, y, precision) {
  const [mx, ex] = splitFixed(x, precision), [my, ey] = splitFixed(y, precision);
  const exponent = Math.max(ex, ey);
  return [mx * powerOfTwo(ex - exponent), my * powerOfTwo(ey - exponent), exponent];
}

// Close to the small copies of the set, orbits come so near to 0 that a double would lose
// digits. Points below this size are also kept with an exponent of their own.
const smallest = 2 ** -400;

// Starts at a point in fixed point with `precision` binary digits. extend() computes the
// orbit up to a length; it ends where it leaves the circle of radius √bailout.
export function createOrbit(startX, startY, cx, cy, precision, bailout) {
  const shift = BigInt(precision), halfShift = shift - 1n;
  // Number() of a longer BigInt overflows, so digits far below `smallest` are dropped.
  const dropped = BigInt(Math.max(0, precision - 900)), unit = 2 ** -Math.min(precision, 900);
  let x = startX, y = startY;
  let nearest = Infinity;
  const orbit = {
    re: new Float64Array(1024),
    im: new Float64Array(1024),
    length: 0,
    escaped: false,
    // The points below `smallest` as [x, y, exponent], by index.
    small: new Map(),
    // The indices at which the orbit comes closer to 0 than ever before.
    records: [],
    // Returns false once pause() says that the picture is no longer wanted.
    async extend(length, pause) {
      if (orbit.escaped || orbit.length >= length) return true;
      if (orbit.re.length < length) {
        for (const part of ['re', 'im']) {
          const longer = new Float64Array(Math.max(length, 2 * orbit[part].length));
          longer.set(orbit[part]);
          orbit[part] = longer;
        }
      }
      const { re, im } = orbit;
      for (let index = orbit.length; index < length;) {
        const zx = Number(dropped ? x >> dropped : x) * unit, zy = Number(dropped ? y >> dropped : y) * unit;
        const size = Math.abs(zx) + Math.abs(zy);
        re[index] = zx;
        im[index] = zy;
        if (index && size < nearest) {
          nearest = size;
          orbit.records.push(index);
        }
        if (size < smallest && (x || y)) orbit.small.set(index, splitPoint(x, y, precision));
        orbit.length = ++index;
        if (zx * zx + zy * zy > bailout) {
          orbit.escaped = true;
          break;
        }
        const next = ((x + y) * (x - y) >> shift) + cx;
        y = (x * y >> halfShift) + cy;
        x = next;
        if ((index & 127) === 0 && !(await pause())) return false;
      }
      return true;
    },
  };
  return orbit;
}
