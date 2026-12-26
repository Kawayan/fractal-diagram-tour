import { turingPattern } from '../diagrams/turing.js';
import { palettes } from './palettes.js';
import { patternSource, patternUniforms, shaderIndex } from './patterns/scenes.js';
import { toneTable } from './patterns/tones.js';
import { turingTileOf } from './patterns/turing-tiles.js';
import { createShaderSurface } from './shader-surface.js';

const mainSource = /* glsl */ `
void main() {
  vec2 screen = (gl_FragCoord.xy + uJitter - 0.5 * uResolution) * pixelSize();
  pixel = vec4(clamp(paint(screen), 0.0, 1.0), 1.0);
}
`;

// Calls onReady when a picture that was drawn before its data was complete can be drawn better.
export function createWebGLRenderer(canvas, { onReady } = {}) {
  const surface = createShaderSurface(canvas);
  const { gl } = surface;
  // Each pattern compiles only its own shader, when it is first shown.
  const shaders = new Map();

  function shaderFor(pattern) {
    const index = shaderIndex(pattern);
    if (!shaders.has(index)) shaders.set(index, surface.createShader(patternSource(pattern) + mainSource));
    return shaders.get(index);
  }

  // Keeps a table of numbers on the GPU until another one takes its place.
  function createTableTexture() {
    let texture;
    let shown;
    return (table) => {
      if (shown === table) return texture;
      if (texture) gl.deleteTexture(texture);
      texture = gl.createTexture();
      shown = table;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, table.width, table.height, 0, gl.RGBA, gl.FLOAT, table.data);
      for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
      for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
      return texture;
    };
  }

  const toneTexture = createTableTexture();
  const turingTexture = createTableTexture();

  return {
    resize(width, height, ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5000000 / (width * height)))) {
      surface.resize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
    },
    // Returns whether drawing the same view again would improve the picture.
    draw(aspect, phase, offsets, palette, pattern, moving = false) {
      const textures = { uTones: toneTexture(toneTable(palettes[palette])) };
      const tile = pattern >= turingPattern && turingTileOf(pattern - turingPattern, onReady);
      if (tile) textures.uTuring = turingTexture(tile.surface);
      const more = surface.draw(shaderFor(pattern), patternUniforms(aspect, phase, offsets), { moving, textures });
      return more || Boolean(tile.growing);
    },
    // Whether the shader of the last pattern is compiled. Until then the canvas keeps its picture.
    get ready() { return surface.ready; },
    get busy() { return surface.busy; },
    present: surface.present,
    dispose: surface.dispose,
  };
}
