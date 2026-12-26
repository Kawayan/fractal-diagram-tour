// Möbius maps, and the circles they move.

// Complex numbers are [re, im] pairs; a Möbius map is [a, b, c, d] for (az + b) / (cz + d).
export const add = ([a, b], [c, d]) => [a + c, b + d];
export const sub = ([a, b], [c, d]) => [a - c, b - d];
export const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
export const div = ([a, b], [c, d]) => {
  const norm = c * c + d * d;
  return [(a * c + b * d) / norm, (b * c - a * d) / norm];
};
export const scale = ([a, b], s) => [a * s, b * s];
export const sqrt = ([a, b]) => {
  const radius = Math.hypot(a, b);
  const re = Math.sqrt((radius + a) / 2);
  const im = Math.sqrt(Math.max(0, (radius - a) / 2));
  return [re, b < 0 ? -im : im];
};
export const abs = ([a, b]) => Math.hypot(a, b);

export const identity = [[1, 0], [0, 0], [0, 0], [1, 0]];

export function compose([a1, b1, c1, d1], [a2, b2, c2, d2]) {
  return [add(mul(a1, a2), mul(b1, c2)), add(mul(a1, b2), mul(b1, d2)),
    add(mul(c1, a2), mul(d1, c2)), add(mul(c1, b2), mul(d1, d2))];
}

export function inverse([a, b, c, d]) {
  return [d, scale(b, -1), scale(c, -1), a];
}

export function applyMobius([a, b, c, d], z) {
  return div(add(mul(a, z), b), add(mul(c, z), d));
}

// The fixed point that attracts nearby points; both coincide for a parabolic map.
export function attractingFixedPoint([a, b, c, d]) {
  if (abs(c) < 1e-14) return [Infinity, Infinity];
  const square = add(mul(sub(a, d), sub(a, d)), scale(mul(b, c), 4));
  // Rounding errors would keep the two points of a parabolic map a little apart.
  const root = abs(square) < 1e-12 ? [0, 0] : sqrt(square);
  const candidates = [div(add(sub(a, d), root), scale(c, 2)), div(sub(sub(a, d), root), scale(c, 2))];
  // The derivative at a fixed point z is 1 / (cz + d)^2, so the attractor has |cz + d| > 1.
  const strength = (z) => abs(add(mul(c, z), d));
  return strength(candidates[0]) >= strength(candidates[1]) ? candidates[0] : candidates[1];
}

// A circle is [k, X, Y, K]: its curvature, its center times the curvature, and
// (x² + y² − r²) / r, so that X² + Y² − kK = 1. A disk that holds the point at infinity
// has a negative curvature.
export function circleThrough(p, q, r) {
  const [ax, ay] = sub(q, p), [bx, by] = sub(r, p), cross = 2 * (ax * by - ay * bx);
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by;
  const x = p[0] + (by * a2 - ay * b2) / cross, y = p[1] + (ax * b2 - bx * a2) / cross;
  const radius = Math.hypot(x - p[0], y - p[1]);
  return [1 / radius, x / radius, y / radius, (x * x + y * y - radius * radius) / radius];
}

// Writes the image of a circle under a Möbius map of determinant 1, given as the real and
// imaginary parts of its entries.
export function moveDisk(map, circle, image) {
  const ar = map[0], ai = map[1], br = map[2], bi = map[3], cr = map[4], ci = map[5], dr = map[6], di = map[7];
  const k = circle[0], x = circle[1], y = circle[2], K = circle[3];
  // Products of an entry with the conjugate of another.
  const dbr = dr * br + di * bi, dbi = dr * bi - di * br, dar = dr * ar + di * ai, dai = dr * ai - di * ar;
  const cbr = cr * br + ci * bi, cbi = cr * bi - ci * br, car = cr * ar + ci * ai, cai = cr * ai - ci * ar;
  const dcr = dr * cr + di * ci, dci = dr * ci - di * cr, bar = br * ar + bi * ai, bai = br * ai - bi * ar;
  image[0] = k * (dr * dr + di * di) + 2 * (dcr * x - dci * y) + K * (cr * cr + ci * ci);
  image[1] = k * dbr + dar * x - dai * y + cbr * x + cbi * y + K * car;
  image[2] = k * dbi + dar * y + dai * x + cbi * x - cbr * y + K * cai;
  image[3] = k * (br * br + bi * bi) + 2 * (bar * x - bai * y) + K * (ar * ar + ai * ai);
  return image;
}

export const moveCircle = (map, circle) => moveDisk(map.flat(), circle, []);

// How two disks lie to each other: −1 if they touch from outside, less if they are apart.
export const closeness = ([k, x, y, K], [l, u, v, L]) => x * u + y * v - (k * L + K * l) / 2;
