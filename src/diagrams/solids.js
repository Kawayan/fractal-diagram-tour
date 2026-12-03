const solidFragment = `precision highp float;
out vec4 pixel;
uniform vec2 resolution;
uniform vec3 eye, right, up, forward, background, face, highlight;
uniform float lens, slice;
uniform int depth;

vec4 squareQuaternion(vec4 q) {
  return vec4(q.x * q.x - dot(q.yzw, q.yzw), 2.0 * q.x * q.yzw);
}

// Distance estimates for each solid: 0 Menger sponge, 1 Sierpiński tetrahedron,
// 2 Mandelbulb, 3 Mandelbox, 4 quaternion Julia slice, 5 kaleidoscopic IFS.
float scene(vec3 point) {
#if SOLID == 5
  // Kaleidoscopic IFS: fold every point into one chamber of the cube's mirror group, turn
  // it slightly, then scale it by 3 away from the corner, as the Menger sponge does. The
  // turn breaks the symmetry between the copies, so each level adds facets at new angles.
  const float scale = 3.0;
  const mat3 turn = mat3(0.9950, 0.0000, -0.0998, 0.0169, 0.9856, 0.1683, 0.0984, -0.1692, 0.9807);
  vec3 z = point * 1.3;
  float size = 1.3;
  for (int i = 0; i < 8; i++) {
    if (i >= 1 + depth) break;
    z = abs(z);
    if (z.x < z.y) z.xy = z.yx;
    if (z.x < z.z) z.xz = z.zx;
    if (z.y < z.z) z.yz = z.zy;
    z = turn * z;
    z = scale * z - (scale - 1.0);
    if (z.z < -1.0) z.z += 2.0;
    size *= scale;
  }
  vec3 b = abs(z) - 1.0;
  return (length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0)) / size;
#elif SOLID == 4
  // q -> q^2 + c on the 3D slice w = slice; the derivative grows by 2|q| per step.
  const vec4 c = vec4(-0.291, -0.399, 0.339, 0.437);
  vec4 z = vec4(point, slice);
  float derivative = 1.0;
  float radius2 = dot(z, z);
  for (int i = 0; i < 14; i++) {
    if (radius2 > 16.0 || i >= 6 + 2 * depth) break;
    derivative *= 4.0 * radius2;
    z = squareQuaternion(z) + c;
    radius2 = dot(z, z);
  }
  return 0.25 * sqrt(radius2 / derivative) * log(radius2);
#elif SOLID == 3
  // Mandelbox of scale -1.5: box fold, sphere fold, then scale and translate. The set
  // fits in [-2, 2]^3, so the scene is shrunk to fit the unit bound.
  const float extent = 2.0;
  const float boxScale = -1.5;
  vec3 z = point * extent;
  vec3 offset = z;
  float derivative = 1.0;
  for (int i = 0; i < 18; i++) {
    if (i >= 8 + 2 * depth) break;
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float radius2 = dot(z, z);
    float fold = radius2 < 0.25 ? 4.0 : radius2 < 1.0 ? 1.0 / radius2 : 1.0;
    z = boxScale * z * fold + offset;
    derivative = derivative * abs(boxScale) * fold + 1.0;
  }
  return length(z) / abs(derivative) / extent;
#elif SOLID == 2
  vec3 z = point;
  float radius = 0.0;
  float derivative = 1.0;
  for (int i = 0; i < 13; i++) {
    radius = length(z);
    if (radius > 4.0 || i >= 5 + 2 * depth) break;
    float safeRadius = max(radius, 0.000001);
    float theta = 8.0 * acos(clamp(z.z / safeRadius, -1.0, 1.0));
    float phi = abs(z.x) + abs(z.y) > 0.0 ? 8.0 * atan(z.y, z.x) : 0.0;
    float power = pow(radius, 7.0);
    derivative = 8.0 * power * derivative + 1.0;
    z = radius * power * vec3(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta)) + point;
  }
  return radius < 2.0 ? 0.0 : 0.5 * log(radius) * radius / derivative;
#elif SOLID == 1
  const vec3 vertices[4] = vec3[4](vec3(1, 1, 1), vec3(1, -1, -1), vec3(-1, 1, -1), vec3(-1, -1, 1));
  float size = 1.0;
  for (int i = 0; i < 4; i++) {
    if (i >= depth) break;
    vec3 closest = vertices[0];
    for (int j = 1; j < 4; j++) {
      if (dot(point, vertices[j]) > dot(point, closest)) closest = vertices[j];
    }
    point = 2.0 * point - closest;
    size *= 0.5;
  }
  float distance = -1e10;
  for (int j = 0; j < 4; j++) distance = max(distance, -1.0 - dot(point, vertices[j]));
  return distance * size / sqrt(3.0);
#else
  vec3 b = abs(point) - 1.0;
  float distance = max(b.x, max(b.y, b.z));
  float size = 2.0;
  for (int i = 0; i < 4; i++) {
    if (i >= depth) break;
    vec3 local = abs(mod(point + size * 0.5, size) - size * 0.5) - size / 6.0;
    float hole = min(max(local.x, local.y), min(max(local.x, local.z), max(local.y, local.z)));
    distance = max(distance, -hole);
    size /= 3.0;
  }
  return distance;
#endif
}

// The escape-time solids are costly per step, so they take fewer, coarser steps.
const bool escapeSolid = SOLID >= 2 && SOLID <= 4;

void main() {
  vec2 xy = (2.0 * gl_FragCoord.xy - resolution) / resolution.y;
  vec3 ray = normalize(forward + lens * (xy.x * right + xy.y * up));
  float bound = SOLID == 2 || SOLID == 4 ? 1.45 : 1.0;
  vec3 t1 = (-bound - eye) / ray;
  vec3 t2 = (bound - eye) / ray;
  vec3 nearBox = min(t1, t2);
  vec3 farBox = max(t1, t2);
  float distance = max(0.0, max(nearBox.x, max(nearBox.y, nearBox.z)));
  float end = min(farBox.x, min(farBox.y, farBox.z));
  for (int i = 0; i < (escapeSolid ? 128 : 144); i++) {
    if (distance > end) break;
    vec3 point = eye + ray * distance;
    float stepSize = scene(point);
    if (stepSize < (escapeSolid ? 0.0012 : 0.00075)) {
      vec2 d = vec2(0.0017, 0.0);
      vec3 gradient = vec3(scene(point + d.xyy) - scene(point - d.xyy),
        scene(point + d.yxy) - scene(point - d.yxy), scene(point + d.yyx) - scene(point - d.yyx));
      vec3 normal = length(gradient) > 0.000001 ? normalize(gradient) : -ray;
      vec3 light = normalize(vec3(0.6, 0.9, 0.7));
      float diffuse = max(dot(normal, light), 0.0);
      float occlusion = clamp(scene(point + normal * 0.06) / 0.06, 0.0, 1.0);
      vec3 color = mix(face, highlight, diffuse * 0.82) * (0.30 + 0.70 * occlusion);
      pixel = vec4(mix(color, background, 0.11 * smoothstep(2.0, 6.0, distance)), 1.0);
      return;
    }
    // The Mandelbox estimate can overshoot near folds, so it advances more cautiously.
    distance += SOLID == 3 ? 0.8 * stepSize : stepSize;
  }
  pixel = vec4(background * (1.0 - 0.24 * min(dot(xy, xy), 1.0)), 1.0);
}`;

const solidIds = { menger: 0, tetra: 1, bulb: 2, box: 3, quatjulia: 4, kifs: 5 };

export function createSolidRenderer(name) {
  const solid = solidIds[name];
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) throw new Error('WebGL 2 unavailable');
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, `#version 300 es
    void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`);
  const fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es\n#define SOLID ${solid}\n${solidFragment}`);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const names = ['resolution', 'eye', 'right', 'up', 'forward', 'background', 'face', 'highlight', 'lens', 'depth', 'slice'];
  const uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  const color = (hex) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  return {
    draw(width, height, zoom, { yaw, pitch, depth, inside, slice = 0 }, palette, preview) {
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      // The escape-time solids iterate per step, so they render fewer pixels.
      const budget = solid >= 2 && solid <= 4 ? (preview ? 24000 : 95000) : (preview ? 85000 : 360000);
      const ratio = Math.min(1, Math.sqrt(budget / (width * height)));
      const w = Math.max(1, Math.round(width * ratio));
      const h = Math.max(1, Math.round(height * ratio));
      if (surface.width !== w) surface.width = w;
      if (surface.height !== h) surface.height = h;
      const orbit = [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
      const distance = 1.75 + 4 / Math.max(0.3, zoom);
      const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const up = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
      gl.viewport(0, 0, w, h);
      gl.useProgram(program);
      gl.uniform2f(uniforms.resolution, w, h);
      gl.uniform3fv(uniforms.eye, inside ? [0, 0, 0.36] : orbit.map((value) => value * distance));
      gl.uniform3fv(uniforms.forward, orbit.map((value) => -value));
      gl.uniform3fv(uniforms.right, right);
      gl.uniform3fv(uniforms.up, up);
      const [background, low, mid, high] = palette;
      gl.uniform3fv(uniforms.background, color(background));
      gl.uniform3fv(uniforms.face, color(depth ? mid : low));
      gl.uniform3fv(uniforms.highlight, color(high));
      gl.uniform1f(uniforms.lens, (inside ? 0.86 / Math.sqrt(zoom) : 0.43) * Math.max(1, 0.85 * h / w));
      gl.uniform1i(uniforms.depth, depth);
      gl.uniform1f(uniforms.slice, slice / 100);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return surface;
    },
    dispose() {
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
