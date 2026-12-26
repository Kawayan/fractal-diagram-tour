// The last step of a shader surface, as a fragment shader: from averages in linear light to the
// colors of the display.
//   uPicture, uPart     the average of the first shader, and the part of the texture it fills
//   uFine, uShare       the average of the costly shader, and how much of it is shown
//   uFinished           whether this average is the final one
//   develop             GLSL of a function that turns the averaged light into that of the display

// A picture with fewer pixels than the display is enlarged with a cubic filter, which stays
// sharp. Less than one level of noise hides the bands of dark gradients.
export const encodeSource = (develop) => `#version 300 es
precision highp float;
uniform sampler2D uPicture;
uniform sampler2D uFine;
uniform vec2 uResolution;
uniform vec2 uPart;
uniform float uShare;
uniform bool uFinished;
out vec4 pixel;
${develop}
vec3 enlarged(vec2 place) {
  vec2 size = vec2(textureSize(uPicture, 0)), last = uPart * size - 0.5;
  vec2 spot = place * uPart * size - 0.5, corner = floor(spot), t = spot - corner;
  vec2 before = t * (t * (1.0 - 0.5 * t) - 0.5), first = 1.0 + t * t * (1.5 * t - 2.5), after = 0.5 * t * t * (t - 1.0);
  vec2 middle = 1.0 - before - after;
  vec2 a = clamp(corner - 0.5, vec2(0.5), last) / size;
  vec2 b = clamp(corner + 1.5 - first / middle, vec2(0.5), last) / size;
  vec2 c = clamp(corner + 2.5, vec2(0.5), last) / size;
  vec4 sum = vec4(texture(uPicture, b).rgb, 1.0) * middle.x * middle.y;
  sum += vec4(texture(uPicture, vec2(b.x, a.y)).rgb, 1.0) * middle.x * before.y;
  sum += vec4(texture(uPicture, vec2(b.x, c.y)).rgb, 1.0) * middle.x * after.y;
  sum += vec4(texture(uPicture, vec2(a.x, b.y)).rgb, 1.0) * before.x * middle.y;
  sum += vec4(texture(uPicture, vec2(c.x, b.y)).rgb, 1.0) * after.x * middle.y;
  return max(sum.rgb / sum.a, 0.0);
}
// The average of few light paths still has a grain. Neighbors with nearly the same mark lie on
// the same smooth surface, so their mean removes it. Around the mean of the nearest ones, only
// neighbors of a similar brightness count, which keeps the edges of shadows.
vec3 meanAround(ivec2 place, float mark, int reach, float bright) {
  vec3 sum = vec3(0.0);
  float weights = 0.0;
  for (int y = -reach; y <= reach; y++) {
    for (int x = -reach; x <= reach; x++) {
      vec4 near = texelFetch(uFine, clamp(place + ivec2(x, y), ivec2(0), textureSize(uFine, 0) - 1), 0);
      float apart = (near.a - mark) / 0.04, change = bright > 0.0 ? dot(near.rgb, vec3(1.0)) / (0.35 * bright) - 1.0 / 0.35 : 0.0;
      float weight = exp(-change * change - apart * apart);
      sum += weight * near.rgb;
      weights += weight;
    }
  }
  return weights > 0.01 ? sum / weights : texelFetch(uFine, place, 0).rgb;
}
vec3 smoothed(ivec2 place) {
  float mark = texelFetch(uFine, place, 0).a;
  return meanAround(place, mark, 3, dot(meanAround(place, mark, 1, 0.0), vec3(1.0)));
}
void main() {
  ivec2 place = ivec2(gl_FragCoord.xy);
  vec3 light = uPart == vec2(1.0) ? texelFetch(uPicture, place, 0).rgb : enlarged(gl_FragCoord.xy / uResolution);
  if (uShare > 0.0) light = mix(light, uFinished ? smoothed(place) : texelFetch(uFine, place, 0).rgb, uShare);
  light = clamp(develop(light), 0.0, 1.0);
  vec3 color = mix(12.92 * light, 1.055 * pow(light, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  pixel = vec4(color + (noise - 0.5) / 255.0, 1.0);
}`;
