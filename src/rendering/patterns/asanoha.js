import { latticeSource } from './lattice.js';

// Hemp leaves folded from paper. Every edge of a triangular grid is the rib of a rhombic leaf. The six
// leaves around a point that the next coarser grid shares make a star; the others are the ground. A
// star opens from its heart and shows the leaves of the next finer grid.
export const asanohaSource = latticeSource + /* glsl */ `
const int MAIN = -1;

vec3 paint(vec2 screen) {
  vec3 wires = vec3(0.0), leaves = vec3(0.0);
  float bare = 1.0, hidden = 1.0; // What the wires and the leaves drawn so far leave free.
  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase;
    if (t > 2.4) break;
    float height = 7.0 * tilesPerScreen(MAIN + k);
    float px = height * pixelSize();
    vec2 d = latticeOffset(latticePoint(placeOf(screen, MAIN + k)));

    // The nearest of the six ribs that leave the nearest grid point, and the place on its leaf.
    vec2 quarter = vec2(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0);
    vec2 rib = quarter * (ROOT3 * abs(d.y) > abs(d.x) ? vec2(0.5, 0.5 * ROOT3) : vec2(1.0, 0.0));
    float u = dot(d, rib), side = rib.x * d.y - rib.y * d.x, v = abs(side);
    vec2 fold = vec2(-rib.y, rib.x) * (side < 0.0 ? -1.0 : 1.0);
    float outline = 0.5 * u - 0.5 * ROOT3 * v;

    float far = smoothstep(0.0, 1.0, t), opening = smoothstep(0.0, 0.05, -t);
    float reach = 0.0017 * height * (1.0 - 0.6 * far) * (1.0 - smoothstep(0.4, 1.0, -t));
    float strength = (1.0 - 0.65 * far) * (1.0 - smoothstep(1.0, 2.4, t));
    float gauge = 0.5 * (u + ROOT3 * v - (1.0 + 2.0 * px) * smoothstep(0.0, 1.0, -t));
    float hole = inside(gauge, px) * opening;

    // The wires cover the borders of the leaves. Where one should be thinner than a pixel it is darker instead.
    float border = hidden * (1.0 - hole) * stroke(outline, max(reach, 0.5 * px), px);
    wires += bare * border * tone(mix(0.25, 0.86 - 0.2 * far, strength * min(1.0, reach / (0.5 * px))), 0.0);
    bare *= 1.0 - border;
    float wire = max(stroke(outline, reach, px), stroke(v, 0.7 * reach, px)) * strength;
    wires += bare * wire * tone(0.86 - 0.2 * far, 0.0);
    bare *= 1.0 - wire;

    if (hidden > 0.004) {
      vec2 coarse = latticePoint(placeOf(screen, MAIN + k - 1)) - 0.5 * d, wide = latticePoint(placeOf(screen, MAIN + k - 2)) - 0.25 * d;
      bool here = onLattice(coarse), there = onLattice(coarse + 0.5 * rib);
      float star = here || there ? 1.0 : 0.0;
      float queen = onLattice(here ? wide : wide + 0.25 * rib) ? star : 0.0;
      float along = there ? 1.0 - u : u, lit = dot(fold, LAMP) * saturate(v / px);
      float light = mix(0.15 + 0.05 * lit, 0.40 + 0.17 * lit + 0.30 * along + 0.05 * queen, star);
      light *= 1.0 - 0.25 * exp(-min(outline, v) / 0.02);
      leaves += hidden * (1.0 - hole) * tone(light, 1.0 - queen);
      float frame = hidden * stroke(abs(gauge), 0.5 * reach, px) * opening;
      wires += bare * frame * tone(0.8, 0.0);
      bare *= 1.0 - frame;
      hidden *= hole;
    }
  }
  return (wires + bare * leaves) * lampOf(screen);
}
`;
