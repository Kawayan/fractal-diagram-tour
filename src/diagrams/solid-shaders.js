import { solidShapes } from './solid-shapes.js';

// The shaders of the solids. Both march along the ray of a pixel to the surface, with steps
// from the distance function of the shape, and light it like a sculpture in a studio:
//   quickShader  estimates soft shadows and the light in crevices from the distances near the
//                surface, for moving views and the first picture at rest
//   pathShader   follows light paths over several bounces; the average of many samples is the
//                picture at rest
// All pixels of a sample use nearly the same random numbers, so a sample is a clean picture
// lit by a few single rays, and their average has only a faint grain. The alpha of the path
// shader marks which pixels lie on the same smooth surface, for the removal of this grain.

const common = (shape) => /* glsl */ `
uniform vec3 uEye, uRight, uUp, uForward;
uniform float uLens, uLevels, uDeeper, uSlice, uInside;
uniform vec2 uShift;
uniform vec3 uTones[6];
uniform vec3 uBackdrop, uPool, uTop, uSky, uGround;
uniform vec3 uKey, uKeyPlace, uRim, uRimPlace;
uniform float uKeySize, uRimSize, uNear, uFog;
const float polish = ${shape.polish.toFixed(2)}, rough = ${shape.rough.toFixed(2)}, tight = ${shape.tight.toFixed(2)};

// The size below which detail is left out: a fraction of a pixel at the place in question.
float footprint;

// How much a turn of an orbit counts for the tone of a point: the one that shows the detail
// at the scale of the view the most, later ones less and less, and earlier ones, whose
// patterns are larger than the view, not at all.
float weightOf(float turn) {
  return turn < 0.0 ? max(0.0, 1.0 + turn) : exp2(-turn);
}
${shape.source}

// The distance to the surface along a ray that starts with a width and widens by \`angle\` per
// unit, or -1. The steps are longer than the free distance at their start. That is safe as
// long as the free balls around both ends touch; otherwise the step is taken back.
float march(vec3 origin, vec3 ray, float width, float angle, int limit) {
  vec2 span = boundOf(origin, ray);
  float distance = max(span.x, 0.0), gap = 0.0, step = 0.0, stretch = 1.6;
  if (distance >= span.y) return -1.0;
  for (int i = 0; i < 200; i++) {
    if (i >= limit) break;
    footprint = width + angle * distance;
    float free = solid(origin + ray * distance);
    if (gap + free < step) {
      distance += gap - step;
      step = gap;
      stretch = 1.0;
      continue;
    }
    gap = free;
    if (gap < footprint) return distance;
    if (distance + gap > span.y) return -1.0;
    step = min(gap * stretch, span.y - distance);
    distance += step;
    stretch = min(1.6, stretch + 0.15);
  }
  return gap < 12.0 * footprint ? distance : -1.0;
}

vec3 normalAt(vec3 point, float reach) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 corner = 0.5773 * (2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0);
    sum += corner * solid(point + reach * corner);
  }
  return normalize(sum + 1e-12);
}

// The share of a small round lamp that a point sees. sharpness is the distance of the lamp
// over its radius.
float visibility(vec3 point, vec3 ray, float reach, float sharpness) {
  float width = footprint, light = 1.0, distance = 2.0 * width;
  for (int i = 0; i < 48; i++) {
    footprint = width + 0.01 * distance;
    float gap = solid(point + ray * distance);
    light = min(light, sharpness * tight * gap / distance);
    if (light < 0.005 || distance > reach) break;
    distance += clamp(gap, width, 0.4);
  }
  footprint = width;
  light = clamp(light, 0.0, 1.0);
  return light * light * (3.0 - 2.0 * light);
}

vec3 materialAt(vec3 point, vec3 normal, float width) {
  float tone = toneOf(point - normal * 0.5 * width, normal);
  float place = clamp(tone, 0.0, 1.0) * 5.0;
  int index = min(int(place), 4);
  return mix(uTones[index], uTones[index + 1], place - float(index));
}

// The light that comes from the room, or for a view from inside from the sky.
vec3 studio(vec3 direction) {
  return mix(uGround, uSky, smoothstep(-0.7, 0.8, dot(direction, uTop)));
}

// The light of a lamp in a mirror that shows it in the given direction. A mirror that is not
// quite smooth spreads the light over a larger disc.
vec3 lampIn(vec3 light, vec3 place, float size, vec3 point, vec3 direction, float spread) {
  vec3 to = place - point;
  float along = dot(to, direction), off = length(to - along * direction) / max(along, 0.01);
  float radius = size / length(to), wide = radius + spread;
  return along > 0.0 ? light / (size * size) * (radius * radius) / (wide * wide) * (1.0 - smoothstep(radius * radius / wide, wide + spread, off)) : vec3(0.0);
}

vec3 lampsIn(vec3 point, vec3 direction, float spread) {
  return lampIn(uKey, uKeyPlace, uKeySize, point, direction, spread) + lampIn(uRim, uRimPlace, uRimSize, point, direction, spread);
}

// The share of the light that a polished surface mirrors.
float mirrored(float facing) {
  float edge = 1.0 - clamp(facing, 0.0, 1.0), edge2 = edge * edge;
  return polish * (0.04 + 0.96 * (1.0 - rough) * (1.0 - rough) * edge2 * edge2 * edge);
}

vec3 rayAt(vec2 screen) {
  vec2 place = uLens * (screen + uShift);
  return normalize(uForward + place.x * uRight + place.y * uUp);
}

vec3 backdropAt(vec2 screen, vec3 ray) {
  if (uInside > 0.5) return studio(ray);
  vec2 place = screen - vec2(-0.1, 0.05);
  return uBackdrop + uPool * exp(-0.8 * dot(place, place));
}

// Parts further away sink into the backdrop a little.
vec3 hazed(vec3 light, vec3 backdrop, float distance) {
  return mix(backdrop, light, exp(-uFog * max(0.0, distance - uNear)));
}
`;

export const quickShader = (name) => `${common(solidShapes[name])}
vec3 shade(vec3 point, vec3 ray, float width) {
  vec3 normal = normalAt(point, width), albedo = materialAt(point, normal, width);
  vec3 origin = point + normal * 1.5 * width;

  vec3 toKey = uKeyPlace - point;
  float keyDistance = length(toKey);
  toKey /= keyDistance;
  float key = max(dot(normal, toKey), 0.0) / (keyDistance * keyDistance);
  if (key > 0.0) key *= visibility(origin, toKey, 2.6, keyDistance / uKeySize);
  vec3 toRim = uRimPlace - point;
  float rimDistance = length(toRim);
  toRim /= rimDistance;
  float rim = max(dot(normal, toRim), 0.0) / (rimDistance * rimDistance);
  if (rim > 0.0) rim *= visibility(origin, toRim, 2.0, rimDistance / uRimSize);

  float open = 1.0, reach = 0.5;
  for (int i = 0; i < 5; i++) {
    footprint = max(0.35 * width, 0.05 * reach);
    open *= 0.45 + 0.55 * clamp(tight * solid(point + normal * reach) / reach, 0.0, 1.0);
    reach *= 0.4;
  }
  // Light that bounced off the walls of a crevice has taken on their color.
  vec3 bounced = max(vec3(open), ((open * (2.04 * albedo - 0.33) - 4.8 * albedo + 0.64) * open + 2.75 * albedo + 0.69) * open);
  vec3 thrownBack = 0.04 * uKey / (keyDistance * keyDistance);
  vec3 light = albedo * (uKey * key + uRim * rim + bounced * (studio(normal) + thrownBack));
  if (polish > 0.0) {
    vec3 way = reflect(ray, normal);
    vec3 seen = studio(way) * open + lampsIn(point, way, rough + 0.04) * visibility(origin, way, 2.0, 12.0);
    light = mix(light, seen, mirrored(-dot(ray, normal)));
  }
  return light;
}

void main() {
  vec2 screen = (2.0 * (gl_FragCoord.xy + uJitter) - uResolution) / uResolution.y;
  vec3 ray = rayAt(screen);
  float angle = 2.0 * uLens / uResolution.y;
  vec3 backdrop = backdropAt(screen, ray);
  pixel = vec4(backdrop, 1.0);
  float distance = march(uEye, ray, 0.0, 0.35 * angle, 160);
  if (distance < 0.0) return;
  pixel.rgb = hazed(shade(uEye + ray * distance, ray, angle * distance), backdrop, distance);
}`;

export const pathBounces = 3;

export const pathShader = (name) => `${common(solidShapes[name])}
// Two random numbers per bounce for the place on a lamp, and two for the way on.
uniform vec2 uLamps[${pathBounces}], uWays[${pathBounces}];
// Which lamp each bounce asks: 0 the key light, 1 the rim light.
uniform float uTurns[${pathBounces}];
// How far the random numbers of a pixel may differ from those of its neighbors. This turns
// the outlines that single rays leave on flat walls into a fine grain, which the surface
// smooths away in the finished picture.
uniform float uGrain;

float grainAt(vec2 place) {
  return fract(52.9829189 * fract(dot(place, vec2(0.06711056, 0.00583715))));
}

vec3 onSphere(vec2 random) {
  float z = 1.0 - 2.0 * random.x, across = sqrt(max(0.0, 1.0 - z * z)), angle = 6.2831853 * random.y;
  return vec3(across * cos(angle), across * sin(angle), z);
}

void main() {
  vec2 screen = (2.0 * (gl_FragCoord.xy + uJitter) - uResolution) / uResolution.y;
  vec3 ray = rayAt(screen), origin = uEye;
  float angle = 2.0 * uLens / uResolution.y, width = 0.0, first = -1.0, mark = 9.0;
  vec3 backdrop = backdropAt(screen, ray), light = vec3(0.0), share = vec3(1.0);
  vec2 shift = uGrain * vec2(grainAt(gl_FragCoord.xy), grainAt(gl_FragCoord.yx + vec2(47.0, 17.0)));
  for (int bounce = 0; bounce < ${pathBounces}; bounce++) {
    float distance = bounce == 0 ? march(origin, ray, 0.0, 0.35 * angle, 180) : march(origin, ray, 0.5 * width, 0.06, 64);
    if (distance < 0.0) {
      light += share * (bounce == 0 ? backdrop : studio(ray));
      break;
    }
    if (bounce == 0) first = distance;
    width = bounce == 0 ? angle * distance : footprint;
    vec3 point = origin + ray * distance;
    vec3 normal = normalAt(point, width), albedo = materialAt(point, normal, width);
    if (bounce == 0) mark = dot(normal, vec3(1.9, 3.1, 4.3)) + 2.0 * dot(albedo, vec3(1.0));
    origin = point + normal * 1.5 * width;
    if (polish > 0.0 && bounce == 0) {
      vec3 way = reflect(ray, normal);
      float mirror = mirrored(-dot(ray, normal)), free = march(origin, way, 0.5 * width, 0.03, 64) < 0.0 ? 1.0 : 0.0;
      light += mirror * mix(0.4 * albedo * uGround, studio(way) + lampsIn(point, way, rough), free);
      share *= 1.0 - mirror;
    }

    bool rim = uTurns[bounce] > 0.5;
    float size = rim ? uRimSize : uKeySize;
    vec3 place = rim ? uRimPlace : uKeyPlace, facing = normalize(place);
    vec3 across = normalize(cross(facing, vec3(0.36, 0.48, 0.8))), along = cross(facing, across);
    vec2 spot = fract(uLamps[bounce] + shift);
    float turn = 6.2831853 * spot.y;
    place += size * sqrt(spot.x) * (cos(turn) * across + sin(turn) * along);
    vec3 toLamp = place - point;
    float lampDistance = length(toLamp);
    toLamp /= lampDistance;
    float lit = max(dot(normal, toLamp), 0.0) / (lampDistance * lampDistance);
    if (lit > 0.0 && march(origin, toLamp, 0.5 * width, 0.03, 64) >= 0.0) lit = 0.0;
    light += share * albedo * (rim ? 3.0 * uRim : 1.5 * uKey) * lit;
    share *= albedo;
    ray = normalize(normal + 0.999 * onSphere(fract(uWays[bounce] + shift)));
    // About the light of all further bounces.
    if (bounce == ${pathBounces - 1}) light += share * 0.3 * studio(normal);
  }
  pixel = vec4(first < 0.0 ? light : hazed(light, backdrop, first), mark);
}`;
