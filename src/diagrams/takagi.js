import { figureColors } from '../rendering/figure-colors.js';
import { addFalloff, addGlow, strokeBands } from '../rendering/light.js';
import { smooth } from './smooth.js';
import { fromViewFixed, toViewFixed, viewUnit } from '../view/classic-view.js';
import { grownGenerations } from './curve-walk.js';

// The corners of the graph in fixed-point view coordinates, relative to the middle of the picture.
// The graph is 1 wide and 2/3 high, and lies around the origin of the exhibit.
function graphFrame({ x, y, level }) {
  const size = viewUnit << level;
  return { size, left: -size / 2n - x, right: size / 2n - x, bottom: -size / 3n - y, top: size / 3n - y };
}

// The partial sums on screen, in canvas pixels. Each term adds a triangle on every straight piece
// of the last sum, half as wide and high as those of the term before. The pieces are followed
// in fixed point until they are at most a few times wider than the picture, and from there on in
// canvas pixels, as long as they are wider than `finest`:
//   first     the number of terms that the coarsest sum has
//   sums      the vertices [x, y, ...] of every sum from that one on, to `terms` terms and, with
//             `growth` above 0, one more whose triangles are still that share of their height
//   faces     for the same sums, a path under the pieces of every slope
export function takagiSums({ view, width, height, factor, yScale, projectFixed }, { terms, growth = 0, margin, finest }) {
  const { size, left, bottom } = graphFrame(view), count = terms + (growth > 0);
  const halfWidth = toViewFixed((width / 2 + margin) / factor);
  const coarsest = 8n * halfWidth;
  // Pieces as [x, y at the start, y at the end], all of the same width.
  let pieces = [[left, bottom, bottom]], wide = size, first = 0;
  const onScreen = ([x]) => x <= halfWidth && x + wide >= -halfWidth;
  pieces = pieces.filter(onScreen);
  while (wide > coarsest && first < terms) {
    wide /= 2n;
    first++;
    pieces = pieces.flatMap(([x, y1, y2]) => {
      const middle = (y1 + y2) / 2n + wide;
      return [[x, y1, middle], [x + wide, middle, y2]];
    }).filter(onScreen);
  }

  const sums = Array.from({ length: count + 1 - first }, () => []);
  const faces = sums.map(() => new Map());
  function addFace(level, slope, x1, y1, x2, y2, depth) {
    if (!faces[level].has(slope)) faces[level].set(slope, new Path2D());
    const path = faces[level].get(slope);
    path.moveTo(x1, y1);
    path.lineTo(x2, y2);
    path.lineTo(x2, y2 + depth);
    path.lineTo(x1, y1 + depth);
  }
  // A piece of the sum with `first + level` terms: `slope` is that of the sum, a whole number.
  function follow(level, x, y1, y2, across, slope) {
    sums[level].push(x + across, y2);
    if (level === sums.length - 1) return;
    const top = Math.min(y1, y2) - across * yScale * 2 / 3;
    if (across < finest || top > height + margin || Math.max(y1, y2) < -margin) {
      for (let deeper = level + 1; deeper < sums.length; deeper++) sums[deeper].push(x + across, y2);
      return;
    }
    const half = across / 2, rise = half * yScale * (level === sums.length - 2 && growth ? growth : 1);
    const middle = (y1 + y2) / 2 - rise;
    addFace(level + 1, slope + 1, x, y1, x + half, middle, rise + 2);
    addFace(level + 1, slope - 1, x + half, middle, x + across, y2, rise + 2);
    follow(level + 1, x, y1, middle, half, slope + 1);
    follow(level + 1, x + half, middle, y2, half, slope - 1);
  }
  const across = fromViewFixed(wide) * factor;
  pieces.forEach(([x, y1, y2], index) => {
    const [startX, startY] = projectFixed(x, y1), [, endY] = projectFixed(x, y2);
    if (index === 0) for (const sum of sums) sum.push(startX, startY);
    follow(0, startX, startY, endY, across, Number((y2 - y1) / wide));
  });
  return { first, across, sums, faces };
}

const xTicks = [[0, '0'], [0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1, '1']];
const yTicks = [[1 / 3, '⅓'], [2 / 3, '⅔']];

// Marks quarters along the foot and thirds of the height beside it, and the height of 2/3 that the
// curve reaches but never passes.
function paintAxes({ context, view, width, height, dot, projectFixed }, color) {
  const graph = graphFrame(view);
  const [left, top] = projectFixed(graph.left, graph.top), [right, bottom] = projectFixed(graph.right, graph.bottom);
  const unit = right - left;
  const fontSize = Math.max(11 * dot, Math.min(width, height) / 54), tick = 0.3 * fontSize;
  context.save();
  context.strokeStyle = context.fillStyle = color;
  context.lineWidth = dot;
  context.font = `${fontSize}px system-ui, sans-serif`;
  context.beginPath();
  context.moveTo(Math.max(-1, left), top);
  context.lineTo(Math.min(width + 1, right), top);
  context.globalAlpha = 0.22;
  context.stroke();
  context.globalAlpha = 0.6;
  context.beginPath();
  context.textAlign = 'center';
  context.textBaseline = 'top';
  // Only as many labels as there is room for.
  const coarsest = [0.25, 0.5, 1].find((part) => part * unit > 1.2 * fontSize) ?? 1;
  for (const [x, label] of xTicks) {
    context.moveTo(left + x * unit, bottom + 1.5 * tick);
    context.lineTo(left + x * unit, bottom + 3 * tick);
    if (x % coarsest === 0) context.fillText(label, left + x * unit, bottom + 4.5 * tick);
  }
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (const [y, label] of yTicks) {
    context.moveTo(left - tick, bottom - y * unit);
    context.lineTo(left - 2 * tick, bottom - y * unit);
    context.fillText(label, left - 3 * tick, bottom - y * unit);
  }
  context.stroke();
  context.restore();
}

// Draws the Takagi curve as the ridge of a mountain. The partial sums are its layers, and every
// face is lit by its slope.
export function drawTakagi(frame) {
  const { context, view, width, height, dot, factor, options: { terms }, palette, projectFixed } = frame;
  const colors = figureColors(palette), picture = Math.min(width, height);
  const zoom = Number(view.level) + Math.log2(Math.max(factor / width, factor * 2 / 3 / height) / 0.9);
  const { grown, growth } = grownGenerations(Math.max(0, zoom), 0.5, terms, 360);
  const { sums, faces, across } = takagiSums(frame, { terms: terms + grown, growth, margin: 0.4 * Math.max(width, height), finest: 1.4 * dot });
  if (!sums[0].length) return;
  const ground = Math.min(height + 60, projectFixed(0n, graphFrame(view).bottom)[1]);
  const trace = (points) => {
    const path = new Path2D();
    path.moveTo(points[0], points[1]);
    for (let index = 2; index < points.length; index += 2) path.lineTo(points[index], points[index + 1]);
    return path;
  };
  const under = (points) => {
    const path = trace(points);
    path.lineTo(points.at(-2), ground);
    path.lineTo(points[0], ground);
    path.lineTo(points[0], points[1]);
    return path;
  };
  const widthOf = (level) => across / 2 ** level;
  strokeBands(frame, colors.around, (reach) => under(sums[Math.max(0, Math.min(sums.length - 1, Math.ceil(Math.log2(across / (0.12 * reach)))))]));
  context.save();
  context.beginPath();
  context.rect(0, 0, width, ground);
  context.clip();
  const toneOf = (level) => Math.max(0, Math.min(1, 1 - Math.log(widthOf(level) / (2 * dot)) / Math.log(1.4 * picture / (2 * dot))));
  for (let level = sums.length - 1; level >= 0; level--) {
    const tone = toneOf(level), clear = smooth((2.6 * picture - widthOf(level)) / picture);
    context.fillStyle = colors.layer(0.8 * tone, 0.8);
    context.fill(under(sums[level]));
    for (const [slope, path] of faces[level]) {
      const light = 0.5 + 0.5 * (0.6 * slope + 0.8) / Math.hypot(1, slope);
      context.fillStyle = colors.layer(0.8 * tone, 0.8 + clear * (0.35 + 1.1 * light * light - 0.8));
      context.fill(path);
    }
  }
  // Away from the summit the mountain fades into the dark, so that the light gathers along the ridge.
  const ridge = sums.at(-1);
  let summit = height;
  for (let index = 0; index < ridge.length; index += 2) if (ridge[index] >= 0 && ridge[index] <= width) summit = Math.min(summit, ridge[index + 1]);
  summit = Math.max(0, summit);
  const shade = context.createLinearGradient(0, summit + 0.12 * height, 0, summit + 0.75 * height);
  shade.addColorStop(0, 'rgb(0 0 0 / 0)');
  shade.addColorStop(1, 'rgb(0 0 0 / 0.55)');
  context.fillStyle = shade;
  context.fill(under(ridge));
  context.restore();
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.strokeStyle = colors.rim;
  context.lineWidth = Math.max(1.4 * dot, picture / 480);
  context.stroke(trace(ridge));
  addFalloff(frame);
  paintAxes(frame, colors.layer(1));
  addGlow(frame, { strength: 0.3 });
}
