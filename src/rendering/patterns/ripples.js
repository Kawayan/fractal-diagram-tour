// Rain on a pond at night. A drop has fallen on every point of a square lattice and on the middle of
// every tile. Its rings die out on the way to the next drops, so that each stands clear, and where
// those of neighbors meet their heights add up to a net of glints, as they do on water. The drops of
// the finer lattices begin as small rings between the large ones.
export const ripplesSource = /* glsl */ `
const int MAIN = 0;
const float WAVES = 13.0; // Rings per tile.
const float SHARP = 1.8; // Crests are narrower than troughs.
const float REACH = 0.44; // Square of the distance at which rings have died out.

// Height and slope of the rings around one drop.
vec3 rings(vec2 d) {
  float r2 = dot(d, d);
  if (r2 >= REACH) return vec3(0.0);
  float r = sqrt(r2) + 1e-5, phase = TURN * WAVES * r, fade = 1.0 - r2 / REACH;
  float still = fade * fade, crest = exp(SHARP * (cos(phase) - 1.0)) * still;
  float slope = -crest * SHARP * TURN * WAVES * sin(phase) - 4.0 * crest * r / (REACH * fade);
  return vec3(crest, slope * d / r);
}

// The rings of all drops of one lattice that reach a point, given its place relative to the nearest one.
vec3 lattice(vec2 d) {
  vec2 next = vec2(d.x < 0.0 ? 1.0 : -1.0, d.y < 0.0 ? 1.0 : -1.0);
  return rings(d) + rings(d + vec2(next.x, 0.0)) + rings(d + vec2(0.0, next.y));
}

vec3 paint(vec2 screen) {
  vec3 water = vec3(0.0); // Height, slope.
  for (int k = -1; k < 2; k++) {
    float t = float(k) - uPhase;
    float weight = smoothstep(-1.9, -0.5, t) * (1.0 - smoothstep(0.0, 1.0, t));
    if (weight <= 0.0) continue;
    vec2 p = placeOf(screen, MAIN + k);
    water += weight * (lattice(fract(p + 0.5) - 0.5) + lattice(fract(p) - 0.5));
  }
  // Slopes toward the lamp mirror the bright sky around it, the others a darker one in the other hue.
  vec2 slope = water.yz / (TURN * WAVES);
  float facing = -dot(slope, LAMP), aside = dot(slope, vec2(LAMP.y, -LAMP.x));
  float sky = 0.15 + 0.50 * smoothstep(-0.05, 0.65, facing) + 0.26 * smoothstep(0.05, 0.7, -facing) + 0.05 * water.x;
  float glint = 0.42 * exp(-((facing - 0.62) * (facing - 0.62) + 0.5 * aside * aside) / 0.018);
  return tone(sky + glint, 1.0 - smoothstep(-0.25, 0.05, facing)) * lampOf(screen);
}
`;
