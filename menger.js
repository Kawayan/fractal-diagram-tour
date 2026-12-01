const spongeFragment = `#version 300 es
precision highp float;
out vec4 pixel;
uniform vec2 resolution;
uniform vec3 eye, right, up, forward, background, face, highlight;
uniform float lens;
uniform int depth;

float scene(vec3 point) {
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
}

void main() {
  vec2 xy = (2.0 * gl_FragCoord.xy - resolution) / resolution.y;
  vec3 ray = normalize(forward + lens * (xy.x * right + xy.y * up));
  vec3 t1 = (-1.0 - eye) / ray;
  vec3 t2 = (1.0 - eye) / ray;
  vec3 nearBox = min(t1, t2);
  vec3 farBox = max(t1, t2);
  float distance = max(0.0, max(nearBox.x, max(nearBox.y, nearBox.z)));
  float end = min(farBox.x, min(farBox.y, farBox.z));
  for (int i = 0; i < 144; i++) {
    if (distance > end) break;
    vec3 point = eye + ray * distance;
    float stepSize = scene(point);
    if (stepSize < 0.00075) {
      vec2 d = vec2(0.0017, 0.0);
      vec3 normal = normalize(vec3(scene(point + d.xyy) - scene(point - d.xyy),
        scene(point + d.yxy) - scene(point - d.yxy), scene(point + d.yyx) - scene(point - d.yyx)));
      vec3 light = normalize(vec3(0.6, 0.9, 0.7));
      float diffuse = max(dot(normal, light), 0.0);
      float occlusion = clamp(scene(point + normal * 0.06) / 0.06, 0.0, 1.0);
      vec3 color = mix(face, highlight, diffuse * 0.82) * (0.30 + 0.70 * occlusion);
      pixel = vec4(mix(color, background, 0.11 * smoothstep(2.0, 6.0, distance)), 1.0);
      return;
    }
    distance += stepSize;
  }
  pixel = vec4(background * (1.0 - 0.24 * min(dot(xy, xy), 1.0)), 1.0);
}`;

export function createSpongeRenderer() {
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
  const fragment = compile(gl.FRAGMENT_SHADER, spongeFragment);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const names = ['resolution', 'eye', 'right', 'up', 'forward', 'background', 'face', 'highlight', 'lens', 'depth'];
  const uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  const color = (hex) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  return {
    draw(width, height, zoom, { yaw, pitch, depth, inside }, palette, preview) {
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      const ratio = Math.min(1, Math.sqrt((preview ? 85000 : 360000) / (width * height)));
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
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return surface;
    },
    dispose() {
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
