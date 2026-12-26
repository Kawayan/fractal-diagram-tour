import { figureColors } from '../rendering/figure-colors.js';
import { addFalloff, addGlow, strokeBands } from '../rendering/light.js';
import { createClipper, createOutline } from '../rendering/outline.js';
import { smooth } from './smooth.js';
import { fromViewFixed } from '../view/classic-view.js';
import { fixedPlane } from './fixed-plane.js';
import { addKochCurve, divideKochEdge } from './koch-curve.js';

// How far the steps around a square of the Cantor dust reach, as shares of its size. All points
// that are nearer than this to the dust, measured along the axes, form a square around it as
// long as the reach is more than 1/6. From there on they fall apart into four smaller ones.
export const cantorSteps = [0, 1, 2, 3].map((step) => 0.5 / 3 ** (step / 4));

// The Koch snowflake, the Sierpiński triangle and carpet and the Cantor dust at any zoom level. Each of them
// consists of a cell in the middle and of smaller pieces around it that look like the whole:
//   size     the size of the whole figure in exhibit units, 1 if it is left out
//   share    the unit of all coordinates, as a share of the size of a piece. Y is measured in
//            units of `yScale`, as everywhere in fixed point.
//   outline  the corners of the whole figure, counterclockwise
//   cell     the corners of the cell
//   center   the center of the cell, and how far its edges are away from there
//   pieces   the centers of the smaller pieces, which are `ratio` times smaller
//   curved   whether all edges are Koch curves
//   steps    the sizes of the steps that a piece stands on, from the lowest one, as shares of the
//            size of the piece. Without steps the edges of the cells shine.
const figures = {
  // Seven smaller snowflakes tile a Koch snowflake: one in the middle, turned by 30° and 1/√3
  // as large, and six around it. The cells get smaller toward the coast without an end.
  koch: {
    share: 18n, ratio: 3n, curved: true,
    outline: [[0n, 12n], [-9n, -6n], [9n, -6n]],
    cell: [[-3n, 6n], [-3n, 2n], [-6n, 0n], [-3n, -2n], [-3n, -6n], [0n, -4n], [3n, -6n], [3n, -2n], [6n, 0n], [3n, 2n], [3n, 6n], [0n, 4n]],
    center: [0, 0, 6],
    pieces: [[0n, 8n], [-6n, 4n], [-6n, -4n], [0n, -8n], [6n, -4n], [6n, 4n]],
  },
  triangle: {
    share: 4n, ratio: 2n,
    outline: [[0n, 2n], [-2n, -2n], [2n, -2n]],
    cell: [[-1n, 0n], [0n, -2n], [1n, 0n]],
    center: [0, -2 / 3, 1 / Math.sqrt(3)],
    pieces: [[0n, 1n], [-1n, -1n], [1n, -1n]],
  },
  carpet: {
    share: 6n, ratio: 3n, steps: [1],
    outline: [[-3n, 3n], [-3n, -3n], [3n, -3n], [3n, 3n]],
    cell: [[-1n, 1n], [-1n, -1n], [1n, -1n], [1n, 1n]],
    center: [0, 0, 1],
    pieces: [-2n, 0n, 2n].flatMap((y) => [-2n, 0n, 2n].map((x) => [x, y])).filter(([x, y]) => x || y),
  },
  cantor: {
    size: 2n, share: 6n, ratio: 3n, seam: 0, finest: 0.6, steps: cantorSteps.map((reach) => 1 + 2 * reach),
    outline: [[-3n, 3n], [-3n, -3n], [3n, -3n], [3n, 3n]],
    cell: [[-3n, 3n], [-3n, -3n], [3n, -3n], [3n, 3n]],
    center: [0, 0, 3],
    pieces: [[-2n, 2n], [-2n, -2n], [2n, -2n], [2n, 2n]],
  },
};

// The closed outline through the corners at the first generation whose edges are small enough
// for canvas pixels: [x, y, whether the edge from here comes near the picture].
function fixedOutline({ projectFixed }, { limit, box, visible }, corners, curved) {
  const points = [];
  const clipper = createClipper(box, (point) => points.push(point));
  const stack = corners.map(([x, y], index) => [x, y, ...corners[(index + 1) % corners.length]]).reverse();
  while (stack.length) {
    const edge = stack.pop(), [x1, y1, x2, y2] = edge;
    const dx = x2 - x1, dy = y2 - y1;
    const absX = dx < 0n ? -dx : dx, absY = dy < 0n ? -dy : dy;
    const extent = absX > absY ? absX : absY;
    const near = curved && visible(
      (dx < 0n ? x2 : x1) - extent, (dy < 0n ? y1 : y2) + extent,
      (dx < 0n ? x1 : x2) + extent, (dy < 0n ? y2 : y1) - extent,
    );
    if (near && extent > limit) stack.push(...divideKochEdge(edge).reverse());
    else clipper.add([x1, y1, near]);
  }
  clipper.finish();
  return points.map(([x, y, near]) => [...projectFixed(x, y), near]);
}

// Finds what is visible of a figure, in canvas pixels:
//   coast    makes the outline of the whole figure, closed, with edges of about `finest` pixels as
//            far as `margin` pixels off screen
//   pieces   makes the outlines of the largest pieces that are small enough for canvas pixels.
//            Between them inside the figure are cells that are far larger than the picture.
//   levels   for the pieces and every size below them: `side` of a piece, `reach` from the center
//            of its cell to the edges, and the paths of all `cells` and all `steps`, the
//            ground that raised pieces stand on
//   gapOf    the narrow gap that a cell of a given reach leaves to its edges, for their light
export function findCells(frame) {
  const { name, view, width, height, dot, factor, yScale, projectFixed, visible } = frame;
  const { size: units = 1n, ratio, curved, steps: sizes = [], outline, cell, center: [middleX, middleY, apart], pieces, share, seam = 3.6, finest: least = 1.2 } = figures[name];
  const plane = fixedPlane(frame), { limit } = plane, size = plane.size * units;
  const smaller = Number(ratio), unit = 1 / Number(share), edgeLength = 2.4 * dot;
  const spread = Math.max(2 / 3, ...sizes.map((size) => size / 2));
  const everywhere = [-Infinity, -Infinity, Infinity, Infinity];
  const boundsWith = (margin) => [-margin, -margin, width + margin, height + margin];
  const toPixels = ([x, y], side) => [Number(x) * side * unit, -Number(y) * yScale * side * unit];
  const gapOf = (reach) => seam * dot * reach / (reach + 80 * dot);

  // Adds the closed outline through the corners around (x, y), given in canvas pixels.
  function addOutline(path, corners, x, y, finest, bounds) {
    let drawing = false;
    const add = (x, y) => {
      if (drawing) path.lineTo(x, y);
      else path.moveTo(x, y);
      drawing = true;
    };
    corners.forEach(([cornerX, cornerY], index) => {
      const [endX, endY] = corners[(index + 1) % corners.length];
      if (curved) addKochCurve(add, x + cornerX, y + cornerY, endX - cornerX, endY - cornerY, finest, bounds);
      else add(x + cornerX, y + cornerY);
    });
    add(x + corners[0][0], y + corners[0][1]);
  }
  const newLevel = (side) => ({ side, reach: apart * side * unit, cells: new Path2D(), steps: sizes.map(() => new Path2D()) });
  function addCell({ cells, steps, side, reach }, x, y, bounds) {
    const inner = 1 - gapOf(reach) / reach;
    const corners = cell.map(([a, b]) => toPixels([middleX + (Number(a) - middleX) * inner, middleY + (Number(b) - middleY) * inner], side));
    addOutline(cells, corners, x, y, edgeLength, bounds);
    sizes.forEach((size, index) => {
      const half = size * side / 2 - gapOf(reach) / 2;
      steps[index].rect(x - half, y - half, 2 * half, 2 * half);
    });
  }
  function addCopy(to, from, x, y) {
    to.cells.addPath(from.cells, { e: x, f: y });
    to.steps.forEach((step, index) => step.addPath(from.steps[index], { e: x, f: y }));
  }

  // Everything inside a small piece around (0, 0), by level. It is the same in all pieces of a
  // size, so it is put together once and copied.
  const patterns = [];
  function patternOf(index, side) {
    if (!patterns[index]) {
      const own = newLevel(side);
      addCell(own, 0, 0, everywhere);
      // Cells of a pixel or less look like the light around them.
      const deeper = own.reach < least * smaller * dot ? [] : patternOf(index + 1, side / smaller).map((level) => {
        const copies = newLevel(level.side);
        for (const piece of pieces) addCopy(copies, level, ...toPixels(piece, side));
        return copies;
      });
      patterns[index] = [own, ...deeper];
    }
    return patterns[index];
  }
  const levels = [];
  function addPiece(x, y, side, index) {
    const extent = spread * side;
    if (!visible(x - extent, y - extent, x + extent, y + extent)) return;
    if (side < 100 * dot) {
      patternOf(index, side).forEach((level, deeper) => addCopy(levels[index + deeper] ??= newLevel(level.side), level, x, y));
      return;
    }
    addCell(levels[index] ??= newLevel(side), x, y, boundsWith(2));
    for (const piece of pieces) {
      const [dx, dy] = toPixels(piece, side);
      addPiece(x + dx, y + dy, side / smaller, index + 1);
    }
  }

  const found = [], stack = [[-view.x, -view.y, size]];
  while (stack.length) {
    const [x, y, side] = stack.pop();
    const extent = BigInt(Math.ceil(12 * spread)) * side / 12n;
    if (!plane.visible(x - extent, y + extent, x + extent, y - extent)) continue;
    if (side <= limit) found.push([...projectFixed(x, y), fromViewFixed(side) * factor]);
    else for (const [a, b] of pieces) stack.push([x + a * side / share, y + b * side / share, side / ratio]);
  }
  for (const [x, y, side] of found) addPiece(x, y, side, 0);

  const points = fixedOutline(frame, plane, outline.map(([a, b]) => [a * size / share - view.x, b * size / share - view.y]), curved);
  return {
    levels, gapOf,
    coast(finest, margin) {
      const path = createOutline(width, height, margin), bounds = boundsWith(margin);
      points.forEach(([x, y, near], index) => {
        const [endX, endY] = points[(index + 1) % points.length];
        if (near) addKochCurve(path.add, x, y, endX - x, endY - y, finest, bounds);
        else path.add(x, y);
      });
      return path.finish();
    },
    pieces(finest, margin) {
      const path = new Path2D(), bounds = boundsWith(margin);
      for (const [x, y, side] of found) addOutline(path, outline.map((corner) => toPixels(corner, side)), x, y, finest, bounds);
      return path;
    },
  };
}

// The ground of a raised figure: every level is a little lighter than the one it stands on, with
// a lit edge at the upper left and a shadow at the lower right.
function paintSteps({ context, dot }, colors, levels, picture) {
  context.save();
  for (const { side, steps: [ground] } of levels) {
    if (side < 6 * dot) break;
    context.globalAlpha = smooth((side / dot - 6) / 5);
    const part = 1 - Math.max(0, Math.min(1, Math.log(side / (9 * dot)) / Math.log(picture / (9 * dot))));
    const edge = Math.min(1.2 * dot, 0.02 * side);
    for (const [shift, light] of [[-edge, 1.8], [2 * edge, 0.5], [-edge, 1]]) {
      context.translate(shift, shift);
      context.fillStyle = colors.layer(0.16 * part, (0.5 + 0.5 * part) * light);
      context.fill(ground);
    }
  }
  context.restore();
}

// Draws the edges of a figure as light and the cells between them darker the larger they are.
// In a raised figure the smallest cells shine instead, like windows at night, and larger ones
// open into the dark.
export function drawSelfSimilar(frame) {
  const { context, name, width, height, dot, palette } = frame;
  const { curved, steps: { length: raised } = [] } = figures[name];
  const colors = figureColors(palette), picture = Math.min(width, height);
  const { coast, pieces, levels, gapOf } = findCells(frame);
  const edgeColor = raised ? colors.layer(0, 0.5) : colors.layer(1);
  const toneOf = (reach) => {
    const size = Math.log(Math.max(1, reach / (1.2 * dot))) / Math.log(0.26 * picture / dot);
    if (!raised) return [Math.max(0, 1 - size), 1];
    return [size < 0.3 ? 0.16 + 0.84 * smooth(size / 0.3) : 1 - smooth((size - 0.3) / 0.6), 1 - 0.4 * smooth((size - 0.4) / 0.6)];
  };
  // Fills cells and lets light fall into them from the edges, in steps. `outlineFor` gives the
  // edges for light that reaches a number of canvas pixels far, and `gap` the way to the cell.
  const lightReach = (raised ? 0.75 : 0.32) * 0.6 * picture;
  function paintCells(cells, reach, outlineFor, gap) {
    const [tone, light] = toneOf(reach), steps = raised ? 7 : 4;
    context.fillStyle = colors.layer(tone, light);
    context.fill(cells);
    // The light inside grows with the cells, so that nothing appears with a jump.
    const least = raised ? 5 : 12, strength = smooth((reach / dot - least) / (2.5 * least));
    if (strength === 0) return;
    context.save();
    context.clip(cells);
    for (let step = 1; step <= steps; step++) {
      const part = step / steps, far = lightReach * Math.min(1, reach / (0.6 * picture)) / 1.8 ** (step - 1);
      context.strokeStyle = raised
        ? colors.layer(tone + strength * (0.95 - tone) * part ** 1.5, light + strength * (0.65 + 0.35 * part - light))
        : colors.layer(tone + 0.18 * part * strength);
      context.lineWidth = 2 * (far + gap);
      context.stroke(outlineFor(far));
    }
    context.restore();
  }

  strokeBands(frame, colors.around, (reach) => coast(0.5 * reach, 1.5 * reach));
  // Outlines are not closed, so the light around their first corner needs round ends too.
  context.lineJoin = 'round';
  context.lineCap = 'round';
  // Along a Koch curve a line of a given width looks wider than the same gap between two of them.
  const body = coast(1.3 * dot, 40), edges = pieces(1.3 * dot, 40), gap = (curved ? 0.45 : 1) * gapOf(1e6 * dot);
  // The cells that are far larger than the picture.
  paintCells(body, Infinity, (reach) => pieces(Math.max(2.4 * dot, 0.3 * reach), reach + 40), gap);
  context.save();
  context.clip(body);
  context.strokeStyle = context.fillStyle = edgeColor;
  context.lineWidth = 2 * gap;
  context.stroke(edges);
  context.fill(edges);
  context.restore();

  if (raised) paintSteps(frame, colors, levels, picture);
  for (const { reach, cells } of levels) paintCells(cells, reach, () => cells, 0);
  context.strokeStyle = colors.rim;
  context.lineWidth = Math.max(1.2 * dot, picture / 640);
  context.stroke(body);
  addFalloff(frame);
  addGlow(frame, { strength: 0.2 });
}
