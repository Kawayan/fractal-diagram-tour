// Rises from 0 at t = 0 to 1 at t = 1 and is level at both ends.
export const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
