// The sine by a polynomial, exact to 5e-9 for the small angles of the orbit maps. It takes a
// third of the time of Math.sin in loops that follow many orbits side by side, because it is
// inlined and has no branches.
const c3 = -0.16666656731003410, c5 = 0.0083330103188785764, c7 = -0.00019806201572391565, c9 = 0.0000025992773547825463;

const quarterTurn = Math.PI / 2;

export function fastSine(angle) {
  const half = Math.floor(angle / Math.PI + 0.5);
  const rest = angle - half * Math.PI, square = rest * rest;
  const value = rest * (1 + square * (c3 + square * (c5 + square * (c7 + square * c9))));
  // Every other half turn has the opposite sign.
  const pairs = half * 0.5;
  return value - 4 * value * (pairs - Math.floor(pairs));
}

export const fastCosine = (angle) => fastSine(angle + quarterTurn);

// Logarithms and powers from the bits of a number: its exponent, and its leading digits as
// an index of a table.
const single = new Float32Array(1), singleBits = new Int32Array(single.buffer);
const digits = 4096, digitShift = 11;
const digitLogs = Float64Array.from({ length: digits }, (_, index) => Math.log(1 + (index + 0.5) / digits));

// The natural logarithm of a positive number, exact to 1.3e-4 and four times as fast as Math.log.
export function fastLog(value) {
  single[0] = value;
  const bits = singleBits[0];
  return ((bits >> 23) - 127) * Math.LN2 + digitLogs[bits >> digitShift & digits - 1];
}

// Returns a function for the powers of positive numbers with one exponent, exact to 1.3e-4
// times the exponent.
export function fastPower(exponent) {
  const wholes = Float64Array.from({ length: 255 }, (_, index) => 2 ** ((index - 127) * exponent));
  const parts = Float64Array.from({ length: digits }, (_, index) => (1 + (index + 0.5) / digits) ** exponent);
  return (value) => {
    single[0] = value;
    const bits = singleBits[0];
    return wholes[bits >> 23] * parts[bits >> digitShift & digits - 1];
  };
}
