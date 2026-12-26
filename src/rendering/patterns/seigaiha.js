// Waves of the blue sea: rows of fans, each row in front of the one above it. Every fan is made of
// rounded crests with foam on the last one. It opens from its middle and shows the waves of the next
// finer grid, which one also sees as an engraving on its crests.
export const seigaihaSource = /* glsl */ `
const int MAIN = 1;
const float CRESTS = 4.0;

vec3 paint(vec2 screen) {
  vec3 wires = vec3(0.0), waves = vec3(0.0);
  float bare = 1.0, hidden = 1.0; // What the lines and the waves drawn so far leave free.
  for (int k = 0; k < 4; k++) {
    float t = float(k) - uPhase;
    if (t > 2.4) break;
    float height = tilesPerScreen(MAIN + k);
    float px = height * pixelSize(), far = smoothstep(0.0, 1.0, t);
    vec2 p = placeOf(screen, MAIN + k);

    // Fans of radius 1/2 stand in rows 1/4 apart, every other row shifted by 1/2. The one in front is
    // the lowest that reaches the point.
    float row = ceil((p.y - 0.5) * 4.0), r = 1.0;
    vec2 d = vec2(0.0);
    for (int i = 0; i < 3; i++) {
      float shift = 0.5 * mod(row, 2.0);
      d = vec2(p.x - floor(p.x - shift + 0.5) - shift, p.y - 0.25 * row);
      r = length(d);
      if (r < 0.5) break;
      row += 1.0;
    }
    vec2 side = vec2(abs(d.x), d.y), n = d / max(r, 1e-5);
    // Distance to the fans in front.
    float front = min(length(side - vec2(0.5, -0.25)), length(side - vec2(0.0, -0.5))) - 0.5;

    float faint = 1.0 - smoothstep(0.4, 1.0, -t), strength = (1.0 - 0.6 * far) * (1.0 - smoothstep(1.0, 2.4, t));
    float reach = 0.0020 * height * (1.0 - 0.6 * far) * faint;
    float band = CRESTS * 2.0 * r, across = band - min(floor(band), CRESTS - 1.0);
    float ring = abs(band - clamp(floor(band + 0.5), 1.0, CRESTS - 1.0)) / (2.0 * CRESTS);
    float opening = smoothstep(0.0, 0.05, -t), open = (0.5 + px) * smoothstep(0.0, 1.0, -t), hole = inside(r - open, px) * opening;
    float foam = min(0.5 - r, front);
    vec3 white = tone(0.90 - 0.2 * far, 0.0);

    // On the crests of a larger wave the lines are only an engraving.
    float line = max(stroke(foam, 1.4 * reach, px), stroke(ring, 0.5 * reach, px) * (1.0 - hole));
    line *= 0.30 * (1.0 - hidden) * strength;
    wires += bare * line * white;
    bare *= 1.0 - line;

    if (hidden > 0.004) {
      vec2 center = 2.0 * placeOf(screen, MAIN + k - 1) - d;
      bool bright = mod(row, 2.0) < 0.5 && abs(fract(0.5 * center.x - center.y + 0.25) - 0.25) < 0.1;
      float rise = (across - 0.5) * 2.4 * saturate(min(ring, r) / px);
      float lit = dot(vec3(n * sin(rise), cos(rise)), normalize(vec3(LAMP, 0.8)));
      float light = 0.04 + 0.44 * r + 0.34 * max(0.0, lit) + 0.16 * pow(max(0.0, lit), 24.0) + (bright ? 0.12 : 0.0) - 0.08 * mod(row, 2.0);
      light *= 1.0 - 0.6 * exp(-max(0.0, front) / 0.06);
      waves += hidden * (1.0 - hole) * tone(light, mod(row, 2.0));

      line = max(stroke(ring, 0.5 * reach, px) * strength * (1.0 - hole), stroke(abs(r - open), 0.5 * reach, px) * opening);
      wires += bare * hidden * line * white;
      bare *= 1.0 - hidden * line;
      // The foam covers the borders of the fans. Where it should be thinner than a pixel it is darker instead.
      float dense = strength * min(1.0, 1.4 * reach / (0.5 * px));
      line = hidden * saturate((0.5 + px - open) / px) * stroke(foam, max(1.4 * reach, 0.5 * px), px);
      wires += bare * line * tone(mix(0.25, 0.90 - 0.2 * far, dense), 0.0);
      bare *= 1.0 - line;
      hidden *= hole;
    }
  }
  return (wires + bare * waves) * lampOf(screen);
}
`;
