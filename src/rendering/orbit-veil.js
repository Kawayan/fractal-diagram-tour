import { createOrbit } from '../diagrams/flows.js';
import { addThread, createLightField, threadStride } from './light-threads.js';

const batchSize = 2048; // points
const pieceLength = 6; // pixels

// The attractor behind the path on display: a far longer stretch of the same orbit, drawn with
// faint threads until they join into veils. It is added in slices, so that nothing has to wait
// for it. `camera` is described in trajectory-renderer.js.
export function createVeil(flow, tintOf, camera, width, height, dot) {
  const field = createLightField(width, height);
  const orbit = createOrbit(flow);
  const batch = new Float32Array(batchSize * threadStride);
  const start = new Float64Array(3), startSpeed = new Float64Array(3), stop = new Float64Array(3), stopSpeed = new Float64Array(3);
  const { right, up, forward, distance, focal, middleX, middleY, haze } = camera;
  const reach = 1.25 * dot;
  let count = 0, ink = 0;

  // The coordinates seen from the camera: right, up and away.
  function turn(place, seen, offset) {
    const x = place[0], y = place[1], z = place[2];
    seen[0] = right[0] * x + right[2] * z;
    seen[1] = up[0] * x + up[1] * y + up[2] * z;
    seen[2] = forward[0] * x + forward[1] * y + forward[2] * z + offset;
  }

  function flush() {
    if (count > 1) addThread(field, batch, 0, count - 1);
    count = 0;
  }

  function add(x, y, z, tint) {
    const at = count++ * threadStride, scale = focal / z;
    batch[at] = middleX + scale * x;
    batch[at + 1] = middleY - scale * y;
    batch[at + 2] = reach;
    batch[at + 3] = haze(z - distance);
    batch[at + 4] = tint;
  }

  return {
    field,
    // The pixels covered so far by all threads in the picture together.
    get ink() {
      return ink;
    },
    // Follows the orbit for some milliseconds.
    extend(milliseconds) {
      const end = performance.now() + milliseconds;
      do {
        for (let round = 0; round < 200; round++) {
          orbit.advance();
          turn(orbit.from, start, distance);
          turn(orbit.to, stop, distance);
          const length = Math.sqrt((stop[0] - start[0]) ** 2 + (stop[1] - start[1]) ** 2 + (stop[2] - start[2]) ** 2);
          const scale = focal / Math.min(start[2], stop[2]), size = length * scale;
          // Steps that lie outside the picture with room to spare are not worth projecting.
          const x0 = middleX + focal / start[2] * start[0], y0 = middleY - focal / start[2] * start[1];
          if (x0 < -2 * size || x0 > width + 2 * size || y0 < -2 * size || y0 > height + 2 * size) {
            flush();
            continue;
          }
          ink += length * focal / start[2] * reach;
          turn(orbit.leaving, startSpeed, 0);
          turn(orbit.arriving, stopSpeed, 0);
          const parts = Math.min(64, Math.max(1, Math.ceil(size / (pieceLength * dot))));
          const pace = Math.sqrt((orbit.leaving[0] + orbit.arriving[0]) ** 2 + (orbit.leaving[1] + orbit.arriving[1]) ** 2
            + (orbit.leaving[2] + orbit.arriving[2]) ** 2) / 2;
          if (count + parts + 1 > batchSize) flush();
          const tint = tintOf(pace);
          if (!count) add(start[0], start[1], start[2], tint);
          for (let part = 1; part <= parts; part++) {
            const t = part / parts, u = 1 - t;
            const a = (1 + 2 * t) * u * u, b = t * u * u, c = t * t * (3 - 2 * t), d = -t * t * u;
            add(a * start[0] + b * startSpeed[0] + c * stop[0] + d * stopSpeed[0],
              a * start[1] + b * startSpeed[1] + c * stop[1] + d * stopSpeed[1],
              a * start[2] + b * startSpeed[2] + c * stop[2] + d * stopSpeed[2], tint);
          }
        }
        flush();
      } while (performance.now() < end);
    },
  };
}
