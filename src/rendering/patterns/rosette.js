// Star medallions of enamel, gold and pearls. One lies on every point of a square lattice. Inside its
// frame of pearls stars and frames follow each other without end, each half the size of the last;
// they grow out of the heart and pass under the frame. The gaps show the medallions of the finer lattices.
export const rosetteSource = /* glsl */ `
const int MAIN = 0;
const float SPAN = 0.44; // Radius of a large medallion in sides of the screen.
const float SLACK = 0.184; // log2(0.5 / SPAN): small medallions fill their tiles.

// Light on a pearl, given the place on it: -1 to 1 from edge to edge.
float pearl(vec2 place) {
  float z = sqrt(max(0.0, 1.0 - dot(place, place)));
  float lit = max(0.0, dot(vec3(place, z), normalize(vec3(LAMP, 0.9))));
  return 0.30 + 0.45 * lit + 0.30 * smoothstep(0.93, 0.99, lit);
}

vec3 paint(vec2 screen) {
  vec3 color = vec3(0.0);
  float keep = 1.0;
  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase;
    if (t > 2.6) break;
    float height = tilesPerScreen(MAIN + k);
    vec2 p = placeOf(screen, MAIN + k), off = p - floor(p + 0.5);
    // The medallions on the points of the coarser lattice have been drawn there.
    vec2 coarse = fract(placeOf(screen, MAIN + k - 1) - 0.5 * off + 0.25);
    if (k > 0 && coarse.x < 0.5 && coarse.y < 0.5) continue;
    vec2 c = off / height;
    float px = pixelSize(), far = 1.0 - 0.55 * smoothstep(0.0, 1.8, t);
    float size = min(SPAN * (t > 0.0 ? exp2(SLACK - t - SLACK * exp(-t / SLACK)) : 1.0), 0.5 / height - 0.5 * px);
    float r = length(c);
    float body = inside(r - size, px) * (1.0 - smoothstep(2.0, 2.6, t));
    if (body <= 0.0) continue;

    // The frame, or the ring inside it that the point lies on. Its outer radius is scale.
    float framed = 0.915 * size;
    float scale = r > framed ? size : SPAN * exp2(-t - floor(log2(SPAN / r) - t));
    float x = r / scale, pixel = px / scale;
    vec2 n = c / max(r, 1e-5);
    float reach = 0.0021 * (0.35 + 0.65 * scale / SPAN) / scale, border = max(reach, 0.5 * pixel);

    // The place seen from the axis of the nearest of eight petals, and from the axis between two of them.
    float turn = atan(c.y, c.x) / TURN, nearest = TURN * floor(8.0 * turn + 0.5) / 8.0;
    vec2 axis = vec2(cos(nearest), sin(nearest)), across = vec2(-axis.y, axis.x);
    vec2 q = vec2(dot(c, axis), abs(dot(c, across))) / scale;
    vec2 g = vec2(0.92387953 * q.x + 0.38268343 * q.y, 0.92387953 * q.y - 0.38268343 * q.x);
    float fold = dot(across, LAMP) * (dot(c, across) < 0.0 ? -1.0 : 1.0) * saturate(min(q.y, abs(g.y)) / pixel);

    float light = 0.0, side = 1.0, line = 0.0;
    if (x > 0.915) {
      float bead = (fract(48.0 * turn) - 0.5) / 48.0 * TURN * 0.957;
      vec2 place = vec2(bead, x - 0.957) / 0.0285;
      float cover = inside((length(place) - 1.0) * 0.0285, pixel);
      light = mix(0.10, pearl(vec2(-n.y, n.x) * place.x + n * place.y), cover);
      side = 0.0;
      line = max(stroke(1.0 - x, border, pixel), stroke(x - 0.915, border, pixel));
    } else {
      // Petals and the rays between them are bounded by two arcs each.
      float petal = length(vec2(q.x - 0.476, q.y + 0.394)) - 0.565;
      float ray = length(vec2(g.x - 0.470, abs(g.y) + 0.600)) - 0.705;
      vec2 middle = 0.790 * (0.92387953 * axis + 0.38268343 * across * (dot(c, across) < 0.0 ? -1.0 : 1.0));
      vec2 stone = c / scale - middle;
      float gem = length(stone) - 0.060, halo = abs(gem - 0.045);

      float rays = inside(ray, pixel), petals = inside(petal, pixel), gems = inside(gem, pixel);
      light = 0.15 + 0.10 * x + 0.05 * smoothstep(-0.2, 1.0, cos(96.0 * TURN * turn));
      line = 0.6 * stroke(halo, 0.6 * reach, pixel);
      light = mix(light, 0.12 + 0.40 * x - 0.11 * fold, rays);
      line = max(line * (1.0 - rays), stroke(abs(ray), 0.7 * reach, pixel));
      light = mix(light, 0.16 + 0.62 * x + 0.15 * fold, petals);
      side = 1.0 - petals;
      line = max(line * (1.0 - petals), max(stroke(abs(petal), reach, pixel), stroke(q.y, 0.5 * reach, pixel) * petals));
      light = mix(light, pearl(stone / 0.060), gems);
      side = mix(side, 1.0, gems);
      line = max(line * (1.0 - gems), stroke(abs(gem), 0.8 * reach, pixel));
      line = max(line, stroke(min(x - 0.5, 0.915 - x), border, pixel));
    }
    // The outer frame lies on whatever star passes under it.
    line = max(line, stroke(abs(r - framed), max(0.0021 * (0.35 + 0.65 * size / SPAN), 0.5 * px), px));
    vec3 paintHere = mix(tone(light * far, side), tone(0.88 * far, 0.0), line);
    paintHere = mix(tone(0.80 * far, 0.0), paintHere, smoothstep(4.0, 14.0, r / px)); // The heart is too small to see.
    color += keep * body * paintHere;
    keep *= 1.0 - body;
    if (keep < 0.004) break;
  }
  return (color + keep * tone(0.07, 0.4)) * lampOf(screen);
}
`;
