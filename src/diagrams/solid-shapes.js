// The geometry of the solids as GLSL. Every shape defines, for points on the scale of the
// unit cube,
//   float solid(vec3 point)               a distance that no part of the solid is nearer than
//   float toneOf(vec3 point, vec3 normal) the tone of the material, from 0 (light) to 1 (deep)
// and reads uLevels, the number of iterations or levels, uDeeper, how many of them a view adds
// to those of the whole solid, and footprint, the width of a pixel: iterations stop once their
// detail is smaller.
// The levels of the solids that are cut out of a body may be fractional: the holes of the
// last level open from nothing to their full size.
//   bound    a ball around the solid by its radius, a cube by half its side, or GLSL
//   corners  points that span the outline; a solid without them is as good as round
//   ratio    how much smaller the pattern of the material gets with every turn of the orbit
//   levels   the number of iterations for a depth setting and a magnification
//   polish   how much the surface mirrors, from 0 (chalk) to 1 (glazed porcelain)
//   rough    how far a mirrored lamp is smeared out
//   tight    how much larger the free space around a point is than its distance function says.
//            With it the quick shader, which guesses light from this space, looks like the
//            costly one.

const cubeBound = (half) => /* glsl */ `
vec2 boundOf(vec3 origin, vec3 ray) {
  vec3 a = (-${half.toFixed(4)} - origin) / ray, b = (${half.toFixed(4)} - origin) / ray;
  vec3 near = min(a, b), far = max(a, b);
  return vec2(max(near.x, max(near.y, near.z)), min(far.x, min(far.y, far.z)));
}`;

const ballBound = (radius) => /* glsl */ `
vec2 boundOf(vec3 origin, vec3 ray) {
  float middle = -dot(origin, ray), half2 = ${(radius * radius).toFixed(4)} - dot(origin, origin) + middle * middle;
  return half2 < 0.0 ? vec2(1.0, -1.0) : middle + vec2(-1.0, 1.0) * sqrt(half2);
}`;

const menger = /* glsl */ `
// The tunnels of one level in the cell around the point, by how far the middle coordinate
// lies inside them: a point is in a tunnel when two coordinates are close to the cell's axis.
float tunnels(vec3 point, float size, float open) {
  vec3 a = abs(mod(point + size, 2.0 * size) - size) - open * size / 3.0;
  return -max(min(a.x, a.y), min(max(a.x, a.y), a.z));
}
float solid(vec3 point) {
  vec3 b = abs(point) - 1.0;
  float distance = max(b.x, max(b.y, b.z)), size = 1.0;
  for (int i = 0; i < 16; i++) {
    float open = uLevels - float(i);
    // Far away, smaller tunnels make no difference.
    if (open <= 0.0 || distance > size / 3.0) break;
    distance = max(distance, tunnels(point, size, min(open, 1.0)));
    size /= 3.0;
  }
  return distance;
}
// The tone of a wall tells the level of its tunnel.
float toneOf(vec3 point, vec3 normal) {
  vec3 b = abs(point) - 1.0;
  float distance = max(b.x, max(b.y, b.z)) + 0.25 * footprint, size = 1.0, level = 0.0;
  for (int i = 0; i < 16; i++) {
    float open = uLevels - float(i);
    if (open <= 0.0) break;
    float wall = tunnels(point, size, min(open, 1.0));
    if (wall > distance) {
      distance = wall;
      level = float(i + 1);
    }
    size /= 3.0;
  }
  return 1.0 - pow(0.62, max(level - uDeeper, 0.0));
}`;

const tetra = /* glsl */ `
const vec3 corners[4] = vec3[4](vec3(1, 1, 1), vec3(1, -1, -1), vec3(-1, 1, -1), vec3(-1, -1, 1));
// How far a point lies toward each corner: 3 at the corner itself, -1 on the face opposite.
vec4 heights(vec3 p) {
  return vec4(p.x + p.y + p.z, p.x - p.y - p.z, p.y - p.x - p.z, p.z - p.x - p.y);
}
int highest(vec4 h) {
  float top = max(max(h.x, h.y), max(h.z, h.w));
  return h.x == top ? 0 : h.y == top ? 1 : h.z == top ? 2 : 3;
}
// How far the copies of a level move to the corners. Halfway, they only touch; up to a third
// of the way, they cover all faces.
float shareOf(float open) {
  return open < 1.0 ? (2.0 + open) / 6.0 : 0.5;
}
float solid(vec3 point) {
  float size = 1.0;
  for (int i = 0; i < 20; i++) {
    float open = uLevels - float(i);
    vec4 h = heights(point);
    float gap = -1.0 - min(min(h.x, h.y), min(h.z, h.w));
    // Far away, the holes make no difference.
    if (open <= 0.0 || gap > 1.0) return gap * size / sqrt(3.0);
    float share = shareOf(open);
    point = (point - share * corners[highest(h)]) / (1.0 - share);
    size *= 1.0 - share;
  }
  return 0.0;
}
// A face belongs to the level whose hole laid it open: the last one at which the point went
// to the corner opposite to that face.
float toneOf(vec3 point, vec3 normal) {
  int face = highest(heights(-normal));
  float level = 0.0;
  for (int i = 0; i < 20; i++) {
    float open = uLevels - float(i);
    if (open <= 0.0) break;
    int corner = highest(heights(point));
    if (corner == face) level = float(i + 1);
    float share = shareOf(open);
    point = (point - share * corners[corner]) / (1.0 - share);
  }
  return 1.0 - pow(0.7, max(level - uDeeper, 0.0));
}
vec2 boundOf(vec3 origin, vec3 ray) {
  vec4 from = heights(origin), slope = heights(ray), cross = (-1.001 - from) / slope;
  vec2 span = vec2(-1e9, 1e9);
  for (int i = 0; i < 4; i++) {
    if (slope[i] > 0.0) span.x = max(span.x, cross[i]);
    else span.y = min(span.y, cross[i]);
  }
  return span;
}`;

const bulb = /* glsl */ `
vec2 square(vec2 z) {
  return vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y);
}
// The eighth power in spherical coordinates around the z axis, without trigonometry.
vec3 power(vec3 z) {
  float across = length(z.xy);
  vec2 meridian = square(square(square(vec2(z.z, across))));
  vec2 parallel = square(square(square(across > 0.0 ? z.xy / across : vec2(1.0, 0.0))));
  return vec3(meridian.y * parallel, meridian.x);
}
float solid(vec3 point) {
  vec3 z = point;
  float radius2 = dot(z, z), derivative = 1.0;
  for (int i = 0; i < 24; i++) {
    if (float(i) >= uLevels || radius2 > 16.0 || derivative * footprint > 1.0) break;
    derivative = 8.0 * radius2 * radius2 * radius2 * sqrt(radius2) * derivative + 1.0;
    z = power(z) + point;
    radius2 = dot(z, z);
  }
  if (radius2 < 1.5) return 0.0;
  float radius = sqrt(radius2);
  return 0.5 * log(radius) * radius / derivative;
}
// Knobs are light and the valleys between them deep, on several scales.
float toneOf(vec3 point, vec3 normal) {
  vec3 z = point;
  float tone = 0.0, sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float turn = float(i) - uDeeper, weight = weightOf(turn);
    if (turn >= 2.0) break;
    tone += weight * smoothstep(1.06, 0.72, length(z));
    sum += weight;
    z = power(z) + point;
  }
  return tone / sum;
}`;

const box = /* glsl */ `
// Mandelbox of scale -1.5: box fold, sphere fold, then scale and translate. The set fits in
// [-2, 2]^3 and is shrunk to the unit cube.
float solid(vec3 point) {
  vec3 offset = 2.0 * point, z = offset;
  float derivative = 1.0;
  for (int i = 0; i < 48; i++) {
    if (float(i) >= uLevels || derivative * footprint > 8.0) break;
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float fold = clamp(1.0 / dot(z, z), 1.0, 4.0);
    z = -1.5 * fold * z + offset;
    derivative = 1.5 * fold * derivative + 1.0;
  }
  return 0.5 * length(z) / derivative;
}
// The orbit draws an inlay on the faces, by how near it comes to the center while it enlarges
// the point about as much as the view does. On the round flat faces of the small boxes it
// keeps away from the center, and only just outside the ball of the sphere fold it draws a
// lighter pattern.
float toneOf(vec3 point, vec3 normal) {
  vec3 offset = 2.0 * point, z = offset;
  float nearest = 9.0, derivative = 1.0;
  for (int i = 0; i < 48; i++) {
    float turn = 0.5 * log2(derivative) - uDeeper;
    if (turn >= 3.0) break;
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float radius2 = dot(z, z), fold = clamp(1.0 / radius2, 1.0, 4.0);
    nearest = min(nearest, sqrt(radius2) + 2.0 * max(0.0, max(-turn, turn - 2.0)));
    z = -1.5 * fold * z + offset;
    derivative = 1.5 * fold * derivative + 1.0;
  }
  return smoothstep(0.68, 0.2, nearest) + 0.36 * smoothstep(0.8, 0.9, nearest) * smoothstep(1.0, 0.92, nearest);
}`;

const quatjulia = /* glsl */ `
// q -> q^2 + c on the 3D slice w = uSlice; the derivative grows by 2|q| per step.
const vec4 constant = vec4(-0.291, -0.399, 0.339, 0.437);
vec4 step4(vec4 q) {
  return vec4(q.x * q.x - dot(q.yzw, q.yzw), 2.0 * q.x * q.yzw) + constant;
}
float solid(vec3 point) {
  vec4 z = vec4(point, uSlice);
  float derivative2 = 1.0;
  float radius2 = dot(z, z);
  for (int i = 0; i < 40; i++) {
    if (float(i) >= uLevels || radius2 > 64.0 || derivative2 * footprint * footprint > 1.0) break;
    derivative2 *= 4.0 * radius2;
    z = step4(z);
    radius2 = dot(z, z);
  }
  if (radius2 < 1.0) return 0.0;
  return 0.25 * sqrt(radius2 / derivative2) * log(radius2);
}
// Bands like those of an agate, by how near the orbit comes to the origin.
float toneOf(vec3 point, vec3 normal) {
  vec4 z = vec4(point, uSlice);
  float nearest = 4.0;
  for (int i = 0; i < 24; i++) {
    z = step4(z);
    float radius2 = dot(z, z);
    if (radius2 > 4.0) break;
    nearest = min(nearest, sqrt(radius2) + 2.0 * max(0.0, uDeeper - float(i)));
  }
  return smoothstep(0.75, 0.15, nearest);
}`;

const kifs = /* glsl */ `
// Kaleidoscopic IFS: fold every point into one chamber of the cube's mirror group, turn it
// slightly, then scale it by 3 away from the corner, as the Menger sponge does. The turn
// breaks the symmetry between the copies, so each level adds facets at new angles.
const mat3 turn = mat3(0.9950, 0.0000, -0.0998, 0.0169, 0.9856, 0.1683, 0.0984, -0.1692, 0.9807);
vec3 fold(vec3 z) {
  z = abs(z);
  if (z.x < z.y) z.xy = z.yx;
  if (z.x < z.z) z.xz = z.zx;
  if (z.y < z.z) z.yz = z.zy;
  z = 3.0 * (turn * z) - 2.0;
  if (z.z < -1.0) z.z += 2.0;
  return z;
}
float solid(vec3 point) {
  vec3 z = 1.3 * point;
  float size = 1.3;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uLevels || size * footprint > 1.5) break;
    z = fold(z);
    size *= 3.0;
  }
  vec3 b = abs(z) - 1.0;
  return (length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0)) / size;
}
// The tone deepens with every tunnel that a point lies in, most of all in the large ones.
float toneOf(vec3 point, vec3 normal) {
  vec3 z = 1.3 * point;
  float tone = 0.0, sum = 0.0;
  for (int i = 0; i < 16; i++) {
    float turn = float(i) - uDeeper, weight = weightOf(turn);
    if (turn >= 4.0) break;
    z = fold(z);
    tone += weight * smoothstep(0.88, 0.3, z.x);
    sum += weight;
  }
  return tone / sum;
}`;

const cubeCorners = (half) => [-half, half].flatMap((x) => [-half, half].flatMap((y) => [-half, half].map((z) => [x, y, z])));

// The iterations of a solid at a magnification: those of the depth setting, and enough for the
// smallest detail where an iteration enlarges it only by `growth`.
const iterations = (first, step, growth) => (depth, magnification) =>
  first + step * depth + Math.max(0, Math.ceil(Math.log(magnification) / Math.log(growth)));

export const solidShapes = {
  menger: { source: menger + cubeBound(1.0005), corners: cubeCorners(1), polish: 0, rough: 1, tight: 1.8, ratio: 3, cut: true },
  tetra: { source: tetra, corners: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], polish: 0, rough: 1, tight: 1.8, ratio: 2, cut: true },
  bulb: { source: bulb + ballBound(1.2), polish: 0.5, rough: 0.4, tight: 2.4, ratio: 8, levels: iterations(1, 1, 8) },
  box: { source: box + cubeBound(1.001), corners: cubeCorners(1), polish: 0.4, rough: 0.5, tight: 1.4, ratio: 4, levels: iterations(8, 2, 1.5) },
  quatjulia: { source: quatjulia + ballBound(1.5), polish: 1, rough: 0.02, tight: 3, ratio: 2, levels: iterations(6, 2, 1.4) },
  kifs: { source: kifs + cubeBound(1.0), corners: cubeCorners(0.77), polish: 0.4, rough: 0.5, tight: 2, ratio: 3, levels: iterations(1, 1, 3) },
};
