import { diagrams } from '../diagrams/diagram-catalog.js';
import { flowCurve, flowOf } from '../diagrams/flows.js';
import { solidCamera } from '../view/solid-camera.js';
import { addGlow, addPoint, addThread, blurLight, createLightField, developLight, threadStride } from './light-threads.js';
import { createVeil } from './orbit-veil.js';

const movingTime = 7; // milliseconds that a picture in motion should take at most
const movingSizes = [1300000, 900000, 600000, 400000, 250000]; // pixels
const slice = 12; // milliseconds of work per frame at rest
const stripRows = 32; // the rows that are developed in one go at rest
const sameSpell = 200; // milliseconds between two calls that belong together
const veilTime = 700; // milliseconds of work after which the veil is finished
const veilDepth = 45; // threads across every pixel after which it is finished earlier
const veilLight = 0.3; // the light of the finished veil, if it were spread evenly
const threadLight = 0.62; // the light where the threads cover the picture once
const haloScale = 8; // CSS pixels per cell of the halo around the threads
const haloRadius = 2; // cells; the light reaches three times as far
const haloLight = 0.3; // the share of the light of the threads that the halo repeats
const outlineSteps = 400; // points of the path that stand for its outline

const smoothstep = (from, to, value) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// How much light a thread keeps at a depth behind the center: haze swallows the far side.
const haze = (depth) => 1.25 / (1 + 0.48 * (depth + 0.9)) ** 2;

// The camera for a picture of an orbit:
//   right, up, forward, distance   as in solid-camera.js
//   focal                          pixels per view unit at distance 1
//   middleX, middleY               where the center of the orbit appears
//   haze                           the light of a thread by its depth
function orbitCamera(name, { yaw, pitch, fitted = 0 }, zoom, points, width, height) {
  const { right, up, forward, distance, lens } = solidCamera(yaw, pitch, zoom);
  const focal = Math.min(height, width / (fitted ? diagrams[name].narrowAspect : 0.85)) / 0.54 * lens;
  const camera = { right, up, forward, distance, focal, middleX: width / 2, middleY: height / 2, haze };
  if (!fitted) return camera;
  // Moves the outline of the orbit to the middle of the picture. Closer in, where the outline
  // has left the picture, the view returns to the center of the orbit.
  let left = Infinity, bottom = Infinity, rightmost = -Infinity, top = -Infinity;
  for (let i = 0; i < points.length; i += 3 * Math.ceil(points.length / 3 / outlineSteps)) {
    const x = points[i], y = points[i + 1], z = points[i + 2];
    const scale = 1 / (distance + x * forward[0] + y * forward[1] + z * forward[2]);
    const across = scale * (x * right[0] + z * right[2]), upward = scale * (x * up[0] + y * up[1] + z * up[2]);
    left = Math.min(left, across);
    rightmost = Math.max(rightmost, across);
    bottom = Math.min(bottom, upward);
    top = Math.max(top, upward);
  }
  const fade = 1 - smoothstep(1.5, 3.5, Math.log2(zoom));
  camera.middleX -= fade * focal * (left + rightmost) / 2;
  camera.middleY += fade * focal * (bottom + top) / 2;
  return camera;
}

// Returns a function that draws the orbit of an exhibit from src/diagrams/flows.js as a thread of
// light, up to the playback position. `dot` is the number of canvas pixels per CSS pixel. It
// returns whether drawing the same view again would improve the picture: at rest, the veil of a
// far longer orbit gathers behind the finished path.
export function createTrajectoryRenderer(context, name) {
  let flow, points, times, tints, tintOf, threads;
  let movingSize = 1, late = 0; // the size in use, and how often it was too slow of late
  let field, halo, image, buffer, veil, worked, shown, drawnKey, projectedKey, camera, box;
  let pending; // the picture being developed: what developLight() needs, its next row, and `more`
  let called = -Infinity, calledSize; // when the last call was, and the size of its canvas
  let stride, last; // the threads use every stride-th point of the curve, up to this one
  let touched; // the cells of the halo that the path crosses
  let crowd, area; // how many threads cover a pixel on average, and how many pixels they cover

  function follow(newFlow) {
    flow = newFlow;
    ({ points, times, tints, tintOf } = flowCurve(flow));
    threads = new Float32Array(threadStride * times.length);
    projectedKey = undefined;
  }

  // Projects the path and finds the part of the picture that it covers.
  function project(options, zoom, dot, width, height) {
    camera = orbitCamera(name, options, zoom, points, width, height);
    const { right, up, forward, distance, focal, middleX, middleY } = camera;
    const cell = haloScale * dot, { width: columns, height: rows } = halo;
    let left = Infinity, top = Infinity, rightmost = -Infinity, bottom = -Infinity, cells = 0, ink = 0;
    touched.fill(0);
    last = Math.floor((times.length - 1) / stride);
    for (let i = 0, from = 0, to = 0; i <= last; i++, from += 3 * stride, to += threadStride) {
      const x = points[from], y = points[from + 1], z = points[from + 2];
      const depth = x * forward[0] + y * forward[1] + z * forward[2], scale = focal / (distance + depth);
      const across = middleX + scale * (x * right[0] + z * right[2]);
      const down = middleY - scale * (x * up[0] + y * up[1] + z * up[2]);
      threads[to] = across;
      threads[to + 1] = down;
      // Nearer threads are wider, more than perspective alone would make them.
      const wide = 1.4 / (1 + 0.3 * depth) ** 2, reach = dot * (wide < 1.05 ? 1.05 : wide > 3 ? 3 : wide);
      threads[to + 2] = reach;
      threads[to + 4] = tints[i * stride];
      if (across < left) left = across;
      if (across > rightmost) rightmost = across;
      if (down < top) top = down;
      if (down > bottom) bottom = down;
      if (i && across > 0 && across < width && down > 0 && down < height) {
        const steps = (across - threads[to - threadStride]) ** 2 + (down - threads[to - threadStride + 1]) ** 2;
        ink += Math.sqrt(steps) * reach;
        const place = (down / cell | 0) * columns + (across / cell | 0);
        cells += 1 - touched[place];
        touched[place] = 1;
      }
    }
    area = Math.max(cells, columns * rows / 50) * cell * cell;
    crowd = ink / area;
    const margin = (3 * haloRadius + 1) * cell;
    box = [Math.max(0, Math.floor(left - margin)), Math.max(0, Math.floor(top - margin)),
      Math.min(width, Math.ceil(rightmost + margin)), Math.min(height, Math.ceil(bottom + margin))];
  }

  // Sets the light of the path up to a time and returns its last point. The part travelled last
  // is the brightest; the trail behind it fades, but not away. At the end of the playback
  // everything is equally bright.
  function lightUp(progress) {
    const { forward } = camera;
    // The more threads share a pixel, the less light each of them gives.
    const each = threadLight / (0.3 + crowd);
    const even = smoothstep(0.96, 1, progress);
    let end = 0;
    for (; end <= last && times[end * stride] <= progress; end++) {
      const at = 3 * end * stride;
      const depth = points[at] * forward[0] + points[at + 1] * forward[1] + points[at + 2] * forward[2];
      let light = each * haze(depth);
      if (even < 1) {
        const age = progress - times[end * stride];
        light *= even + (1 - even) * (age > 0.15 ? 0.62 : 0.62 + 1.6 * Math.exp(-age * 45) + 3 * Math.exp(-age * 400));
      }
      threads[end * threadStride + 3] = light;
    }
    return end - 1;
  }

  // The halo is the same path in a coarse field, blurred.
  function addHalo(end, dot) {
    const cell = haloScale * dot, { width, height } = field;
    for (let i = 1, at = threadStride; i <= end; i++, at += threadStride) {
      const x = threads[at], y = threads[at + 1];
      if (x < 0 || x > width || y < 0 || y > height) continue;
      const across = x - threads[at - threadStride], down = y - threads[at - threadStride + 1];
      // The light of a piece of the thread, spread over one cell.
      const light = haloLight * threads[at + 3] * threads[at + 2] * Math.sqrt(across * across + down * down) / (cell * cell);
      addPoint(halo, x / cell + 1, y / cell + 1, light, threads[at + 4]);
    }
    blurLight(halo, haloRadius);
  }

  function drawPath(progress, dot) {
    field.values.fill(0, 2 * field.width * box[1], 2 * field.width * Math.max(box[1], box[3]));
    halo.values.fill(0);
    const end = lightUp(progress);
    addThread(field, threads, 0, end);
    addHalo(end, dot);
    if (progress < 1 && end >= 0) {
      const at = end * threadStride, glow = 1 - smoothstep(0.985, 1, progress);
      addGlow(field, threads[at], threads[at + 1], 5 * dot, 14 * glow, threads[at + 4]);
      addGlow(field, threads[at], threads[at + 1], 24 * dot, 0.8 * glow, threads[at + 4]);
    }
  }

  function show() {
    const { canvas } = context, { width, height } = image;
    if (width === canvas.width && height === canvas.height) {
      context.putImageData(image, 0, 0);
      return;
    }
    buffer ??= document.createElement('canvas');
    if (buffer.width !== width || buffer.height !== height) {
      buffer.width = width;
      buffer.height = height;
    }
    buffer.getContext('2d', { alpha: false }).putImageData(image, 0, 0);
    context.imageSmoothingQuality = 'high';
    context.drawImage(buffer, 0, 0, canvas.width, canvas.height);
  }

  function resize(width, height, dot) {
    if (field?.width === width && field.height === height) return;
    field = createLightField(width, height);
    halo = createLightField(Math.ceil(width / (haloScale * dot)) + 3, Math.ceil(height / (haloScale * dot)) + 3);
    touched = new Uint8Array(halo.width * halo.height);
    image = context.createImageData(width, height);
    projectedKey = undefined;
  }

  // Develops the pending picture for some milliseconds, and shows it once it is complete.
  function develop(palette, milliseconds) {
    const end = performance.now() + milliseconds;
    if (pending.palette !== palette) Object.assign(pending, { palette, row: 0 });
    do {
      const rows = [pending.row, Math.min(field.height, pending.row + stripRows)];
      developLight(image, field, palette, { ...pending.layers, rows });
      pending.row = rows[1];
    } while (pending.row < field.height && performance.now() < end);
    if (pending.row < field.height) return true;
    show();
    const { more } = pending;
    pending = undefined;
    return more;
  }

  // Slower devices get a smaller picture while it moves, enlarged to the canvas.
  function pace(spent, pixels) {
    late = spent > movingTime ? late + 1 : spent < 0.45 * movingTime ? late - 0.1 : 0.9 * late;
    if (late > 2) {
      // A step down takes about a quarter off the time.
      for (let time = spent; time > movingTime && movingSize < movingSizes.length - 1; time *= 0.75) movingSize++;
      late = 0;
    } else if (late < -4 && movingSize && movingSizes[movingSize] < pixels) {
      movingSize--;
      late = 0;
    }
  }

  // Follows the long orbit for a slice, and sets the next picture that is worth showing.
  function extendVeil(started, layers, dot) {
    const { width, height } = field;
    if (!veil) {
      veil = createVeil(flow, tintOf, camera, width, height, dot);
      worked = shown = 0;
    }
    veil.extend(slice);
    worked += performance.now() - started;
    const depth = veil.ink / area; // threads across a pixel
    const more = worked < veilTime && depth < veilDepth;
    // Developing a large picture takes longer than a slice, and later slices change less.
    if (more && worked <= 1.3 * shown) return;
    shown = worked;
    const veilShare = veilLight * smoothstep(0, 250, worked) / depth;
    pending = { layers: { ...layers, box: [0, 0, width, height], veil: veil.field, veilShare }, row: 0, more };
  }

  return ({ zoom, options, palette, moving, dot: canvasDot }) => {
    const started = performance.now(), { canvas } = context, size = `${canvas.width},${canvas.height}`;
    // While a picture is developed, the one before stays on the canvas. After a pause, that may
    // be another exhibit, and after a change of its size, the canvas is empty.
    const patient = !moving && started - called < sameSpell && size === calledSize;
    calledSize = size;
    const ratio = moving ? Math.min(1, Math.sqrt(movingSizes[movingSize] / (canvas.width * canvas.height))) : 1, dot = canvasDot * ratio;
    resize(Math.max(1, Math.round(canvas.width * ratio)), Math.max(1, Math.round(canvas.height * ratio)), dot);
    if (flowOf(name, options) !== flow) follow(flowOf(name, options));
    const { yaw, pitch, fitted, progress } = options, { width, height } = field;
    // In motion, longer pieces of the path do, as long as they are too small to look straight.
    stride = moving && zoom < 4 ? 2 : 1;
    const cameraKey = [width, height, zoom, yaw, pitch, fitted, stride].join(), key = `${cameraKey},${progress}`;
    const fresh = key !== drawnKey || cameraKey !== projectedKey;
    if (fresh) {
      drawnKey = key;
      if (cameraKey !== projectedKey) {
        field.values.fill(0);
        projectedKey = cameraKey;
        project(options, zoom, dot, width, height);
      }
      drawPath(progress, dot);
    }
    const layers = { halo, haloScale: haloScale * dot };
    if (moving || fresh || (progress < 1 && !pending)) {
      veil = undefined;
      pending = { layers: { ...layers, box }, row: 0, more: !moving && progress === 1 };
    }
    if (!pending) extendVeil(started, layers, dot);
    const more = !pending || develop(palette, patient ? slice - (performance.now() - started) : Infinity);
    called = performance.now();
    if (moving) pace(called - started, canvas.width * canvas.height);
    return more;
  };
}
