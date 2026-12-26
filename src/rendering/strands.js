import { smooth } from '../diagrams/smooth.js';

// Lines drawn as round cords that change color along the way, lit from the upper left.

// Strokes the paths, one per color, on top of each other.
export function strokeAll(context, paths, colors, width) {
  context.lineWidth = width;
  paths.forEach((path, index) => {
    context.strokeStyle = colors[index];
    context.stroke(path);
  });
}

// Paints the paths as round cords: narrower and lighter strokes, each a little closer to the
// light than the last one. Thin lines need fewer of them, and the thinnest are plain.
export function paintCords({ context, dot }, paths, colors, width) {
  const size = width / dot, contrast = Math.max(0, Math.min(1, (size - 2) / 3.5));
  if (contrast < 0.02) return strokeAll(context, paths, colors.line, width);
  const shades = Math.max(3, Math.min(13, Math.round(size / 1.7)));
  context.save();
  colors.cord(shades, contrast).forEach((tones, shade) => {
    // Every further stroke makes the soft edges of a thin line a bit bolder.
    context.globalAlpha = shade ? Math.min(1, 4 * contrast) : 1;
    strokeAll(context, paths, tones, width * (1 - shade / shades));
    context.translate(-0.23 * width / shades, -0.23 * width / shades);
  });
  context.restore();
}

// Browsers draw a corner up to this wide as two straight lines and a larger one as three, which
// makes the whole picture twitch where it passes from one to the other.
const tinyCorner = 4.5;

// Places on the way round a corner, as shares of its start, the corner itself and its end.
// `bend` is how far the curve reaches toward the corner.
const quarterTurn = 0.552;
const turnThrough = (count, bend) => Array.from({ length: count }, (_, index) => {
  const t = (index + 1) / (count + 1);
  return [(1 - t) ** 2 * (1 + 2 * t - 3 * t * bend), 3 * t * (1 - t) * bend, t ** 2 * (3 - 2 * t - 3 * (1 - t) * bend)];
});

// Passes the vertices of a line on to `add`, with the same round corners as in strands, for
// the outline of an area beside it.
const outlineTurns = [0, 1, 2, 3, 4, 5, 6, 7].map((count) => turnThrough(count, quarterTurn));
export function createRounder(add, round) {
  let x, y; // The last vertex, where the line goes on.
  let middleX, middleY; // The middle of the segment that leads to it, if there is one.
  let closing = false; // Whether the line began halfway from its last vertex.
  return {
    // Starts the line halfway from here to its first vertex.
    from(startX, startY) {
      x = startX;
      y = startY;
      closing = true;
    },
    vertex(nextX, nextY) {
      if (x !== undefined) {
        const endX = (x + nextX) / 2, endY = (y + nextY) / 2;
        if (middleX === undefined) {
          if (!closing) add(x, y);
          closing = false;
        }
        else {
          const inX = x + (middleX - x) * round, inY = y + (middleY - y) * round;
          const outX = x + (endX - x) * round, outY = y + (endY - y) * round;
          const turn = outlineTurns[Math.min(7, Math.ceil(Math.hypot(outX - inX, outY - inY) / tinyCorner))];
          add(inX, inY);
          for (const [start, corner, end] of turn) add(start * inX + corner * x + end * outX, start * inY + corner * y + end * outY);
          add(outX, outY);
        }
        middleX = endX;
        middleY = endY;
      }
      x = nextX;
      y = nextY;
    },
    // Goes to the last vertex, and starts anew with the next one.
    end() {
      if (x !== undefined) add(x, y);
      x = middleX = undefined;
    },
    // Ends the line halfway to its last vertex.
    lift() {
      x = middleX = undefined;
    },
  };
}

// Collects a line as one path per color. Each vertex colors the way from the middle of the
// segment before it to the middle of the segment after it. `round` is how much of each half
// segment a corner takes, from 0 for a sharp corner to 1. Where the vertices are far apart, for
// the size of a CSS pixel, the colors between them blend.
export function createStrands(round, dot = 1, bend = quarterTurn) {
  const paths = [];
  const turn = turnThrough(2, bend), longTurn = turnThrough(11, bend);
  let drawing = false;
  let x, y, color; // The last vertex, and its color.
  let middleX, middleY; // The middle of the segment that leads to it.
  let before; // The color of the vertex before the last one.
  let last = -1; // The color of the path that ends there.

  // Goes round the last vertex to the given place, halfway to a vertex of the next color. The
  // colors shift by `share` of the way to those of the vertices around.
  function shade(endX, endY, next, share) {
    if (last >= 0) paths[last].lineTo(middleX, middleY);
    const inX = x + (middleX - x) * round, inY = y + (middleY - y) * round;
    const outX = x + (endX - x) * round, outY = y + (endY - y) * round;
    const from = color + (before - color) * share / 2, to = color + (next - color) * share / 2;
    let atX = middleX, atY = middleY, at = from;
    const go = (toX, toY, color) => {
      const steps = Math.abs(Math.round(color) - Math.round(at)) + 1;
      for (let step = 0; step < steps; step++) {
        const path = paths[Math.round(at + (color - at) * (step + 0.5) / steps)] ??= new Path2D();
        path.moveTo(atX + (toX - atX) * step / steps, atY + (toY - atY) * step / steps);
        path.lineTo(atX + (toX - atX) * (step + 1) / steps, atY + (toY - atY) * (step + 1) / steps);
      }
      atX = toX;
      atY = toY;
      at = color;
    };
    // Straight up to the corner, around it, and straight on.
    const colorAt = (t) => t < 0 ? color + (color - from) * t : color + (to - color) * t;
    go(inX, inY, colorAt(-round));
    if (round) longTurn.forEach(([start, corner, end], index) => {
      go(start * inX + corner * x + end * outX, start * inY + corner * y + end * outY, colorAt(round * ((index + 1) / 6 - 1)));
    });
    go(outX, outY, colorAt(round));
    go(endX, endY, to);
    last = -1;
  }

  // Goes round the last vertex to the given place, where the color may change.
  function to(endX, endY, next) {
    const share = smooth((Math.hypot(endX - middleX, endY - middleY) / dot - 18) / 18), changes = color !== next;
    if (share && (changes || before !== color)) return shade(endX, endY, next, share);
    const path = paths[color] ??= new Path2D();
    if (last !== color) path.moveTo(middleX, middleY);
    if (round) {
      const inX = x + (middleX - x) * round, inY = y + (middleY - y) * round;
      const outX = x + (endX - x) * round, outY = y + (endY - y) * round;
      if (round < 1) path.lineTo(inX, inY);
      if ((outX - inX) ** 2 + (outY - inY) ** 2 < tinyCorner ** 2) {
        for (const [start, corner, end] of turn) path.lineTo(start * inX + corner * x + end * outX, start * inY + corner * y + end * outY);
        path.lineTo(outX, outY);
      } else path.bezierCurveTo(inX + (x - inX) * bend, inY + (y - inY) * bend, outX + (x - outX) * bend, outY + (y - outY) * bend, outX, outY);
    } else path.lineTo(x, y);
    if (changes && round < 1) path.lineTo(endX, endY);
    last = changes ? -1 : color;
  }

  return {
    paths,
    // Starts the line halfway from here to its first vertex.
    from(startX, startY) {
      drawing = true;
      x = startX;
      y = startY;
      color = -1;
    },
    vertex(nextX, nextY, nextColor) {
      if (drawing) {
        const nextMiddleX = (x + nextX) / 2, nextMiddleY = (y + nextY) / 2;
        if (color >= 0) to(nextMiddleX, nextMiddleY, nextColor);
        middleX = nextMiddleX;
        middleY = nextMiddleY;
      } else {
        middleX = nextX;
        middleY = nextY;
        last = -1;
      }
      before = drawing && color >= 0 ? color : nextColor;
      drawing = true;
      x = nextX;
      y = nextY;
      color = nextColor;
    },
    // Ends the line at its last vertex, or halfway to it.
    end() {
      if (drawing && color >= 0) to(x, y, color);
      last = -1;
      drawing = false;
    },
    // Ends the line halfway to its last vertex.
    lift() {
      if (drawing && last >= 0) paths[last].lineTo(middleX, middleY);
      drawing = false;
    },
  };
}
