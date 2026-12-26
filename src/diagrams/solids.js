import { createShaderSurface } from '../rendering/shader-surface.js';
import { outlineCenter, solidCamera, solidMagnification } from '../view/solid-camera.js';
import { samplePair } from './sample-sequence.js';
import { develop, studioLight } from './solid-light.js';
import { pathBounces, pathShader, quickShader } from './solid-shaders.js';
import { solidShapes } from './solid-shapes.js';

// How many levels deeper a view goes than the view at zoom 1. A new level appears within a
// small part of the zoom, so that at most places all holes have their full size.
function deeper(ratio, magnification) {
  const levels = Math.max(0, Math.log(magnification / 1.5) / Math.log(ratio));
  const whole = Math.floor(levels), part = Math.min(1, Math.max(0, (levels - whole - 0.35) / 0.3));
  return whole + part * part * (3 - 2 * part);
}

const pathSamples = 256; // the most light paths of a pixel at rest
const pathUniforms = (index) => {
  const bounces = Array.from({ length: pathBounces }, (_, bounce) => bounce);
  return {
    uWays: bounces.flatMap((bounce) => samplePair(index, 3 * bounce)),
    uLamps: bounces.flatMap((bounce) => samplePair(index, 3 * bounce + 1)),
    uTurns: bounces.map((bounce) => samplePair(index, 3 * bounce + 2)[0] > 2 / 3 ? 1 : 0),
    uGrain: 0.04,
  };
};

// Draws all solids on one canvas of its own.
export function createSolidRenderer() {
  const canvas = document.createElement('canvas');
  const surface = createShaderSurface(canvas, { develop });
  const shaders = new Map();
  const blank = document.createElement('canvas');
  blank.width = blank.height = 1;
  function shadersOf(name) {
    if (!shaders.has(name)) {
      shaders.set(name, { quick: surface.createShader(quickShader(name)), path: surface.createShader(pathShader(name)) });
    }
    return shaders.get(name);
  }
  return {
    // Draws a solid for a width × height area. Returns a canvas with the picture, to be
    // stretched over the area, whether drawing the same view again would improve it, and
    // whether the solid is in it.
    draw(name, { width, height, zoom, options: { yaw, pitch, depth, inside = 0, slice = 0, fitted = 0 }, palette, moving }) {
      surface.resize(width, height);
      const camera = solidCamera(yaw, pitch, zoom);
      if (inside) camera.eye = [0, 0, 0.36];
      const { ratio, levels, cut, corners } = solidShapes[name];
      const magnification = inside ? Math.sqrt(zoom) : solidMagnification(zoom), extra = deeper(ratio, magnification);
      const { quick, path } = shadersOf(name);
      const lens = (inside ? 0.86 / Math.sqrt(zoom) : 0.43 / camera.lens) * Math.max(1, (fitted ? 0.95 : 0.85) * height / width);
      const more = surface.draw(quick, {
        uEye: camera.eye, uForward: camera.forward, uRight: camera.right, uUp: camera.up,
        uLens: lens, uShift: fitted && corners && !inside ? outlineCenter(corners, camera, lens, zoom) : [0, 0],
        uLevels: cut ? depth && depth + extra : levels(depth, magnification), uDeeper: extra + inside,
        uSlice: slice / 100, uInside: inside, ...studioLight(palette, camera, inside),
      }, { moving, fine: { shader: path, samples: pathSamples, uniforms: pathUniforms } });
      if (quick.ready()) return { image: canvas, more, ready: true };
      // The canvas still shows the solid before this one while the shader is compiled.
      const context = blank.getContext('2d');
      context.fillStyle = palette.geometry[0];
      context.fillRect(0, 0, 1, 1);
      return { image: blank, more, ready: false };
    },
    // Whether the GPU still works on the last picture.
    get busy() { return surface.busy; },
    dispose() {
      surface.dispose();
    },
  };
}
