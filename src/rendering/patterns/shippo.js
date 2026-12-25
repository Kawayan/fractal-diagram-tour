// Interlocking circles in cloisonné: gold wires on enamel. Every circle holds four petals around a
// star. Through the stars, which are of dark glass, one sees the circles of the next finer grid, and
// the petals open along their ribs to show them while they grow.
export const shippoSource = /* glsl */ `
const int MAIN = 2;

// Circles of radius 1/2 stand on the corners and the middles of the tiles.
bool isCenter(vec2 place) {
  vec2 corner = abs(fract(place + 0.25) - 0.25), middle = abs(fract(place + 0.75) - 0.25);
  return max(corner.x, corner.y) < 0.05 || max(middle.x, middle.y) < 0.05;
}

// Light on a round wire, given the way across it from -1 to 1 and its direction. Two circles touch at
// the borders of a tile; there the light changes within a pixel.
vec3 gold(float across, vec2 d, float r, float far, float px) {
  float border = saturate((0.5 - max(abs(d.x), abs(d.y))) / px);
  return tone(0.82 - 0.2 * far + 0.16 * border * across * dot(d, LAMP) / r, 0.0);
}

// Enamel is darker along the wires, most of all on the side away from the lamp.
float hollow(float dist, float across, vec2 d, float r) {
  return 1.0 - 0.5 * exp(-dist / 0.03) * (0.6 - 0.4 * across * dot(d, LAMP) / r);
}

vec3 paint(vec2 screen) {
  vec3 wires = vec3(0.0), enamel = vec3(0.0);
  float bare = 1.0, hidden = 1.0; // What the wires and the enamel drawn so far leave free.
  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase;
    if (t > 2.4) break;
    float height = tilesPerScreen(MAIN + k);
    float px = height * pixelSize(), far = smoothstep(0.0, 1.0, t);
    vec2 p = placeOf(screen, MAIN + k);
    vec2 a = p - floor(p + 0.5), b = p - floor(p) - 0.5;
    float ra = max(length(a), 1e-4), rb = max(length(b), 1e-4), sa = ra - 0.5, sb = rb - 0.5;

    float reach = 0.0021 * height * (1.0 - 0.6 * far) * (1.0 - smoothstep(0.4, 1.0, -t));
    float acrossA = clamp(sa / max(reach, 1e-5), -1.0, 1.0), acrossB = clamp(sb / max(reach, 1e-5), -1.0, 1.0);
    float strength = (1.0 - 0.6 * far) * (1.0 - smoothstep(1.0, 2.4, t));
    float wireA = stroke(abs(sa), reach, px) * strength, wireB = stroke(abs(sb), reach, px) * strength;
    wires += bare * (wireA * gold(acrossA, a, ra, far, px) + (1.0 - wireA) * wireB * gold(acrossB, b, rb, far, px));
    bare *= (1.0 - wireA) * (1.0 - wireB);

    if (hidden > 0.004) {
      float petal = inside(max(sa, sb), px), hole = 1.0 - far;
      float shade = (1.0 - 0.5 * far) * hollow(max(0.0, abs(sa) - reach), acrossA, a, ra) * hollow(max(0.0, abs(sb) - reach), acrossB, b, rb);
      vec3 paintHere = (1.0 - petal) * (1.0 - hole) * tone(0.14 * shade, 1.0);
      if (petal > 0.0) {
        // A lens with the tips of the petal and a width that grows from its rib to its whole breadth.
        vec2 tip = b - a, rest = 0.5 * (a + b); // The petal lies across tip, from its middle.
        float along = 1.4142136 * abs(rest.x * tip.y - rest.y * tip.x), across = 1.4142136 * abs(dot(rest, tip));
        float opened = smoothstep(0.0, 1.0, -t), w = 0.2071068 * opened;
        float lens = 2.0 * (w * (along * along + across * across - 0.125) + across * (0.125 - w * w));
        lens /= length(vec2(2.0 * w * along, 2.0 * w * across + 0.125 - w * w)) + 0.125 + w * w;
        float open = inside(lens - opened * px, px) * smoothstep(0.0, 0.05, -t);
        float frame = petal * stroke(abs(lens), 0.5 * reach, px) * smoothstep(0.0, 0.05, -t);
        wires += bare * hidden * frame * tone(0.78, 0.0);
        bare *= 1.0 - hidden * frame;

        bool bright = isCenter(placeOf(screen, MAIN + k - 1) - 0.5 * a);
        bool queen = bright && isCenter(placeOf(screen, MAIN + k - 2) - 0.25 * a);
        float cushion = min(1.0, max(0.0, sa * sb) / 0.0214);
        vec2 slope = (sb * a / ra + sa * b / rb) / 0.2;
        float side = tip.x * tip.y > 0.0 ? 0.0 : 1.0; // Petals that cross differ in hue and light.
        float facing = -dot(slope, LAMP), aside = dot(slope, vec2(LAMP.y, -LAMP.x));
        float glint = exp(-((facing - 0.42) * (facing - 0.42) + 0.6 * aside * aside) / 0.012);
        float light = (queen ? 0.50 : bright ? 0.37 : 0.26) - 0.07 * side + 0.22 * cushion + 0.24 * facing + 0.30 * glint;
        paintHere += petal * (1.0 - open) * tone(light * shade, side);
        hole = mix(hole, open, petal);
      }
      enamel += hidden * paintHere;
      hidden *= hole;
    }
  }
  return (wires + bare * enamel) * lampOf(screen);
}
`;
