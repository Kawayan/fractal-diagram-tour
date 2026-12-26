import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { lightSteps, linearShadesOf } from './shades.js';
import { smooth } from './smooth.js';

// Regular tilings {p, q} of the Poincaré disk: p-gons meeting q at each vertex. Each
// p-gon splits into 2p right triangles with angles π/p at its center and π/q at a vertex.
// A point is folded into the triangle at the disk center by reflecting it in the sides
// through the center and inverting it in the circle that carries the polygon edge.

export const hyperbolicTilings = [
  { label: '七角形 {7,3}', p: 7, q: 3 },
  { label: '五角形 {5,4}', p: 5, q: 4 },
  { label: '四角形 {4,6}', p: 4, q: 6 },
  { label: '八角形 {8,3}', p: 8, q: 3 },
  { label: '三角形 {3,7}', p: 3, q: 7 },
];

// The edge circle is orthogonal to the unit circle (d² = 1 + r²) and meets the line at
// angle π/p from the center at angle π/q: d sin(π/p) = r cos(π/q). The sine and cosine of
// π/p describe the other side of the triangle through the center.
export function edgeCircle(p, q) {
  const sin = Math.sin(Math.PI / p), cosQ = Math.cos(Math.PI / q);
  const center = cosQ / Math.sqrt(cosQ * cosQ - sin * sin);
  return { center, radius: center * sin / cosQ, sin, cos: Math.cos(Math.PI / p) };
}

// Points close to the rim need many reflections, and all points of a small view need the
// same ones to begin with. Joins these into one map of the plane. For an offset d from the
// middle (x, y) of the view it gives (ax + i ay) + (bx + i by) d / (1 + (cx + i cy) d),
// where d is mirrored first if the orientation is -1. Its derivative carries directions
// along. `reach` is the distance of the corners of the view from its middle.
export function commonReflections(x, y, reach, { center, radius, sin, cos }) {
  const map = { ax: x, ay: y, bx: 1, by: 0, cx: 0, cy: 0, inversions: 0, orientation: 1 };
  const mirror = () => {
    map.ay = -map.ay;
    map.by = -map.by;
    map.cy = -map.cy;
    map.orientation = -map.orientation;
  };
  const cos2 = 1 - 2 * sin * sin, sin2 = 2 * sin * cos;
  for (;;) {
    const bend = 1 - Math.hypot(map.cx, map.cy) * reach;
    if (bend <= 0) return map;
    const size = Math.hypot(map.bx, map.by) * reach / bend;
    const above = map.ay * cos - map.ax * sin;
    if (map.ay + size < 0) mirror();
    else if (above > size) {
      mirror();
      [map.ax, map.ay] = [map.ax * cos2 - map.ay * sin2, map.ax * sin2 + map.ay * cos2];
      [map.bx, map.by] = [map.bx * cos2 - map.by * sin2, map.bx * sin2 + map.by * cos2];
    } else if (above + size <= 0 && Math.hypot(map.ax - center, map.ay) + size < radius) {
      mirror();
      const dx = map.ax - center, square = dx * dx + map.ay * map.ay;
      // The reciprocal of the distance from the center of the circle.
      const rx = dx / square, ry = -map.ay / square;
      const qx = map.bx * rx - map.by * ry, qy = map.bx * ry + map.by * rx;
      map.ax = center + radius * radius * rx;
      map.ay = radius * radius * ry;
      map.bx = -radius * radius * (qx * rx - qy * ry);
      map.by = -radius * radius * (qx * ry + qy * rx);
      map.cx += qx;
      map.cy += qy;
      map.inversions++;
    } else return map;
  }
}

// Folds a point into the central triangle. The rim of the disk is one more mirror, in which
// points outside are reflected first. The result is written to `folded`:
//   x, y          the folded point
//   inversions    how many edges lie between the point and the central polygon
//   orientation   -1 if the number of reflections is odd, else 1
//   turnX, turnY  the direction in the picture that the folding turns into the x axis
// The last four go on from the values given, if some reflections were made before.
export function foldHyperbolic(x, y, { center, radius, sin, cos }, folded, inversions = 0, orientation = 1, turnX = 1, turnY = 0) {
  const sin2 = 2 * sin * cos, cos2 = 1 - 2 * sin * sin, radius2 = radius * radius;
  // (turnX, turnY) is the first column of the matrix of all reflections in reverse order.
  // The second one is perpendicular to it, on the side that the orientation tells.
  const away2 = x * x + y * y;
  if (away2 > 1) {
    const a = 1 - 2 * x * x / away2, b = -2 * orientation * x * y / away2, turned = a * turnX - b * turnY;
    turnY = a * turnY + b * turnX;
    turnX = turned;
    orientation = -orientation;
    x /= away2;
    y /= away2;
  }
  for (const last = inversions + 400; ;) {
    for (;;) {
      if (y < 0) {
        y = -y;
        orientation = -orientation;
      }
      const above = y * cos - x * sin;
      if (above <= 0) break;
      x += 2 * above * sin;
      y -= 2 * above * cos;
      const b = orientation * sin2, turned = cos2 * turnX - b * turnY;
      turnY = cos2 * turnY + b * turnX;
      turnX = turned;
      orientation = -orientation;
    }
    const dx = x - center, distance2 = dx * dx + y * y;
    if (distance2 >= radius2 || inversions === last) break;
    const a = 1 - 2 * dx * dx / distance2, b = -2 * orientation * dx * y / distance2, turned = a * turnX - b * turnY;
    turnY = a * turnY + b * turnX;
    turnX = turned;
    orientation = -orientation;
    const factor = radius2 / distance2;
    x = center + dx * factor;
    y *= factor;
    inversions++;
  }
  folded.x = x;
  folded.y = y;
  folded.inversions = inversions;
  folded.orientation = orientation;
  folded.turnX = turnX;
  folded.turnY = turnY;
  return folded;
}

// The tiles are domes of enamel over engraved metal, set between golden wires and lit from
// the upper left.
const lamp = [-0.42, 0.56, Math.sqrt(1 - 0.42 ** 2 - 0.56 ** 2)];

export function renderHyperbolic(job, { left, top, step }, isCurrent) {
  const { p, q } = hyperbolicTilings[job.options.tiling] ?? hyperbolicTilings[0];
  const side = edgeCircle(p, q);
  const { center, radius } = side;
  const inradius = Math.acosh(Math.cos(Math.PI / q) / Math.sin(Math.PI / p));
  const wire = 0.055 * Math.min(1, inradius);
  const apothem = center - radius;
  // Rays engraved from the middle of a tile to its corners and edges.
  const rays = 2 * p * Math.round(28 / p);
  const { rising, falling, ink } = linearShadesOf(job.palette);
  const folded = {}, color = [0, 0, 0];

  function pick(table, lightness, weight) {
    const at = 3 * Math.max(0, Math.min(lightSteps, Math.round(lightness * lightSteps)));
    color[0] += weight * table[at];
    color[1] += weight * table[at + 1];
    color[2] += weight * table[at + 2];
  }

  // The color of the folded point, where a pixel is this long in the hyperbolic plane.
  function paint(pixel) {
    const { x: fx, y: fy, inversions, orientation, turnX, turnY } = folded;
    const scale = 1 / (1 - fx * fx - fy * fy), dx = fx - center;
    const edge = Math.asinh((dx * dx + fy * fy - radius * radius) * scale / radius);
    // The folded point as an offset from the middle of its tile, in the axes of the picture.
    const hand = orientation * fy;
    const u = (fx * turnX - hand * turnY) / apothem, v = (fx * turnY + hand * turnX) / apothem;
    const away = Math.sqrt(u * u + v * v), slope = 0.55, length = Math.sqrt(1 + slope * slope * away * away);
    const light = (lamp[2] + slope * (u * lamp[0] + v * lamp[1])) / length;
    // The dome mirrors the lamp as a small bright spot inside a soft one.
    const spot = Math.sqrt((u + 0.36) ** 2 + (v - 0.47) ** 2);
    const glint = 0.12 * Math.max(0, 1 - 2.6 * spot) ** 2 + 0.17 * smooth((0.13 - spot) / 0.09);
    const depth = Math.min(1, inversions / 5);
    const tone = inversions === 0 ? 0.74 : inversions & 1 ? 0.5 - 0.1 * depth : 0.62 - 0.16 * depth;
    const meniscus = 0.1 * Math.exp(-Math.max(0, edge - wire) / (0.12 * inradius));
    // The rays fade out before they get finer than the pixels.
    const width = 2 * Math.PI * away * 2 * apothem * scale / rays / pixel;
    const engraving = width > 2 ? 0.035 * smooth((width - 2) / 5) * Math.cos(rays * Math.atan2(fy, fx)) * Math.min(1, 2.4 * away) : 0;
    const shade = tone * (0.35 + 0.8 * light) - meniscus + glint + engraving;
    const cover = Math.max(0, Math.min(1, (wire - edge) / pixel + 0.5)) * Math.min(1, 2 * wire / pixel);
    color[0] = color[1] = color[2] = 0;
    pick(inversions & 1 ? rising : falling, shade, 1 - cover);
    if (cover > 0) {
      // The wire is round: it faces the lamp on one side.
      const across = Math.min(1, edge / wire), direction = dx * turnX - hand * turnY, rise = dx * turnY + hand * turnX;
      const facing = (across * (direction * lamp[0] + rise * lamp[1]) / Math.hypot(direction, rise)) + Math.sqrt(1 - across * across) * lamp[2];
      pick(rising, 0.42 + 0.56 * Math.max(0, facing), cover);
    }
    return color;
  }

  // Tiles smaller than a pixel turn into the mean color of the tiles far from the center.
  const mean = [0, 0, 0], samples = 1500;
  for (let index = 0; index < samples; index++) {
    const away = Math.tanh(4 + index / samples), angle = index * 2.399963;
    foldHyperbolic(away * Math.cos(angle), away * Math.sin(angle), side, folded);
    paint(1e-9).forEach((value, channel) => { mean[channel] += value / samples; });
  }
  const rim = [0, 1, 2].map((channel) => rising[3 * Math.round(0.86 * lightSteps) + channel]);

  const middleColumn = (job.width - 1) / 2, middleRow = (job.height - 1) / 2;
  const middleX = left + middleColumn * step, middleY = top - middleRow * step;
  const common = commonReflections(middleX, middleY, (Math.hypot(middleColumn, middleRow) + 1) * step, side);
  const { ax, ay, bx, by, cx, cy } = common;

  return renderPixels(job, (columns, rows, start, end, light) => {
    for (let point = start; point < end; point++) {
      const offsetX = (columns[point] - middleColumn) * step, offsetY = (middleRow - rows[point]) * step;
      const x = middleX + offsetX, y = middleY + offsetY;
      const square = x * x + y * y, at = 3 * point;
      // The circle at infinity is a line as thin as the other rims.
      const line = 0.75 * Math.max(0, 1 - Math.abs(Math.sqrt(square) - 1) / step / 1.1 / job.dot);
      const pixel = 2 * step / Math.abs(1 - square), outside = square >= 1;
      // The table around the disk mirrors it, but only close to the rim.
      const shine = outside ? 0.22 * Math.exp(-8 * (Math.sqrt(square) - 1)) : 1;
      const share = shine < 0.003 ? 0 : smooth(1.2 - 1.6 * pixel / inradius);
      if (share > 0) {
        const dy = common.orientation * offsetY;
        const lower = 1 + cx * offsetX - cy * dy, lowerY = cx * dy + cy * offsetX, size = lower * lower + lowerY * lowerY;
        const upper = bx * offsetX - by * dy, upperY = bx * dy + by * offsetX;
        // The direction of the derivative (bx + i by) / (lower + i lowerY)².
        const px = lower * lower - lowerY * lowerY, py = -2 * lower * lowerY;
        const turnX = bx * px - by * py, turnY = -common.orientation * (bx * py + by * px), unit = 1 / Math.sqrt(turnX * turnX + turnY * turnY);
        foldHyperbolic(ax + (upper * lower + upperY * lowerY) / size, ay + (upperY * lower - upper * lowerY) / size,
          side, folded, common.inversions, common.orientation, turnX * unit, turnY * unit);
        paint(pixel);
      }
      for (let channel = 0; channel < 3; channel++) {
        const tiles = share * color[channel] + (1 - share) * mean[channel];
        light[at + channel] = (outside ? ink[channel] + shine * tiles : tiles) * (1 - line) + line * rim[channel];
      }
    }
  }, isCurrent);
}
