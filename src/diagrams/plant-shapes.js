import { createOutline } from '../rendering/outline.js';
import { smooth } from './smooth.js';

export const degree = Math.PI / 180;
export const turned = (angle, x = 1, y = 0) => {
  const cos = Math.cos(angle * degree), sin = Math.sin(angle * degree);
  return [x * cos - y * sin, x * sin + y * cos];
};
const beside = (angle) => [2 + turned(angle)[0], turned(angle)[1]];

// The plants of three L-systems, whose rules repeat one shoot: stems of the same length, and
// smaller shoots of the same kind at their ends. Places in a shoot are [along, to the left] in
// lengths of its first stem, seen in the direction of that stem.
//   x, y, length, heading   the root in exhibit units, the length of its first stem and the
//                direction of that in degrees; like this, five generations fit a square of side 2
//                around the origin
//   ratio, step  the next shoots are smaller by this ratio, and turn by multiples of this angle
//   shoots       [place, steps, the direction of the stem it grows from, seen from its own]
//   stems        lines of parts [from, to, angle at the start, angle at the end, widths of both]
//   stoutness    width of the first stem at its foot, in its lengths
//   leaves       [place, angle, size]
//   blade        outline of a leaf: both control points of one side, along and across
export const plants = [
  {
    // X → F+[[X]-X]-F[-FX]+X, F → FF, turning by 25°
    x: -0.2277141545248362, y: -1, length: 0.4042516190366753, heading: 90, ratio: 1 / 2, step: 25,
    shoots: [[[1, 0], 1, -25], [[1, 0], 0, 0], [beside(-25), -1, 0], [[2, 0], 1, -25]],
    stems: [[[[0, 0], [1, 0], 0, 0, 1, 0.8], [[1, 0], [2, 0], 0, 0, 0.8, 0.6]], [[[2, 0], beside(-25), -8, -25, 0.56, 0.5]]], stoutness: 0.105,
    leaves: [[[0.5, 0], 46, 1], [[0.85, 0], -44, 1.15], [[1.45, 0], -50, 1.15], [[1.7, 0], 40, 1], [[2.5, -0.21], 24, 1.1]],
    blade: [0.25, 0.36, 0.7, 0.26],
  },
  {
    // X → F[+X]F[-X]+X, F → FF, turning by 17°
    x: 0, y: -1, length: 0.5235080032114943, heading: 90, ratio: 1 / 2, step: 17,
    shoots: [[[1, 0], 1, -17], [[2, 0], -1, 17], [[2, 0], 1, -17]],
    stems: [[[[0, 0], [1, 0], 0, 0, 1, 0.8], [[1, 0], [2, 0], 0, 0, 0.8, 0.6]]], stoutness: 0.075,
    leaves: [[[0.2, 0], -20, 1.5], [[0.5, 0], 22, 1.6], [[0.9, 0], -24, 1.7], [[1.35, 0], 20, 1.5], [[1.7, 0], -18, 1.4]],
    blade: [0.3, 0.14, 0.65, 0.1],
  },
  {
    // X → F[-X]F[+FX]+X, F → F+F-, turning by 29°
    x: 1, y: -0.5148953317343231, length: 0.36352173694220036, heading: 148, ratio: 0.5 / Math.cos(14.5 * degree), step: 14.5,
    shoots: [[[1, 0], -3, 15.5], [beside(29), 1, -13.5], [[2, 0], 1, -42.5]],
    stems: [[[[0, 0], [1, 0], -28, -28, 1, 0.8], [[1, 0], [2, 0], -28, -28, 0.8, 0.6]], [[[2, 0], beside(29), -10, 1, 0.56, 0.5]]], stoutness: 0.12,
    leaves: [[[0.3, 0], -40, 1.1], [[0.6, 0], 44, 1.2], [[1.25, 0], -48, 1.2], [[1.55, 0], 40, 1.1], [[2.4, 0.15], 66, 1.1], [[2.6, 0.3], -14, 1]],
    blade: [0.35, 0.08, 0.9, 0.3],
  },
];

// The middle line of a stem in steps of [x, y, normal x, normal y, width, distance from its
// start in parts]: a smooth curve through the ends of its parts, in the given directions there.
const partSteps = 32, stepSize = 6;
function middleLine(parts, stoutness, start = 0) {
  const line = [];
  parts.forEach(([from, to, leaving, arriving, wide, narrow], part) => {
    const span = Math.hypot(to[0] - from[0], to[1] - from[1]), slope = turned(leaving, span), end = turned(arriving, span);
    for (let step = part && 1; step <= partSteps; step++) {
      const t = step / partSteps, s = 1 - t;
      const value = (axis) => s * s * (1 + 2 * t) * from[axis] + t * t * (1 + 2 * s) * to[axis] + s * t * (s * slope[axis] - t * end[axis]);
      const speed = (axis) => 6 * s * t * (to[axis] - from[axis]) + s * (s - 2 * t) * slope[axis] + t * (t - 2 * s) * end[axis];
      const length = Math.hypot(speed(0), speed(1));
      line.push(value(0), value(1), -speed(1) / length, speed(0) / length, stoutness * (wide + (narrow - wide) * t), start + part + t);
    }
  });
  return line;
}

// The stems of a shoot that comes from the direction `bend`, which bends the first one. That
// starts with a foot inside the stem before, so that it seems to grow out of it.
export const footLength = 0.24;
function stemLines({ stems, stoutness }, bend) {
  return stems.map(([first, ...others], stem) => {
    if (stem) return middleLine([first, ...others], stoutness, 2);
    const leaving = first[2] + 0.8 * (bend - first[2]), foot = [turned(bend, -footLength), first[0], bend, leaving, first[4], first[4]];
    return middleLine([foot, first.with(2, leaving), ...others], stoutness);
  });
}

// How far a whole shoot with this direction reaches from its foot to each side on the screen.
function extentOf(plant, heading) {
  const box = [-footLength, -footLength, footLength, footLength];
  const cover = (x, y, around = 0) => {
    box[0] = Math.min(box[0], x - around);
    box[1] = Math.min(box[1], y - around);
    box[2] = Math.max(box[2], x + around);
    box[3] = Math.max(box[3], y + around);
  };
  // No tip is farther from the foot than the sum of the longest ways of all generations.
  const reach = Math.max(...plant.shoots.map(([place]) => Math.hypot(...place))) / (1 - plant.ratio);
  const grow = (x, y, length, angle) => {
    if (length < 0.05) return cover(x, y, reach * length);
    for (const [place, turn, scale] of plant.leaves) {
      const [along, up] = turned(angle, ...place), [tipX, tipY] = turned(angle + turn, scale);
      cover(x + length * (along + tipX), y - length * (up + tipY));
    }
    for (const [place, turn] of plant.shoots) {
      const [along, up] = turned(angle, ...place);
      grow(x + length * along, y - length * up, length * plant.ratio, angle + turn * plant.step);
    }
  };
  grow(0, 0, 1, heading);
  return box;
}

// Every shoot of a plant is one of a few kinds: turned by a number of steps, and coming from one
// of two or three directions. Those of a kind only differ in their places and sizes, so all that
// follows from it is kept, for a first stem of length 1 and in directions of the screen.
const kinds = new Map();
export function kindOf(plant, steps, bend) {
  const name = `${plants.indexOf(plant)}:${steps}:${bend}`;
  if (kinds.has(name)) return kinds.get(name);
  const angle = plant.heading + steps * plant.step;
  const onScreen = (place) => {
    const [x, y] = turned(angle, ...place);
    return [x, -y];
  };
  let shoots;
  const kind = {
    name, angle, direction: turned(angle), bend, lines: stemLines(plant, bend), extent: extentOf(plant, angle),
    ends: [[2, 0], ...plant.stems.slice(1).map(([[, end]]) => end)].map(onScreen),
    leaves: plant.leaves.map(([place, turn, size]) => [...onScreen(place), ...turned(-angle - turn, 0.85 * size)]),
    // The shoots that grow from it, as [x, y, kind]. One that goes straight on along its stem lies
    // behind that, or it would seem to be split. All others are painted over their stem.
    get shoots() {
      if (!shoots) {
        const next = (list) => list.map(([place, turn, from]) => [...onScreen(place), kindOf(plant, steps + turn, from)]);
        const straight = ([, turn, from]) => !turn && !from;
        shoots = { behind: next(plant.shoots.filter(straight)), above: next(plant.shoots.filter((shoot) => !straight(shoot))) };
      }
      return shoots;
    },
  };
  kinds.set(name, kind);
  return kind;
}

// Where the light comes from on the screen.
export const lightX = -0.6, lightY = -0.8;

// The first and the last step of a stem that may be in the picture, for a shoot with its foot
// at (x, y) of it, or null where there are none.
export function stepsInSight(line, [cos, sin], length, { x, y, width, height }) {
  // The middle of the picture as the stem sees it, and the circle around it that holds all of it.
  const toX = (width / 2 - x) / length, toY = (y - height / 2) / length, along = toX * cos + toY * sin, left = toY * cos - toX * sin;
  const radius = Math.hypot(width, height) / (2 * length);
  let first = null, last;
  for (let index = 0; index + stepSize < line.length; index += stepSize) {
    const startX = line[index] - along, startY = line[index + 1] - left, wayX = line[index + stepSize] - line[index], wayY = line[index + stepSize + 1] - line[index + 1];
    const t = Math.max(0, Math.min(1, -(startX * wayX + startY * wayY) / (wayX * wayX + wayY * wayY)));
    if (Math.hypot(startX + t * wayX, startY + t * wayY) > radius + 0.5 * line[index + 4] + 0.001) continue;
    first ??= index;
    last = index + stepSize;
  }
  return first === null ? null : [first, last];
}

// Calls `add` with the outline of a stem, or of a stripe of it: a share of its width, shifted
// toward the light by another one where the stem faces it from the side. The stripe comes to a
// point in the foot, `rise` of the way up. The shadow, moved by (moveX, moveY), comes out from
// under the stem as that leaves the one before. Takes only every `stride`-th step of the line.
function traceStem(add, line, length, [cos, sin], stride, { share = 1, shift = 0, rise = 0, moveX = 0, moveY = 0 }, [first, last] = [0, line.length - stepSize]) {
  for (const side of [1, -1]) {
    for (let step = first; step <= last; step += stepSize * stride) {
      const index = side > 0 ? step : first + last - step, along = line[index], left = line[index + 1], from = line[index + 5];
      const normalX = line[index + 2] * cos - line[index + 3] * sin, normalY = -line[index + 2] * sin - line[index + 3] * cos;
      const width = length * line[index + 4] * smooth((from - rise) / (1 - rise)), moved = moveX || moveY ? smooth(2 * (from - 0.9)) : 0;
      const out = width * (0.5 * side * share + shift * (normalX * lightX + normalY * lightY));
      add(length * (along * cos - left * sin) + out * normalX + moved * moveX, -length * (along * sin + left * cos) + out * normalY + moved * moveY);
    }
  }
}

// The stems of a shoot with its foot at (0, 0) as a path, or a stripe of each. Of those much
// larger than the picture, `sight` gives { x, y, width, height }, with the place of the foot in
// the picture: they are placed there, and cut off around it.
export function stemPath({ lines, direction }, dot, length, stripe = {}, sight) {
  const size = length / dot, path = new Path2D();
  if (sight) {
    for (const line of lines) {
      const steps = stepsInSight(line, direction, length, sight), outline = createOutline(sight.width, sight.height);
      if (!steps) continue;
      traceStem((x, y) => outline.add(sight.x + x, sight.y + y), line, length, direction, 1, stripe, steps);
      path.addPath(outline.finish());
    }
    return path;
  }
  const stride = size > 600 ? 1 : size > 200 ? 2 : size > 60 ? 4 : size > 16 ? 8 : 16;
  for (const line of lines) {
    let drawing = false;
    traceStem((x, y) => {
      if (drawing) path.lineTo(x, y);
      else path.moveTo(x, y);
      drawing = true;
    }, line, length, direction, stride, stripe);
  }
  return path;
}
