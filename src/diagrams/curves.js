import { curveFrame, curveTable } from './curve-rules.js';
import { grownGenerations, walkCurve } from './curve-walk.js';
import { visitKochTriangles } from './koch-curve.js';
import { colorSteps, figureColors } from '../rendering/figure-colors.js';
import { addFalloff, addGlow, paintSpark, strokeBands } from '../rendering/light.js';
import { createOutline } from '../rendering/outline.js';
import { smooth } from './smooth.js';
import { createRounder, createStrands, paintCords, strokeAll } from '../rendering/strands.js';

export { getExhibitPath } from './curve-rules.js';

// Curves made of one line. The chosen generation shows as it is while the whole curve is in
// view. Closer up, further generations grow out of it in place, so there is detail at every
// zoom level.

// How each curve is drawn:
//   density  segments across the picture once more generations grow in
//   width    line width as a share of the length of a segment
//   round    how much of each half segment a corner takes, from 0 for sharp corners to 1
//   octave   generations after which the colors along the curve repeat at a smaller scale
//   ground   width of the quiet band under the line as a share of the length of a segment,
//            for curves that show a body when these bands join
//   bands    whether bands at growing distances surround the line, like those along a coast on a
//            sea chart, and contours the same for the inside
//   layers   whether the areas that each generation adds get tones of their own
//   lace     whether lines shine through each other where they cross, instead of being solid cords
const styles = {
  dragon: { density: 45.2, width: 0.38, round: 1, octave: 4, ground: 1.42 },
  gosper: { density: 46, width: 0.5, round: 1, octave: 1, ground: 1.16 },
  hilbert: { density: 40, width: 0.56, round: 0.8, octave: 2 },
  moore: { density: 40, width: 0.56, round: 0.8, octave: 2 },
  peano: { density: 40, width: 0.56, round: 0.8, octave: 1 },
  levy: { density: 34, width: 0.4, round: 1, octave: 4, lace: true, bands: true },
  kochline: { density: 120, width: 0.5, round: 0, octave: 1, layers: true, bands: true },
  terdragon: { density: 40, width: 0.44, round: 1, octave: 2, ground: 1.2 },
  arrowhead: { density: 80, width: 0.62, round: 1, octave: 2, bands: true, contours: true },
  minkowski: { density: 64, width: 0.55, round: 0, octave: 1, bands: true, contours: true },
  kochisland: { density: 64, width: 0.45, round: 0, octave: 1, bands: true, contours: true },
};
const colorIndex = (position) => Math.max(0, Math.min(colorSteps - 1, Math.floor(position * colorSteps)));

// Which generations a picture shows (see `grownGenerations`), and how many doublings larger than
// the picture the curve is. `unit` is the length of a unit of the curve's coordinates in it.
export function curveStage(name, generation, { width, height, unit }) {
  const { width: curveWidth, height: curveHeight } = curveFrame(name, generation);
  const zoom = Math.max(0, Math.log2(Math.max(curveWidth * unit / width, curveHeight * unit / height) / 0.9));
  return { zoom, ...grownGenerations(zoom, curveTable(name).ratio, generation, styles[name].density) };
}

// The line that is drawn, in canvas pixels:
//   walk      passes the visible part of it to a pen (see `walkCurve`), with other options if given
//   longest   the length of its first pieces, and `segment` that of the last ones
//   lengthOf  the length of the pieces of a depth
//   round     how much of each half segment a corner takes now
function projectCurve({ name, options: { generation, progress }, width, height, dot, unit, project }, { grown, growth, readiness }) {
  const table = curveTable(name), { edges, count, ratio, firstGeneration } = table, { octave, round } = styles[name];
  const roots = curveFrame(name, generation).pieces.map(([x, y, dx, dy]) => [...project(x, y), dx * unit, -dy * unit]);
  const depth = generation - firstGeneration + grown, longest = Math.hypot(roots[0][2], roots[0][3]);
  const lengthOf = (depth) => longest * ratio ** depth, segment = lengthOf(depth + growth);
  return {
    table, roots, depth, growth, segment, longest, lengthOf,
    // New vertices start right on the old ones, or on the edges between them.
    round: round * (1 - readiness * (edges ? 1 - 1 / count : 1)),
    walk: (pen, options) => walkCurve({
      table, roots, depth, growth, progress, octave, octaves: 0, width, height, margin: 1.5 * segment + 12 * dot, ...options,
    }, pen),
  };
}

// The line for a band that reaches this far around it.
function coarsePath({ table: { ratio }, walk, depth, longest, lengthOf }, reach) {
  const coarse = Math.max(0, Math.min(depth, Math.floor(Math.log(0.75 * reach / longest) / Math.log(ratio))));
  const path = new Path2D();
  let drawing = false;
  walk({
    vertex(x, y) {
      if (drawing) path.lineTo(x, y);
      else path.moveTo(x, y);
      drawing = true;
    },
    skip() {},
    end() { drawing = false; },
  }, { depth: coarse, growth: 0, margin: reach + lengthOf(coarse) });
  return path;
}

// The area inside a closed line, or between an open one and the straight way back to its start.
function areaPath({ width, height }, { walk, roots, round, table: { closed } }, options) {
  const outline = createOutline(width, height);
  // The line has round corners, and so has the area beside it.
  const pen = round ? createRounder(outline.add, round) : { vertex: outline.add, from() {}, end() {}, lift() {} };
  walk({ ...pen, skip: outline.add }, { progress: 1, ...options });
  if (!closed) {
    const [x, y, dx, dy] = roots.at(-1);
    outline.add(x + dx, y + dy);
  }
  return outline.finish();
}

// Every generation of the Koch curve adds smaller triangles to the last one. Painted from the
// finest to the coarsest, each keeps its own tone, and large ones are pyramids in the light.
function paintKochLayers(frame, curve, colors) {
  const { context, width, height, dot } = frame, { depth, growth, roots: [[x, y, dx, dy]], lengthOf } = curve;
  const toneOf = (level) => (-Math.log2(lengthOf(level) / Math.min(width, height)) - 0.5) / 7;
  for (let level = depth + (growth > 0); level > 0; level--) {
    context.fillStyle = colors.layer(toneOf(level));
    context.fill(areaPath(frame, curve, level > depth ? {} : { depth: level, growth: 0 }));
  }
  const shown = context.globalAlpha;
  // The faces of the pyramids by generation and by the light they get.
  const faces = new Map();
  let steepest = depth;
  while (lengthOf(steepest) < 8 * dot) steepest--;
  visitKochTriangles((level, corners) => {
    const middle = [0, 1].map((axis) => (corners[0][axis] + corners[1][axis] + corners[2][axis]) / 3);
    corners.forEach(([fromX, fromY], index) => {
      const [toX, toY] = corners[(index + 1) % 3];
      const light = Math.round(16 * (0.6 * (toY - fromY) - 0.8 * (toX - fromX)) / lengthOf(level));
      const key = `${level}:${light}`;
      if (!faces.has(key)) faces.set(key, { level, light, path: new Path2D() });
      const outline = createOutline(width, height);
      for (const corner of [corners[index], [toX, toY], middle]) outline.add(...corner);
      faces.get(key).path.addPath(outline.finish());
    });
  }, x + dx, y + dy, -dx, -dy, steepest, [0, 0, width, height]);
  for (const { level, light, path } of faces.values()) {
    context.globalAlpha = shown * smooth((lengthOf(level) / dot - 8) / 16);
    context.fillStyle = colors.layer(toneOf(level), 0.95 + 0.3 * light / 16);
    context.fill(path);
  }
}

// The body of a closed line, or both sides of an open one, with contours at growing distances
// if it has them.
function paintBody(frame, curve, colors, contours) {
  const { context, width, height, dot } = frame, { roots, table: { closed } } = curve, area = areaPath(frame, curve);
  context.fillStyle = contours ? colors.layer(0.05) : colors.inner;
  context.fill(area, 'evenodd');
  if (!contours) return;
  context.save();
  context.clip(area, 'evenodd');
  strokeBands(frame, (part) => colors.layer(0.07 + 0.17 * part), (reach) => coarsePath(curve, reach));
  context.restore();
  if (closed) return;
  // The straight way back.
  const [[startX, startY]] = roots, [x, y, dx, dy] = roots.at(-1), straight = createOutline(width, height);
  straight.add(startX, startY);
  straight.add(x + dx, y + dy);
  context.strokeStyle = colors.layer(0.42);
  context.lineWidth = 1.2 * dot;
  context.stroke(straight.finish());
}

// The square that a curve through cells fills.
function paintSquare({ context, width, height }, { roots }, color) {
  const xs = roots.map(([x]) => x), ys = roots.map(([, y]) => y), half = Math.hypot(roots[0][2], roots[0][3]) / 2;
  const left = Math.max(-40, Math.min(...xs) - half), top = Math.max(-40, Math.min(...ys) - half);
  const right = Math.min(width + 40, Math.max(...xs) + half), bottom = Math.min(height + 40, Math.max(...ys) + half);
  context.fillStyle = color;
  context.fillRect(left, top, right - left, bottom - top);
}

export function drawExhibitPath(frame) {
  const { context, name, options: { generation, progress }, dot, palette } = frame;
  const { width: thickness, octave, ground, bands, contours, layers, lace } = styles[name];
  const stage = curveStage(name, generation, frame), curve = projectCurve(frame, stage);
  const { segment, table: { edges, ratio, closed } } = curve;
  const colors = figureColors(palette);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  if (bands) strokeBands(frame, colors.around, (reach) => coarsePath(curve, reach));

  const strands = createStrands(curve.round, dot, name === 'terdragon' ? 0.444 : undefined);
  const tip = curve.walk({
    ...strands,
    vertex: (x, y, position) => strands.vertex(x, y, colorIndex(position)),
    skip() {},
  }, { octaves: stage.zoom / (-Math.log2(ratio) * octave) });

  const lineWidth = Math.max(1.1 * dot, Math.min(thickness * segment, 26 * dot));
  if (ground) strokeAll(context, strands.paths, colors.ground, Math.max(Math.min(ground * segment, 70 * dot), 1.8 * lineWidth));
  if (!edges) paintSquare(frame, curve, colors.deep);
  // Areas show up as the pen completes the line.
  context.globalAlpha = smooth((progress - 0.9) / 0.1);
  if (context.globalAlpha > 0) {
    if (layers) paintKochLayers(frame, curve, colors);
    else if (closed || contours) paintBody(frame, curve, colors, contours);
  }
  context.globalAlpha = 1;
  if (lace) {
    // Where lines cross, the lighter one shows, so the round ends where the colors change leave
    // no spots.
    context.globalCompositeOperation = 'lighten';
    strokeAll(context, strands.paths, colors.line, lineWidth);
    context.globalCompositeOperation = 'source-over';
  } else paintCords(frame, strands.paths, colors, lineWidth);
  addFalloff(frame);
  if (tip) paintSpark(frame, tip.x, tip.y, Math.max(3 * dot, 0.55 * lineWidth), colors.line[colorIndex(tip.position)]);
  addGlow(frame);
}
