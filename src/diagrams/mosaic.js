import { shadesOf } from './shades.js';
import { smooth } from './smooth.js';

// Paints tilings as inlay work: every tile in one tone, with a fine bevel lit from the
// upper left and dark joints. Tiles of nearly the same color share a path, and so do
// bevels of the same direction, which is much faster than painting them one by one.
const tones = 48, tints = 12, directions = 40;
// Where the light comes from, on the canvas.
export const lampDirection = [-0.55, -0.835];

// Levels come from levelsInView, the oldest first. The colors of the last one cover those
// of its parents while they come in. Where tiles exactly fill their parents, the outlines
// of the parents are drawn as stronger joints (nested). Otherwise they fade as the lines of the
// next level come in.
export function createMosaic({ context, dot, palette }, levels, { nested = false } = {}) {
  const shades = shadesOf(palette);
  const last = levels.length - 1;
  const layers = levels.map(({ fill, edge }, index) => ({
    colored: fill > 0 && (index === last || levels[index + 1].fill < 1),
    // The bevel comes in as the tiles grow, because it only blurs the small ones.
    bevel: 1.3 * dot * smooth((edge / dot - 15) / 15),
    fills: new Map(), edges: Array.from({ length: directions }, () => []), outline: new Path2D(),
    grain: [new Path2D(), new Path2D()],
  }));

  const inset = nested ? 1.15 : 0.75;
  function bevelEdges({ bevel, edges }, corners) {
    const { length } = corners;
    const turn = Math.sign((corners[2] - corners[0]) * (corners[5] - corners[1]) - (corners[3] - corners[1]) * (corners[4] - corners[0]));
    for (let at = 0; at < length; at += 2) {
      const x = corners[at], y = corners[at + 1], dx = corners[(at + 2) % length] - x, dy = corners[(at + 3) % length] - y;
      const scale = turn * bevel / Math.hypot(dx, dy);
      // Outward normal. The line is cut at the ends to stay in the tile, and moved inward by
      // more than half its width: the joints would leave beads of a line that they half cover.
      const nx = dy * scale, ny = -dx * scale, cut = 1.6 * Math.abs(scale);
      const direction = Math.round(Math.atan2(ny, nx) / (2 * Math.PI) * directions + directions) % directions;
      edges[direction].push(x - inset * nx + dx * cut, y - inset * ny + dy * cut, x - inset * nx + dx * (1 - cut), y - inset * ny + dy * (1 - cut));
    }
  }

  function paintBevels({ bevel, edges }) {
    context.lineWidth = bevel;
    context.lineCap = 'butt';
    for (const [direction, list] of edges.entries()) {
      if (!list.length) continue;
      const angle = direction / directions * 2 * Math.PI;
      const facing = Math.cos(angle) * lampDirection[0] + Math.sin(angle) * lampDirection[1];
      const path = new Path2D();
      for (let at = 0; at < list.length; at += 4) {
        path.moveTo(list[at], list[at + 1]);
        path.lineTo(list[at + 2], list[at + 3]);
      }
      context.strokeStyle = facing > 0 ? shades.rising(1, 0.45 * facing) : shades.ink(-0.45 * facing);
      context.stroke(path);
    }
  }

  return {
    shows: (index) => layers[index].colored,
    // Adds a tile with the corners [x, y, x, y, ...] in pixels. Tone is its OKLab lightness.
    // Tint goes from 0, the rising hues of the palette, to 1, the falling ones.
    tile(index, corners, tone, tint, beveled = true) {
      const layer = layers[index];
      const bin = Math.round(tones * Math.max(0, Math.min(1, tone))) * (tints + 1) + Math.round(tints * tint);
      let path = layer.fills.get(bin);
      if (!path) layer.fills.set(bin, path = new Path2D());
      path.moveTo(corners[0], corners[1]);
      for (let at = 2; at < corners.length; at += 2) path.lineTo(corners[at], corners[at + 1]);
      path.closePath();
      if (beveled && layer.bevel > 0) bevelEdges(layer, corners);
    },
    // Adds the edges of a tile whose corners go around it in one sense for all tiles. The
    // neighbor lists a shared edge the other way around, so each is drawn just once.
    outline(index, corners) {
      const { outline } = layers[index], { length } = corners;
      let joined = false;
      for (let at = 0; at < length; at += 2) {
        const x = corners[(at + 2) % length], y = corners[(at + 3) % length], dx = x - corners[at], dy = y - corners[at + 1];
        if (Math.abs(dy) > 0.01 * Math.abs(dx) ? dy < 0 : dx < 0) { joined = false; continue; }
        if (!joined) outline.moveTo(corners[at], corners[at + 1]);
        outline.lineTo(x, y);
        joined = true;
      }
    },
    line(index, ...points) {
      const { outline } = layers[index];
      outline.moveTo(points[0], points[1]);
      for (let at = 2; at < points.length; at += 2) outline.lineTo(points[at], points[at + 1]);
    },
    // Adds fine lines inside a triangle a, b, c, parallel to the side from a to c.
    grain(index, ax, ay, bx, by, cx, cy) {
      const { bevel, grain } = layers[index];
      if (!bevel) return;
      for (let line = 1; line < 6; line++) {
        const t = line / 6, x = ax + t * (bx - ax), y = ay + t * (by - ay);
        grain[line % 2].moveTo(x, y);
        grain[line % 2].lineTo(x + (1 - t) * (cx - ax), y + (1 - t) * (cy - ay));
      }
    },
    paint() {
      for (const [index, layer] of layers.entries()) {
        if (!layer.colored) continue;
        context.globalAlpha = index === last ? levels[index].fill : 1;
        for (const [bin, path] of layer.fills) {
          context.fillStyle = shades.blend(Math.floor(bin / (tints + 1)) / tones, bin % (tints + 1) / tints);
          context.fill(path);
        }
        if (!layer.bevel) continue;
        context.lineWidth = 0.7 * dot;
        for (const [side, path] of layer.grain.entries()) {
          context.strokeStyle = side ? shades.ink(0.22) : shades.rising(1, 0.14);
          context.stroke(path);
        }
        paintBevels(layer);
      }
      context.lineJoin = 'round';
      context.strokeStyle = shades.ink(0.9);
      for (const [index, { lines, age }] of levels.entries()) {
        const strength = lines * (nested ? 1 : 1 - smooth((age - 1.4) / 0.6));
        if (!strength) continue;
        context.globalAlpha = strength;
        context.lineWidth = dot * (0.7 + 0.6 * Math.min(nested ? 3.5 : 1, age));
        context.stroke(layers[index].outline);
      }
      context.globalAlpha = 1;
    },
  };
}
