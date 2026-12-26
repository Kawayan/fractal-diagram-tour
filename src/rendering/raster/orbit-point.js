// How the orbit of a point of the plane ends. The samplers of the complex maps return one of
// these fates and describe the point in `point`:
//   outside, settled…   the orbit escapes, or settles at the first, second, … attracting point.
//                       point[0] is the number of steps this takes, as a continuous function
//                       of the point that grows without limit toward the boundary of the set.
//                       (point[1], point[2]) points away from the boundary, and one over its
//                       length estimates the distance to it. For chaotic maps, point[3] tells
//                       from 0 to 1 how much an escape looks like chance: the count is that
//                       of the step from which on it can no longer be foreseen.
//   inside              the orbit follows an attracting cycle of the set. point[0] is the
//                       modulus of the multiplier of that cycle, 0 at the center of a
//                       component of the set and 1 on its boundary, and point[1], point[2]
//                       the gradient of its logarithm.
//   lost                the orbit is still on its way at the iteration limit, mostly because it
//                       is chaotic. point[0] is the mean of its squared distances from 0, on
//                       a scale from 0 to about 1.
export const inside = 0;
export const lost = 1;
export const outside = 2;
export const settled = 3;

// Steps after which an orbit is given up. The deeper a view, the more steps it takes to
// tell its pixels apart: `step` is the distance between two of them.
export const iterationLimit = (step) => Math.max(300, Math.round(-460 - 120 * Math.log2(step)));

// Where each step doubles a potential that is 0 on the boundary of a basin and infinite at
// the attracting point, the distance to the boundary is about sinh(p) / |∇p| for the
// potential p at the start. Returns that distance times |∇q|, given the potential q after
// `steps` steps.
export function basinReach(potential, steps) {
  const start = potential * 2 ** -steps;
  return start > 0.01 ? Math.sinh(Math.min(start, 40)) * 2 ** steps : potential;
}

// Describes the escape of an orbit whose derivatives are complex numbers, after i steps, at the
// point x + iy far away, where each step raises it to the power `degree` or nearly so.
export function describeEscape(point, i, degree, x, y, dx, dy) {
  const size = x * x + y * y, logarithm = Math.log(size) / 2, factor = 1 / (logarithm * size);
  point[0] = i + 1 - Math.log(logarithm / Math.LN2) / Math.log(degree);
  point[1] = factor * (x * dx + y * dy);
  point[2] = factor * (y * dx - x * dy);
  return outside;
}
