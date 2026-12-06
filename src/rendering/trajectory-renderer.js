import { flows, flowTrajectory } from '../diagrams/flows.js';
import { solidCamera } from '../view/solid-camera.js';

function packedColor(hex) {
  const rgb = Number.parseInt(hex.slice(1), 16);
  return 0xff000000 | (rgb & 255) << 16 | (rgb & 0xff00) | rgb >>> 16;
}

function drawSegment(pixels, width, height, x0, y0, x1, y1, radius, color) {
  // Walk along the dominant axis and blend the pixels along the narrow cross-section.
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  let first = steep ? y0 : x0, last = steep ? y1 : x1;
  let startHeight = steep ? x0 : y0, endHeight = steep ? x1 : y1;
  if (first > last) {
    [first, last] = [last, first];
    [startHeight, endHeight] = [endHeight, startHeight];
  }
  const majorSize = steep ? height : width;
  const minorSize = steep ? width : height;
  const firstPixel = Math.max(0, Math.round(first));
  const lastPixel = Math.min(majorSize - 1, Math.round(last));
  if (firstPixel > lastPixel || Math.min(startHeight, endHeight) >= minorSize + radius ||
    Math.max(startHeight, endHeight) < -radius) return;

  const slope = first === last ? 0 : (endHeight - startHeight) / (last - first);
  const red = color & 255, green = (color >>> 8) & 255, blue = (color >>> 16) & 255;
  const reach = radius + 0.5;
  for (let u = firstPixel; u <= lastPixel; u++) {
    const center = startHeight + (Math.min(last, Math.max(first, u)) - first) * slope;
    const min = Math.max(0, Math.ceil(center - reach));
    const max = Math.min(minorSize - 1, Math.floor(center + reach));
    for (let v = min; v <= max; v++) {
      const index = steep ? u * width + v : v * width + u;
      const coverage = Math.min(1, reach - Math.abs(center - v));
      if (coverage >= 1) {
        pixels[index] = color;
        continue;
      }
      const previous = pixels[index];
      const r = Math.round(red * coverage + (previous & 255) * (1 - coverage));
      const g = Math.round(green * coverage + ((previous >>> 8) & 255) * (1 - coverage));
      const b = Math.round(blue * coverage + ((previous >>> 16) & 255) * (1 - coverage));
      pixels[index] = 0xff000000 | b << 16 | g << 8 | r;
    }
  }
}

// Draws the trajectory of a flow from src/diagrams/flows.js in perspective, up to the
// playback position, with three depth bands of the palette.
export function createTrajectoryRenderer(context, name) {
  const vertices = flowTrajectory(name);
  const { center, scale: unit, axes: [acrossAxis, upAxis, intoAxis] } = flows[name];
  const projected = new Float32Array(vertices.length);
  let cameraKey;
  let cachedEnd;
  let cachedPalette;
  let image;
  let pixels;
  let dirty;

  return (zoom, { yaw, pitch, progress }, palette, preview) => {
    const { width, height } = context.canvas;
    const stride = preview ? 4 : 1;
    const lastPoint = (vertices.length / 3 - 1) / stride;
    if (!image || image.width !== width || image.height !== height) {
      image = context.createImageData(width, height);
      pixels = new Uint32Array(image.data.buffer);
    }
    const key = [width, height, zoom, yaw, pitch, stride];
    if (!cameraKey || key.some((value, index) => value !== cameraKey[index])) {
      cameraKey = key;
      cachedEnd = undefined;
      const { forward, right, up, distance } = solidCamera(yaw, pitch, zoom);
      const focalLength = Math.min(height, width / 0.85) / 0.54;
      for (let i = 0; i <= lastPoint * 3; i += 3) {
        const x = (vertices[i * stride + acrossAxis] - center[acrossAxis]) * unit;
        const y = (vertices[i * stride + upAxis] - center[upAxis]) * unit;
        const z = (vertices[i * stride + intoAxis] - center[intoAxis]) * unit;
        const depth = x * forward[0] + y * forward[1] + z * forward[2];
        const scale = focalLength / (distance + depth);
        projected[i] = width / 2 + scale * (x * right[0] + z * right[2]);
        projected[i + 1] = height / 2 - scale * (x * up[0] + y * up[1] + z * up[2]);
        projected[i + 2] = depth;
      }
    }

    const end = Math.floor(progress * lastPoint);
    const radius = Math.max(0.58, Math.min(width, height) / 1080);
    if (end !== cachedEnd || palette !== cachedPalette) {
      cachedEnd = end;
      cachedPalette = palette;
      const [background, ...colors] = palette.slice(0, 4).map(packedColor);
      let left = width, top = height, right = -1, bottom = -1;
      for (let i = 0; i <= 3 * end; i += 3) {
        left = Math.min(left, projected[i]);
        top = Math.min(top, projected[i + 1]);
        right = Math.max(right, projected[i]);
        bottom = Math.max(bottom, projected[i + 1]);
      }
      const margin = radius + 1;
      const x0 = Math.max(0, Math.floor(left - margin));
      const y0 = Math.max(0, Math.floor(top - margin));
      const x1 = Math.min(width, Math.ceil(right + margin));
      const y1 = Math.min(height, Math.ceil(bottom + margin));
      dirty = [x0, y0, x1 - x0, y1 - y0];
      for (let row = y0; row < y1; row++) pixels.fill(background, row * width + x0, row * width + x1);
      for (const [band, color] of colors.entries()) {
        for (let i = 3; i <= 3 * end; i += 3) {
          const depth = (projected[i - 1] + projected[i + 2]) / 2;
          const segmentBand = depth > 0.25 ? 0 : depth > -0.25 ? 1 : 2;
          if (segmentBand === band) {
            drawSegment(pixels, width, height, projected[i - 3], projected[i - 2],
              projected[i], projected[i + 1], radius, color);
          }
        }
      }
    }

    context.fillStyle = palette[0];
    context.fillRect(0, 0, width, height);
    if (dirty[2] > 0 && dirty[3] > 0) context.putImageData(image, 0, 0, ...dirty);
    if (end < lastPoint) {
      context.save();
      context.fillStyle = palette[3];
      context.beginPath();
      context.arc(projected[3 * end], projected[3 * end + 1], 5.2 * radius, 0, 2 * Math.PI);
      context.fill();
      context.restore();
    }
  };
}
