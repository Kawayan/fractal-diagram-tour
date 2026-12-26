// Dahlias made of aurora light. A flower like a ball stands on every point of a square lattice. Its
// petals sit in rings, four per octave, that grow out of its heart without end and go down behind
// its horizon. Between the large flowers bloom those of the finer lattices, bright where there is room
// for a whole flower and in the shade where larger ones hide most of it.
export const bloomSource = /* glsl */ `
const int MAIN = 0;
const float RINGS = 4.0;
const float PETALS = 8.0;
const float NOTCH = 0.36; // Depth of the gap between two petals, as a part of the radius.
const float TIP = 0.22; // 0 for round petals, 1 for pointed ones.
const float SPAN = 0.44; // Radius of a large flower in sides of the screen.
const float SLACK = 0.184; // log2(0.5 / SPAN): small flowers fill their tiles.

// Radius of the flowers of a level.
float sizeOf(float t) {
  return SPAN * (t > 0.0 ? exp2(SLACK - t - SLACK * exp(-t / SLACK)) : 1.0);
}

// How much of its radius a flower has up to the larger one next to it, given the hearts of both.
float roomOf(vec2 heart, int k, vec2 other, int larger) {
  return min(1.0, (length(heart - other) - sizeOf(float(larger) - uPhase)) / sizeOf(float(k) - uPhase));
}

// The nearest point of the lattice of a level, on the screen.
vec2 nearestHeart(vec2 screen, int k) {
  vec2 p = placeOf(screen, MAIN + k);
  return screen - (p - floor(p + 0.5)) / tilesPerScreen(MAIN + k);
}

// Light on a flower, given its heart and level.
float lightOn(vec2 heart, int k) {
  if (k == 0) return 1.0;
  float room = 0.0, t = float(k) - uPhase;
  if (k < 3) room = roomOf(heart, k, nearestHeart(heart, 0), 0);
  if (k == 2) {
    vec2 other = nearestHeart(heart, 1);
    room = min(room, mix(1.0, roomOf(heart, 2, other, 1), smoothstep(0.2, 0.7, roomOf(other, 1, nearestHeart(other, 0), 0))));
  }
  return mix(0.42, 1.0, smoothstep(0.15, 0.75, room) * (1.0 - smoothstep(1.3, 2.0, t)));
}

vec3 paint(vec2 screen) {
  float px = pixelSize();
  vec3 lamp = normalize(vec3(LAMP * 0.75, 0.9));
  vec3 color = vec3(0.0);
  float keep = 1.0, open = 1.0;
  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase;
    float shown = 1.0 - smoothstep(2.0, 3.0, t);
    if (shown <= 0.0) break;
    float height = tilesPerScreen(MAIN + k);
    vec2 p = placeOf(screen, MAIN + k), off = p - floor(p + 0.5);
    // The flowers on the points of the coarser lattice have been drawn there.
    vec2 coarse = fract(placeOf(screen, MAIN + k - 1) - 0.5 * off + 0.25);
    if (k > 0 && coarse.x < 0.5 && coarse.y < 0.5) continue;
    vec2 c = off / height;
    float size = min(sizeOf(t), 0.5 / height - 0.5 * px);
    float r = max(length(c), 1e-5), w = r / size;
    float behind = open;
    open *= smoothstep(size, min(0.5 / height, size + 0.06) + 1e-4, r);
    if (r > size + px) continue;
    float brightness = lightOn(screen - c, k);
    float turn = atan(c.y, c.x) / TURN, rise = sqrt(max(0.0, 1.0 - w * w));
    // Seen from above, a ring of radius u around the pole of the ball appears at u / (1 + u * u / 4).
    float reach = 0.5 / height, u = 2.0 * (1.0 - rise) / w;
    float front = floor(RINGS * log2(reach / (size * u)));
    float diffuse = max(0.0, dot(vec3(c / size, rise), lamp)), glow = exp(-w * w / 0.004);
    float shade = 1.0;
    // Inner rings lie in front. The one that is just smaller than r still casts a shadow here, and one
    // of the next larger ones is at the front.
    for (int i = -1; i < 8; i++) {
      float ring = front - float(i);
      float v = reach * exp2(-ring / RINGS) / size, next = v * exp2(1.0 / RINGS);
      float radius = size * v / (1.0 + 0.25 * v * v), gap = size * next / (1.0 + 0.25 * next * next) - radius;
      // Each ring is turned by half a petal against the last one. Across a petal from -1 to 1.
      float x = 2.0 * fract(PETALS * turn + 0.5 * ring + 0.5) - 1.0, wide = abs(x);
      float edge = radius * (1.0 - NOTCH * wide * (TIP + (1.0 - TIP) * wide));
      float bend = radius * NOTCH * (TIP + 2.0 * (1.0 - TIP) * wide) * 2.0 * PETALS / TURN;
      float inward = (edge - r) / sqrt(1.0 + bend * bend / (r * r));
      float cover = inside(-inward, px) * shown, fine = smoothstep(4.0, 14.0, radius / px);
      if (cover > 0.0) {
        float rays = 0.5 + 0.5 * cos(9.5 * TURN * x) * cos(3.0 * TURN * x);
        float rim = exp(-inward / (0.0015 + 0.022 * radius));
        float light = 0.10 + 0.52 * exp(-inward / (radius * (0.05 + 0.11 * rays))) + 0.34 * rim;
        light = mix(0.5, light, fine);
        light = light * (0.42 + 0.80 * diffuse) * (0.4 + 0.6 * shade) * (0.3 + 0.7 * behind) * brightness + 0.55 * glow * brightness * brightness;
        color += keep * cover * tone(light, mod(ring, 2.0) * (1.0 - glow));
        keep *= 1.0 - cover;
        if (keep < 0.004) break;
      }
      shade = min(shade, 1.0 - fine * (1.0 - smoothstep(0.0, max(gap, px), r - edge)));
    }
    if (keep < 0.004) break;
  }
  return (color + keep * tone(0.07, 0.4)) * lampOf(screen);
}
`;
