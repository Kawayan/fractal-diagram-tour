// Draws full-canvas fragment shaders with WebGL 2.
//
// A shader writes linear light. Its picture is averaged in a float texture and encoded for
// the display afterwards. While the view moves, one sample per pixel is drawn, with fewer
// pixels on a GPU that cannot keep up. At rest, further samples at shifted positions smooth
// the edges, in parts small enough to leave the page responsive. A second, costlier shader
// can then take over: its samples are averaged on their own and fade in as they add up.

import { encodeSource } from './display-encoder.js';
import { createShaderProgram } from './shader-program.js';

const frameWork = 9; // ms of GPU time for a picture of a moving view
const refineTime = 7000; // ms after which a slow GPU stops at the samples it has
const enoughTime = 1100; // ms after which the costly shader stops at a round number of samples
const longTime = 1800; // ms after which it stops at the fewest samples
const enoughSamples = 32; // samples that cover a pixel and the light evenly enough to stop
const fewestSamples = 16; // the least that will do, and the step from one even number to the next
const patience = 700; // ms for one sample of the costly shader; slower GPUs do without it
const plainSamples = 6; // samples of the first shader before the costly one takes over
const stripRows = 8; // the height of the strips that the parts of a sample consist of

// The offset of a sample from the pixel center, from a sequence that covers the pixel evenly
// and starts at the center.
const jitter = (sample) => [0.7548776662466927, 0.5698402909980532].map((ratio) => (0.5 + sample * ratio) % 1 - 0.5);

// The share of the costly shader on the display. Its first samples still show the traces of
// single light rays, so it fades in with the number of samples.
function fineShare(count, total) {
  const part = Math.min(1, count / Math.min(total, fewestSamples));
  return part * part * (3 - 2 * part);
}

// Creates the surface of a canvas.
//   develop   GLSL of a function `vec3 develop(vec3 light)` that turns the averaged light
//             into the light of the display, like the curve of a film
export function createShaderSurface(canvas, { develop = 'vec3 develop(vec3 light) { return light; }' } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('WebGL 2 unavailable');
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const fullFloat = gl.getExtension('EXT_color_buffer_float');
  const float = fullFloat ?? gl.getExtension('EXT_color_buffer_half_float');
  const plainFormat = float ? gl.RGBA16F : gl.SRGB8_ALPHA8;
  // Averages of many samples need the precision of full floats.
  const fineFormat = fullFloat && gl.getExtension('EXT_float_blend') ? gl.RGBA32F : plainFormat;
  const shaders = new Set();
  // The targets of the drawings: front is on display, back takes a picture that is to
  // replace it, and fine the average of the costly shader.
  const targets = {};
  let shown; // The size of the part of the front target on display.
  let rest; // The picture being refined and what is known about it.
  let fence;
  let ready = false;
  let query;

  function createShader(source) {
    const shader = createShaderProgram(gl, source);
    shaders.add(shader);
    return shader;
  }

  const encoder = createShaderProgram(gl, encodeSource(develop), { header: '' });

  // The texture for an average of samples, as large as the canvas, with its framebuffer.
  function targetOf(name) {
    const { width, height } = canvas;
    const target = targets[name] ??= { framebuffer: gl.createFramebuffer() };
    if (target.width === width && target.height === height) return target;
    if (target.texture) gl.deleteTexture(target.texture);
    Object.assign(target, { texture: gl.createTexture(), width, height });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, name === 'fine' ? fineFormat : plainFormat, width, height);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, filter, name === 'fine' ? gl.NEAREST : gl.LINEAR);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
    if (gl.getError() === gl.OUT_OF_MEMORY) throw new Error('WebGL out of memory');
    return target;
  }

  // Adds one sample per pixel to the average in a target that holds `index` samples of a
  // width × height picture. offset is the place of the sample in the pixel. A sample can be
  // drawn in several parts, each made of strips spread over the picture, so that all parts
  // take about the same time.
  function sample(target, shader, uniforms, { textures, width, height, index, offset, part = 0, parts = 1 }) {
    Object.values(textures).forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    const units = Object.fromEntries(Object.keys(textures).map((name, unit) => [name, unit]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.SCISSOR_TEST);
    if (index) {
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, 1 / (index + 1));
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    }
    shader.use({ ...uniforms, ...units, uResolution: [width, height], uJitter: offset, uSample: index });
    const strip = parts > 1 ? stripRows : height;
    for (let row = part * strip; row < height; row += parts * strip) {
      gl.scissor(0, row, width, Math.min(strip, height - row));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  }

  function present() {
    if (!shown) return;
    const { front, fine } = targets;
    const share = rest?.fineSamples ? fineShare(rest.fineSamples, rest.fine.samples) : 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    [front, share ? fine : front].forEach(({ texture }, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    encoder.use({ uPicture: 0, uFine: 1, uShare: share, uFinished: Number(!rest?.more), uResolution: [canvas.width, canvas.height],
      uPart: [shown.width / front.width, shown.height / front.height] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // The targets must not stay bound as textures while they are drawn to.
    for (const unit of [gl.TEXTURE1, gl.TEXTURE0]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  // Draws a picture of a moving view, and sets the size of the next ones from its GPU time.
  // A result takes a few frames to arrive, so one measurement runs at a time.
  function timed(shader, pixels, limit, drawPicture) {
    if (query && gl.getQueryParameter(query.object, gl.QUERY_RESULT_AVAILABLE)) {
      const ms = gl.getQueryParameter(query.object, gl.QUERY_RESULT) / 1e6;
      if (!gl.getParameter(clock.GPU_DISJOINT_EXT) && ms > 0) {
        const { pixels: current } = query.shader;
        const wanted = Math.min(query.limit, query.pixels * Math.min(6, frameWork / ms));
        query.shader.pixels = Math.max(30000, wanted < current ? wanted : 0.4 * current + 0.6 * wanted);
      }
      gl.deleteQuery(query.object);
      query = undefined;
    }
    if (!clock || query) return drawPicture();
    query = { object: gl.createQuery(), shader, pixels, limit };
    gl.beginQuery(clock.TIME_ELAPSED_EXT, query.object);
    drawPicture();
    gl.endQuery(clock.TIME_ELAPSED_EXT);
  }

  function setFence(work) {
    if (fence) gl.deleteSync(fence.sync);
    fence = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), waits: 0, ...work };
    gl.flush();
  }

  // Whether the GPU still works on what the last frame gave it, without waiting for it.
  function gpuBusy() {
    if (!fence) return false;
    if (gl.clientWaitSync(fence.sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
      fence.waits++;
      return true;
    }
    const { shader, work, waits } = fence;
    if (work) shader.paceRest(work, waits);
    gl.deleteSync(fence.sync);
    fence = undefined;
    return false;
  }

  // Whether the costly shader can take over. One that does not compile is done without.
  function costlyReady() {
    if (!rest.fine) return false;
    try {
      return rest.fine.shader.ready();
    } catch (error) {
      console.warn('Drawing without the costly shader.', error);
      rest.fine = undefined;
      return false;
    }
  }

  // The next sample of the picture at rest, if there is one that can be drawn now.
  function nextSample() {
    const { shader, samples, total } = rest;
    if (samples >= Math.min(total, plainSamples) && costlyReady()) {
      const { fine, fineSamples: index } = rest;
      return index < fine.samples ? { shader: fine.shader, target: 'fine', index, extra: fine.uniforms(index) } : undefined;
    }
    // The first full picture replaces a smaller one on display only once it is complete.
    const target = samples || (shown.width === canvas.width && shown.height === canvas.height) ? 'front' : 'back';
    return samples < total ? { shader, target, index: samples } : undefined;
  }

  function complete({ target }) {
    if (target === 'fine') {
      rest.fineSamples++;
      return;
    }
    rest.samples++;
    if (target === 'back') [targets.front, targets.back] = [targets.back, targets.front];
    shown = { width: canvas.width, height: canvas.height };
  }

  // Works on the picture at rest for about one frame. Returns whether there is more to do.
  function refine() {
    const { width, height } = canvas;
    let next = rest.next ?? nextSample();
    // The costly shader may still be compiling.
    if (!next) return Boolean(rest.fine && !costlyReady());
    const { shader } = next;
    if (next.target === 'fine') rest.fineStart ??= performance.now();
    const time = performance.now() - (rest.fineStart ?? rest.start);
    const budget = shader.work;
    let work = 0;
    do {
      // Parts are at most a quarter of what fits in the frame, so that the frame gets filled.
      if (!rest.part) rest.parts = Math.max(1, Math.min(Math.ceil(4 / budget), Math.ceil(height / stripRows)));
      sample(targetOf(next.target), shader, { ...rest.uniforms, ...next.extra }, {
        textures: rest.textures, width, height, index: next.index, offset: jitter(next.index), part: rest.part, parts: rest.parts,
      });
      work += 1 / rest.parts;
      rest.part = (rest.part + 1) % rest.parts;
      if (!rest.part) {
        complete(next);
        const { fineSamples } = rest, least = time > longTime ? fewestSamples : enoughSamples;
        const enough = time > enoughTime && fineSamples >= least && fineSamples % fewestSamples === 0;
        next = enough ? undefined : nextSample();
      }
    } while (next?.shader === shader && work + 1 / rest.parts <= budget);
    setFence({ shader, work });
    rest.next = next;
    if (rest.part && next.target === 'fine' && !next.index && time > patience) {
      Object.assign(rest, { fine: undefined, part: 0 });
      rest.next = nextSample();
    }
    // A sample that has begun is finished, or its strips would show.
    if (time > refineTime && rest.samples && !rest.part) return false;
    return Boolean(rest.next ?? (rest.fine && !rest.fineSamples && !costlyReady()));
  }

  return {
    gl,
    // Compiles the source of a fragment shader in the background and returns it for draw().
    // ready() of the result tells when it can draw, and throws if it does not compile.
    createShader,
    // Whether the last draw() has drawn something.
    get ready() { return ready; },
    // Whether the GPU still works on the last picture. Every draw() presents what there is, so
    // a loop that is not paced by the display has to wait, or it asks for more than gets done.
    get busy() { return gpuBusy(); },
    // Presents the finished picture again, for reading the canvas in the same task.
    present,
    // The largest side a picture can have.
    maxSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    resize(width, height) {
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      shown = rest = undefined;
    },
    // Draws one frame. Returns whether calling again with the same arguments would complete
    // or improve the picture.
    //   moving     the view changes, so one sample per pixel and perhaps fewer pixels do
    //   textures   by the names of their samplers
    //   samples    how many samples of the shader are averaged at rest
    //   fine       { shader, samples, uniforms(index) }: a costly shader that takes over at
    //              rest. It gets the same uniforms and those of each of its samples. samples
    //              is the most that are drawn; a slower GPU stops earlier. Its alpha is a mark
    //              that is nearly equal for neighboring pixels whose light may be mixed.
    draw(shader, uniforms, { moving = false, textures = {}, samples = float ? 16 : 1, fine } = {}) {
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      // Until the shader is compiled, the last picture stays.
      ready = shader.ready() && encoder.ready();
      if (!ready) return true;
      const { width, height } = canvas;
      const key = JSON.stringify(uniforms);
      const same = rest?.shader === shader && rest.key === key && Object.entries(textures).every(([name, texture]) => rest.textures[name] === texture);
      if (same && !moving) {
        if (rest.more && !gpuBusy()) rest.more = refine();
        present();
        return rest.more;
      }
      if (moving && !clock && fence) shader.paceFrame(!gpuBusy(), width * height);
      const ratio = Math.min(1, Math.sqrt(shader.pixels / (width * height)));
      shown = { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
      timed(shader, shown.width * shown.height, width * height,
        () => sample(targetOf('front'), shader, uniforms, { textures, ...shown, index: 0, offset: jitter(0) }));
      rest = {
        shader, uniforms, key, textures, start: performance.now(), part: 0,
        samples: ratio === 1 ? 1 : 0, total: samples, fine: float ? fine : undefined, fineSamples: 0,
      };
      rest.more = rest.samples < samples || Boolean(rest.fine);
      present();
      setFence({ shader });
      return !moving && rest.more;
    },
    dispose() {
      for (const { program } of [encoder, ...shaders]) gl.deleteProgram(program);
      shaders.clear();
      for (const { texture, framebuffer } of Object.values(targets)) {
        gl.deleteTexture(texture);
        gl.deleteFramebuffer(framebuffer);
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
