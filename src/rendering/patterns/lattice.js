// Asanoha and kikkō share a triangular lattice with unit spacing. Seven columns and four rows of its
// 1 × √3 cells fill a tile, with the rows stretched by 1% to close it.
export const latticeSource = /* glsl */ `
vec2 latticePoint(vec2 tile) {
  return vec2(7.0 * tile.x, 4.0 * ROOT3 * tile.y);
}

// From the nearest lattice point to a point.
vec2 latticeOffset(vec2 point) {
  vec2 cell = vec2(1.0, ROOT3);
  vec2 a = point - cell * floor(point / cell + 0.5);
  vec2 b = point - cell * (floor(point / cell) + 0.5);
  return dot(a, a) < dot(b, b) ? a : b;
}

bool onLattice(vec2 point) {
  vec2 d = latticeOffset(point);
  return dot(d, d) < 0.01;
}
`;
