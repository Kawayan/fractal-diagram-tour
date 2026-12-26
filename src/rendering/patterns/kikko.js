import { latticeSource } from './lattice.js';

// The shell of a tortoise in gold wire: every plate is a hexagon with growth rings around a flower.
// Plates on the points of the coarser grids are of brighter enamel. A plate opens from its middle
// and shows those of the next finer grid.
export const kikkoSource = latticeSource + /* glsl */ `
const int MAIN = -1;
const float FLOWER = 0.075; // Radius in sides of the screen.

// Light and coverage of a flower with radius 1.
vec4 flower(vec2 d, float px, float side) {
  float r = max(length(d), 1e-4), turn = atan(d.x, d.y) / TURN;
  vec4 paint = vec4(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float x = 2.0 * fract(6.0 * turn + 0.5 + 0.5 * float(layer)) - 1.0, wide = abs(x);
    float size = layer == 0 ? 1.0 : 0.88;
    float edge = size * (1.0 - 0.40 * wide * wide), bend = size * 0.8 * wide * 12.0 / TURN;
    float dist = (r - edge) / sqrt(1.0 + bend * bend / (r * r));
    float line = stroke(abs(dist), 0.022, px), body = inside(dist, px);
    float vein = 0.5 + 0.5 * cos(5.0 * TURN * 0.5 * x);
    vec3 petal = tone(0.34 + 0.48 * r * r - 0.10 * vein * (1.0 - r) - 0.28 * float(layer), side);
    vec4 part = vec4(mix(petal * body, tone(0.88, 0.0), line), max(body, line));
    paint += (1.0 - paint.a) * vec4(part.rgb, part.a);
  }
  // Stamens around the heart.
  float ray = abs(fract(6.0 * turn) - 0.5) * TURN / 6.0 * r;
  float stamen = max(stroke(ray, 0.010, px) * inside(r - 0.42, px), inside(length(vec2(ray, r - 0.44)) - 0.045, px));
  stamen = max(stamen, inside(r - 0.15, px));
  paint.rgb = mix(paint.rgb, tone(0.92, 0.0), stamen);
  return paint;
}

// Whether the grid point that a place is off by d is also one of the next coarser grid, and of the one after that.
vec2 ranks(vec2 screen, int octave, vec2 d) {
  float first = onLattice(latticePoint(placeOf(screen, octave - 1)) - 0.5 * d) ? 1.0 : 0.0;
  float second = onLattice(latticePoint(placeOf(screen, octave - 2)) - 0.25 * d) ? 1.0 : 0.0;
  return vec2(first, first * second);
}

vec3 paint(vec2 screen) {
  vec3 front = vec3(0.0), plates = vec3(0.0);
  float bare = 1.0, hidden = 1.0; // What the wires and the plates drawn so far leave free.

  // Flowers lie on top. They stand on the points of the main grid and keep their size on the screen,
  // while new ones grow on the points that only the next finer grid has.
  for (int k = 0; k < 2; k++) {
    float height = 7.0 * tilesPerScreen(MAIN + k);
    vec2 d = latticeOffset(latticePoint(placeOf(screen, MAIN + k)));
    vec2 rank = ranks(screen, MAIN + k, d), next = ranks(screen, MAIN + k + 1, 2.0 * d);
    float size = FLOWER * height * (k == 0 ? 1.0 : (1.0 - rank.x) * smoothstep(0.0, 1.0, uPhase));
    float px = height * pixelSize();
    if (size > 0.001 && length(d) < 1.03 * size + px) {
      vec4 bloom = flower(d / size, px / size, mix(rank.y, next.y, k == 0 ? smoothstep(0.3, 0.7, uPhase) : 0.0));
      front += bare * bloom.rgb;
      bare *= 1.0 - bloom.a;
    }
  }

  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase;
    if (t > 2.4) break;
    float height = 7.0 * tilesPerScreen(MAIN + k);
    float px = height * pixelSize();
    vec2 d = latticeOffset(latticePoint(placeOf(screen, MAIN + k))), q = abs(d);
    vec2 facet = q.x > ROOT3 * q.y ? vec2(1.0, 0.0) : vec2(0.5, 0.5 * ROOT3);
    float h = dot(q, facet), rim = 0.5 - h;
    vec2 rank = ranks(screen, MAIN + k, d);

    float far = smoothstep(0.0, 1.0, t), opening = smoothstep(0.0, 0.05, -t), open = (0.5 + px) * smoothstep(0.0, 1.0, -t);
    float reach = 0.0024 * height * (1.0 - 0.6 * far) * (1.0 - smoothstep(0.4, 1.0, -t));
    float strength = (1.0 - 0.65 * far) * (1.0 - smoothstep(1.0, 2.4, t)), hole = inside(h - open, px) * opening;

    // The wires cover the borders of the plates. Where one should be thinner than a pixel it is darker instead.
    float border = hidden * (1.0 - hole) * stroke(rim, max(reach, 0.5 * px), px);
    front += bare * border * tone(mix(0.25, 0.86 - 0.2 * far, strength * min(1.0, reach / (0.5 * px))), 0.0);
    bare *= 1.0 - border;
    float wire = max(stroke(rim, reach, px), stroke(abs(rim - 0.055), 0.4 * reach, px) * (1.0 - smoothstep(0.1, 0.5, -t))) * strength;
    front += bare * wire * tone(0.86 - 0.2 * far, 0.0);
    bare *= 1.0 - wire;

    if (hidden > 0.004) {
      // The six facets and the growth rings of a plate meet within a pixel.
      facet *= vec2(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0);
      float lit = dot(facet, LAMP) * saturate(min(q.x, 0.5 * abs(q.x - ROOT3 * q.y)) / px);
      float ring = fract(h * 16.0), growth = (ring - 0.5) * saturate(min(ring, 1.0 - ring) / (16.0 * px));
      float light = mix(0.17, 0.44, rank.x) + (0.05 + 0.08 * rank.x) * lit + 0.05 * growth + 0.14 * rank.x * (h - 0.25);
      plates += hidden * (1.0 - hole) * tone(light, 1.0 - rank.y);
      float frame = hidden * stroke(abs(h - open), 0.5 * reach, px) * opening;
      front += bare * frame * tone(0.8, 0.0);
      bare *= 1.0 - frame;
      hidden *= hole;
    }
  }
  return (front + bare * plates) * lampOf(screen);
}
`;
