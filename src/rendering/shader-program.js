// Shaders that fill a canvas, as WebGL 2 programs that know how much work the GPU can take.

const vertexSource = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

const fragmentHeader = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uResolution;
uniform vec2 uJitter;
uniform int uSample;
out vec4 pixel;
`;

const firstPixels = 60000; // the size of the first picture, before the speed of the shader is known
const usualPixels = 1600000; // up to this size, pictures that are in time may grow quickly

// Compiles a fragment shader in the background where the browser can.
export function createShaderProgram(gl, source, { header = fragmentHeader } = {}) {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const program = gl.createProgram();
  const parts = [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, header + source]].map(([type, text]) => {
    const part = gl.createShader(type);
    gl.shaderSource(part, text);
    gl.compileShader(part);
    gl.attachShader(program, part);
    return part;
  });
  gl.linkProgram(program);
  let setters; // by the names of the uniforms, once the shader is compiled
  let late = 0, onTime = 0;
  const shader = {
    program,
    pixels: firstPixels, // The size of a picture of a moving view.
    work: 0.5, // How many samples are drawn in a frame at rest.
    tooMuch: Infinity, // How many of them did not fit in a frame.
    // Whether the shader can draw. Throws if it does not compile.
    ready() {
      if (setters) return true;
      if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const logs = [gl.getProgramInfoLog(program), ...parts.map((part) => gl.getShaderInfoLog(part))];
        throw new Error(logs.filter(Boolean).join('\n') || 'WebGL context lost');
      }
      for (const part of parts) gl.deleteShader(part);
      const byType = {
        [gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv',
        [gl.INT]: 'uniform1iv', [gl.BOOL]: 'uniform1iv', [gl.SAMPLER_2D]: 'uniform1iv',
      };
      setters = new Map(Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) }, (_, index) => {
        const { name, type } = gl.getActiveUniform(program, index);
        const location = gl.getUniformLocation(program, name);
        return [name.replace('[0]', ''), (value) => gl[byType[type]](location, typeof value === 'number' ? [value] : value)];
      }));
      return true;
    },
    // Makes the shader the current one and sets those of the values that it uses.
    use(uniforms) {
      gl.useProgram(program);
      for (const [name, value] of Object.entries(uniforms)) setters.get(name)?.(value);
    },
    // Sets the size of moving pictures where the GPU does not tell how long it takes: the
    // last picture was ready in time for the next frame, or it was not.
    paceFrame(inTime, limit) {
      if (inTime) {
        late = 0;
        const known = shader.pixels >= usualPixels;
        if (++onTime < (known ? 40 : 2)) return;
        onTime = 0;
        shader.pixels = Math.min(limit, shader.pixels * (known ? 1.25 : 2));
      } else {
        onTime = 0;
        if (++late < 3) return;
        late = 0;
        shader.pixels = Math.max(30000, Math.min(limit, shader.pixels) * 0.7);
      }
    },
    // Lets the work of a frame at rest grow until it takes most of the frame. waits is the
    // number of frames that it was late.
    paceRest(work, waits) {
      if (waits) {
        shader.tooMuch = work;
        shader.work = Math.max(0.01, 0.8 * work / waits);
      } else {
        // The load of the GPU changes, so try a little more now and then.
        shader.tooMuch *= 1.08;
        shader.work = Math.min(1.4 * work, 0.85 * shader.tooMuch);
      }
    },
  };
  return shader;
}
