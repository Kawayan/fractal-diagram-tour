// Turing patterns as living matter: B swells into glossy branches like those of a coral. Where there
// is little of it one looks down on the smaller branches of the next finer level. The shore between
// them rises while a level grows out of the picture, until its thin branches turn to glass and are gone.
export const turingSource = /* glsl */ `
const int MAIN = -1;
uniform sampler2D uTuring;

// Height at a place, its slope to the right and upward per tile, and its part of the highest one nearby.
vec4 surface(vec2 p) {
  vec2 fold = fract(p + 0.5) - 0.5;
  float size = float(textureSize(uTuring, 0).x);
  vec4 s = textureLod(uTuring, (abs(fold) * 2.0 * (size - 1.0) + 0.5) / size, 0.0);
  return vec4(s.x, s.y * (fold.x < 0.0 ? -1.0 : 1.0), s.z * (fold.y < 0.0 ? -1.0 : 1.0), s.w);
}

vec3 paint(vec2 screen) {
  vec3 color = vec3(0.0);
  float keep = 1.0, open = 1.0;
  vec4 s = surface(placeOf(screen, MAIN));
  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase, height = tilesPerScreen(MAIN + k), px = height * pixelSize();
    float far = smoothstep(0.0, 2.0, t), glass = smoothstep(0.5, 0.92, -t);
    vec4 finer = surface(placeOf(screen, MAIN + k + 1));
    vec2 slope = s.yz;
    float shore = 0.30 + 0.58 * smoothstep(0.0, 1.0, -t) - 0.36 * smoothstep(0.0, 1.0, t);
    // Distance to the shore. The slope of the relative height is about the same part of that of the height.
    float above = (s.w - shore) * max(s.x, 0.01) / max(length(slope) * s.w, 1e-3);
    float cover = k == 3 ? 1.0 : (1.0 - inside(above, px)) * (1.0 - glass);

    float body = smoothstep(0.25, 0.9, s.x);
    vec3 n = normalize(vec3(-0.06 * slope - 0.004 * finer.yz, 1.0));
    float lit = dot(n, normalize(vec3(LAMP, 0.7))), shine = max(0.0, dot(n, normalize(vec3(LAMP * 0.5, 1.0))));
    float light = 0.08 + 0.26 * body + 0.44 * max(0.0, lit) + 0.02 * (finer.x - 0.5);
    light *= (1.0 - 0.45 * far) * (0.35 + 0.65 * open);
    vec3 skin = tone(light, 1.0 - body);
    float gloss = 0.10 * pow(shine, 12.0) + 0.65 * pow(shine, 120.0);
    skin += (1.0 - 0.6 * far) * open * smoothstep(0.3, 0.6, s.x) * gloss * tone(0.93, 0.0);

    float reach = 0.0014 * height * (1.0 - 0.5 * saturate(t)) * (1.0 - glass);
    // Without lines at low shores, which wind about on the flats between the spots.
    float line = stroke(abs(above), reach, px) * smoothstep(0.12, 0.26, shore) * (0.4 + 0.6 * open);
    color += keep * line * tone(0.82 - 0.25 * far, 0.0);
    keep *= 1.0 - line;
    color += keep * cover * skin;
    keep *= 1.0 - cover;
    if (keep < 0.004) break;
    open *= mix(1.0, smoothstep(0.0, 0.22, shore - s.w), saturate(shore / 0.3) * (1.0 - glass));
    s = finer;
  }
  return color * lampOf(screen);
}
`;
