import { turingPattern } from '../diagrams/turing.js';
import { encodeLevels, encodeSize } from './color-ramp.js';
import { compileForCpu } from './glsl-to-js.js';
import { palettes } from './palettes.js';
import { patternSource, patternUniforms, shaderIndex } from './patterns/scenes.js';
import { toneTable } from './patterns/tones.js';
import { turingTileOf } from './patterns/turing-tiles.js';

const frameTime = 20; // ms for a coarse picture while the view moves
const sliceTime = 10; // ms per call for the fine picture at rest
const mostPixels = 1300000;

// Less than one level of noise hides the bands of dark gradients.
const noise = (x, y) => {
  const value = 52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1);
  return value - Math.floor(value) - 0.5;
};

// Draws the screen patterns in browsers without WebGL 2. The CPU runs the same shaders, with as
// many pixels as it can manage per frame while the view moves. At rest the full picture replaces
// this coarse one row by row. Has the interface of createWebGLRenderer().
export function createCanvasRenderer(canvas, { onReady } = {}) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  const coarse = document.createElement('canvas');
  const coarseContext = coarse.getContext('2d', { alpha: false });
  const shaders = new Map();
  let rest; // The view of the picture on display and the next row to refine.

  function shaderFor(pattern) {
    const index = shaderIndex(pattern);
    if (!shaders.has(index)) {
      shaders.set(index, { ...compileForCpu(`uniform vec2 uResolution;${patternSource(pattern)}`, 'paint'), pixelTime: 0.004 });
    }
    return shaders.get(index);
  }

  // Paints rows of a width × height picture until the time is up, at least one.
  function paintRows({ call, result }, { width, height, data }, row, time) {
    const start = performance.now(), side = Math.min(width, height);
    let y = row;
    do {
      const up = (0.5 * height - y - 0.5) / side;
      for (let x = 0, index = 4 * y * width; x < width; x++, index += 4) {
        call((x + 0.5 - 0.5 * width) / side, up);
        const shift = noise(x, y);
        for (let channel = 0; channel < 3; channel++) {
          data[index + channel] = encodeLevels[Math.round(encodeSize * Math.max(0, Math.min(1, result[channel])))] + shift;
        }
        data[index + 3] = 255;
      }
      y++;
    } while (y < height && performance.now() - start < time);
    return y;
  }

  function drawCoarse(shader, uniforms) {
    const { width, height } = canvas;
    const scale = Math.min(1, Math.sqrt(frameTime / shader.pixelTime / (width * height)));
    coarse.width = Math.max(1, Math.round(width * scale));
    coarse.height = Math.max(1, Math.round(height * scale));
    const image = coarseContext.createImageData(coarse.width, coarse.height);
    shader.set({ ...uniforms, uResolution: [coarse.width, coarse.height] });
    const start = performance.now();
    paintRows(shader, image, 0, Infinity);
    shader.pixelTime = Math.max(0.0001, (performance.now() - start) / (coarse.width * coarse.height));
    coarseContext.putImageData(image, 0, 0);
    context.imageSmoothingQuality = 'high';
    context.drawImage(coarse, 0, 0, width, height);
  }

  return {
    // Sizes the canvas for an area in CSS pixels. A picture to save tells its ratio.
    resize(width, height, scale = Math.min(window.devicePixelRatio || 1, Math.sqrt(mostPixels / (width * height)))) {
      const [columns, rows] = [width, height].map((side) => Math.max(1, Math.round(side * scale)));
      if (canvas.width === columns && canvas.height === rows) return;
      canvas.width = columns;
      canvas.height = rows;
      rest = undefined;
    },
    draw(aspect, phase, offsets, palette, pattern, moving = false) {
      const shader = shaderFor(pattern);
      const tile = pattern >= turingPattern && turingTileOf(pattern - turingPattern, onReady);
      const uniforms = { ...patternUniforms(aspect, phase, offsets), uTones: toneTable(palettes[palette]) };
      if (tile) uniforms.uTuring = tile.surface;
      const key = JSON.stringify([aspect, phase, offsets, palette, pattern]);
      if (moving || rest?.key !== key || rest.surface !== tile.surface) {
        drawCoarse(shader, uniforms);
        rest = { key, surface: tile.surface, row: 0 };
        return !moving;
      }
      if (rest.row < canvas.height) {
        rest.image ??= context.createImageData(canvas.width, canvas.height);
        shader.set({ ...uniforms, uResolution: [canvas.width, canvas.height] });
        const from = rest.row;
        rest.row = paintRows(shader, rest.image, from, sliceTime);
        context.putImageData(rest.image, 0, 0, 0, from, canvas.width, rest.row - from);
      }
      return rest.row < canvas.height || Boolean(tile.growing);
    },
    // The canvas keeps its picture.
    present() {},
    dispose() {},
  };
}
