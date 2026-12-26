// Labyrinths with walls that stand in square wells, seen from above. A well lies on every point of a
// square lattice, and new ones open in the pavement between them. Inside its rim square walls follow
// each other without end, four per octave; they rise out of the light in the middle and pass under the
// rim. Every wall has one gate and every corridor one barrier, so that there is exactly one way from
// each place to each other. A thread of light marks the way to the middle.
export const labyrinthSource = /* glsl */ `
const int MAIN = 0;
const float SPAN = 0.46; // From the middle to the rim of a large well, in sides of the screen.
const float RIM = 0.95; // Inner edge of a rim whose outer edge is 1.
const float RINGS = 4.0; // Walls per octave.
const float NEXT = 0.84089642; // Outer edge of the next wall if that of the last is 1.
const float TOP = 0.036; // Width of a wall
const float FACE = 0.040; // and of its inner side, which the perspective shows.
const float MIDDLE = 0.5 * (NEXT + 1.0 - TOP - FACE); // Middle of the floor between two walls.
const float GATE = -0.30; // Place of the gates, from the middle of a side.
const float BARRIER = -0.46; // Place of the barriers. They close the long way to the next gate.
const float STUBS = 0.31; // Distance between the stubs in the blind part of a corridor.
const float BAND = 0.021; // Width of an inlaid band, in sides of the screen.

// Which of the four sides of a square a place lies on, and how far along it, turning to the left.
vec2 sideOf(vec2 c) {
  if (abs(c.x) > abs(c.y)) return c.x > 0.0 ? vec2(0.0, c.y) : vec2(2.0, -c.y);
  return c.y > 0.0 ? vec2(1.0, -c.x) : vec2(3.0, c.x);
}

// Distance to the opening of the gate in a wall with radius 1, for places on the wall.
float gateOf(float wall, vec2 place) {
  return mod(wall, 4.0) == place.x ? abs(place.y - GATE) - 0.052 : 1.0;
}

// The wall that a place lies on or inside of. The walls of a well count inward from the one at scale.
float wallOf(float m, float scale) {
  return floor(-RINGS * log2(m / scale));
}

// Distances to the top of the nearest wall and to its top and inner side together.
vec2 wallsAt(vec2 c, float scale) {
  float m = max(max(abs(c.x), abs(c.y)), 1e-6), wall = wallOf(m, scale), outer = scale * exp2(-wall / RINGS), x = m / outer;
  vec2 place = sideOf(c) / vec2(1.0, outer);
  float gate = gateOf(wall, place), beyond = max(x - NEXT, -NEXT * gateOf(wall + 1.0, place / vec2(1.0, NEXT)));
  float barrier = mod(wall, 4.0) == place.x ? place.y - BARRIER : 1.0, shown = 0.5 * FACE * abs(BARRIER);
  float top = min(min(max(abs(x - 1.0 + 0.5 * TOP) - 0.5 * TOP, -gate), max(abs(barrier), x - 1.0 + TOP) - 0.5 * TOP), beyond);
  // Stubs that reach into the blind part of a corridor from both walls by turns.
  if (mod(place.x - wall, 4.0) > 1.5) {
    float count = clamp(floor(place.y / STUBS + 0.5), -2.0, 2.0);
    float stretch = mod(count, 2.0) == 0.0 ? max(0.893 - x, x - 1.0 + 0.5 * TOP) : x - 0.888;
    top = min(top, max(abs(place.y - count * STUBS) - 0.5 * TOP, stretch));
  }
  float side = min(max(1.0 - TOP - FACE - x, -gate), max(abs(barrier - shown) - 0.5 * TOP - shown, x - 1.0 + TOP));
  return vec2(top, min(top, side)) * outer;
}

// Distance to the way through the walls: from every gate a quarter turn to the left to the next one.
float threadAt(vec2 c, float m, float scale) {
  float wall = wallOf(m, scale), outer = scale * exp2(-wall / RINGS);
  vec2 place = sideOf(c) / vec2(1.0, outer);
  float turn = mod(place.x - wall, 4.0), across = m / outer - MIDDLE, next = place.y - NEXT * GATE;
  float around = turn == 0.0 ? max(0.0, GATE - place.y) : turn == 1.0 ? max(0.0, next) : 1.0;
  float dist = length(vec2(around, across));
  if (turn == 0.0) dist = min(dist, length(vec2(place.y - GATE, min(0.0, across))));
  if (turn == 1.0) dist = min(dist, length(vec2(next, max(0.0, across))));
  return dist * outer;
}

vec3 paint(vec2 screen) {
  float px = pixelSize();
  vec3 color = vec3(0.0);
  float keep = 1.0, open = 1.0, wall = 1.0; // Distance to the nearest well.
  for (int k = 0; k < 3; k++) {
    float t = float(k) - uPhase;
    float height = tilesPerScreen(MAIN + k);
    vec2 p = placeOf(screen, MAIN + k), off = p - floor(p + 0.5);
    // The wells on the points of the coarser lattice have been drawn there.
    vec2 coarse = fract(placeOf(screen, MAIN + k - 1) - 0.5 * off + 0.25);
    if (k > 0 && coarse.x < 0.5 && coarse.y < 0.5) continue;
    vec2 c = off / height, q = abs(c);
    // A new well grows with the corridor it lies in.
    float corridor = exp2(1.0 - t) - 2.0 * SPAN;
    float size = t <= 0.0 ? SPAN : t <= 1.0 ? 0.5 * corridor - mix(0.01, 0.08, exp2(1.0 - t) - 1.0) : 0.03 * max(0.0, 2.0 - t);
    float m = max(max(q.x, q.y), 1e-6), body = inside(m - size, px) * smoothstep(0.0, 0.03, size);
    wall = min(wall, mix(1.0, m - size, smoothstep(0.0, 0.01, size)));
    open = min(open, mix(1.0, smoothstep(-0.02, 0.04, m - size), min(1.0, size / 0.05)));
    if (body <= 0.0) continue;

    // Light changes within a pixel from one side to the next.
    vec2 facing = q.x > q.y ? vec2(c.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, c.y < 0.0 ? -1.0 : 1.0);
    float lit = -saturate(abs(q.x - q.y) / px) * dot(facing, LAMP);
    float reach = 0.0014 * (0.4 + 0.6 * size / SPAN), rim = RIM * size, scale = SPAN * exp2(-t);
    float light = 0.66, side = 0.0, gold = 0.90, edges = 0.0, glow = 0.0;
    if (m < rim) {
      vec2 walls = wallsAt(c, scale);
      float top = inside(walls.x, px), solid = inside(walls.y, px), depth = m / size, fine = reach * (0.3 + 0.7 * depth);

      // The floor is paved with stones. The rim and the walls throw shadows on it, away from the lamp.
      float outer = scale * exp2(-wallOf(m, scale) / RINGS), stone = 9.0 * sideOf(c).y / outer;
      float joint = min(abs(stone - floor(stone + 0.5)) / 9.0 * outer, abs(m - MIDDLE * outer));
      vec2 toLamp = c + 0.055 * m * LAMP;
      float cover = min(wallsAt(toLamp, scale).x, rim - max(abs(toLamp.x), abs(toLamp.y)));
      float bright = smoothstep(-0.006, 0.010, cover / m) * smoothstep(0.0, 0.05, 1.0 - m / rim);
      light = mix(0.10, 0.33 - 0.10 * stroke(joint, 0.6 * fine, px), bright);
      light = mix(light, 0.37 + 0.27 * lit, solid);
      light = mix(light, 0.62 + 0.06 * lit, top);
      side = 1.0 - solid;
      edges = max(stroke(abs(walls.x), max(fine, 0.5 * px), px), 0.6 * stroke(abs(walls.y), 0.6 * fine, px));
      float thread = threadAt(c, m, scale);
      glow = (1.0 - solid) * (0.9 * stroke(thread, 1.6 * fine, px) + 0.35 * exp(-thread / (0.012 * m)));

      // It gets darker toward the middle, but there is a light in it. Walls too small to see become one tone.
      float dark = 0.45 + 0.55 * smoothstep(0.0, 1.0, depth), clear = smoothstep(10.0, 30.0, m / px);
      float lamp = 0.75 * exp(-depth * depth / 0.004);
      light = mix(0.40, light, clear) * dark + lamp;
      side = mix(0.3, side, clear);
      gold = mix(0.40 * dark, 0.30 + 0.58 * dark, clear) + lamp;
      glow *= clear;
    }
    float border = max(stroke(size - m, reach, px), stroke(abs(m - rim), max(reach, 0.5 * px), px));
    vec3 here = mix(mix(tone(light, side), tone(gold, 0.0), edges), tone(0.96, 0.0), min(1.0, glow));
    color += keep * body * mix(here, tone(0.90, 0.0), border);
    keep *= 1.0 - body;
    if (keep < 0.004) break;
  }

  float band = wall / BAND, border = abs(band - floor(band + 0.5)) * BAND;
  float raised = mix(0.5, mod(floor(band), 2.0), saturate(2.0 * border / px));
  vec3 ground = mix(tone((0.22 + 0.16 * raised) * (0.35 + 0.65 * open), 1.0), tone(0.62, 0.0), 0.55 * stroke(border, 0.0007, px));
  return (color + keep * ground) * lampOf(screen);
}
`;
