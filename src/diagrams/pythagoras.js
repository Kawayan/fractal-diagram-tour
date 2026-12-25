import { figureColors } from '../rendering/figure-colors.js';
import { addFalloff, addGlow, strokeBands } from '../rendering/light.js';
import { smooth } from './smooth.js';

// The trunk: its lower left corner and its size, in exhibit units.
const trunk = { x: -0.23, y: -1.05, size: 0.46 };

// The squares on screen down to a size in canvas pixels, by how often the way to them turns left
// and right. All squares with the same turns have the same `size` and the same `angle`,
// counterclockwise from upright. `corners` holds the lower left corner [x, y, ...] of each, in
// canvas pixels. Large squares come before the smaller ones that grow from them.
export function pythagorasSquares({ options, project, unit, visible }, least) {
  const theta = options.angle * Math.PI / 180, cos = Math.cos(theta), sin = Math.sin(theta);
  // All that grows from a square lies within this many times its size around its upper left corner.
  const reach = 1.6 / (1 - Math.max(cos, sin));
  const kinds = [];
  // A square and the triangle on it, seen from its lower left corner.
  const onScreen = (x, y, size) => visible(x - 1.6 * size, y - 1.6 * size, x + 1.6 * size, y + 1.6 * size);
  let row = [{ size: trunk.size * unit, angle: 0, lefts: 0, corners: project(trunk.x, trunk.y) }];
  while (row.length) {
    for (const { size, angle, corners } of row) {
      const shown = corners.filter((_, index) => onScreen(corners[index & ~1], corners[index | 1], size));
      if (shown.length) kinds.push({ size, angle, corners: shown });
    }
    const next = new Map();
    for (const { size, angle, lefts, corners } of row) {
      const kindFor = (lefts, factor, turn) => {
        if (size * factor < least) return;
        if (!next.has(lefts)) next.set(lefts, { size: size * factor, angle: angle + turn, lefts, corners: [] });
        return next.get(lefts).corners;
      };
      const left = kindFor(lefts + 1, cos, theta), right = kindFor(lefts, sin, theta - Math.PI / 2);
      const upX = -Math.sin(angle) * size, upY = -Math.cos(angle) * size, around = reach * size;
      const legX = Math.cos(angle + theta) * cos * size, legY = -Math.sin(angle + theta) * cos * size;
      for (let index = 0; index < corners.length; index += 2) {
        const x = corners[index] + upX, y = corners[index + 1] + upY;
        if (!visible(x - around, y - around, x + around, y + around)) continue;
        left?.push(x, y);
        right?.push(x + legX, y + legY);
      }
    }
    row = [...next.values()].filter(({ corners }) => corners.length);
  }
  return kinds.sort((a, b) => b.size - a.size);
}

// The size from which on about `count` squares are on screen. The squares of a generation
// always cover the same area together, that of the trunk, so there are four times as many of
// half the size, wherever the view is. Those of 8 to 16 CSS pixels tell how many, with weights
// that let none of them come in or go at once while the view zooms.
function smallestSize(frame, count) {
  const size = 8 * frame.dot;
  let area = 0;
  for (const { size: side, corners } of pythagorasSquares(frame, size)) {
    area += Math.max(0, 1 - Math.abs(2 * Math.log2(side / size) - 1)) * side * side * corners.length / 2;
  }
  return Math.max(1.6 * frame.dot, 1.2 * Math.sqrt(area / count));
}

// Draws the Pythagoras tree: dark and heavy at the trunk, lighter with every branch, up to
// shining leaves.
export function drawPythagorasTree(frame) {
  const { context, width, height, dot, unit, options, palette, moving } = frame;
  const colors = figureColors(palette);
  const theta = options.angle * Math.PI / 180, cos = Math.cos(theta), sin = Math.sin(theta);
  const least = smallestSize(frame, moving ? 8000 : 40000);
  const finest = 2.4 * dot, largest = 0.24 * Math.min(width, height);
  const kinds = pythagorasSquares(frame, least);
  strokeBands(frame, colors.around, (reach) => {
    const path = new Path2D();
    for (const { size, angle, corners } of kinds) {
      if (size < Math.max(0.14 * reach, 8 * dot)) break;
      const alongX = Math.cos(angle) * size, alongY = -Math.sin(angle) * size;
      for (let index = 0; index < corners.length; index += 2) {
        const x = corners[index], y = corners[index + 1];
        path.moveTo(x, y);
        // In the width of the band, a diagonal does for a small square.
        if (size > 0.7 * reach) {
          path.lineTo(x + alongX, y + alongY);
          path.lineTo(x + alongX + alongY, y + alongY - alongX);
          path.lineTo(x + alongY, y - alongX);
          path.lineTo(x, y);
        } else path.lineTo(x + alongX + alongY, y + alongY - alongX);
      }
    }
    return path;
  });
  context.save();
  for (const { size, angle, corners } of kinds) {
    // The smallest squares are leaves with the lightest tone, also when only larger ones are drawn.
    const depth = Math.max(0, Math.min(1, Math.log(largest / size) / Math.log(largest / finest)));
    const tone = 0.96 * (depth + (1 - depth) * smooth((2.6 - size / least) / 1.6)) - 0.05;
    const light = 0.4 + 0.7 * (0.5 + 0.5 * (0.6 * Math.sin(angle) + 0.8 * Math.cos(angle)));
    const turnX = Math.cos(angle), turnY = -Math.sin(angle);
    // In coordinates along the lower edge of the squares and away from it.
    const place = (x, y) => context.setTransform(turnX, turnY, -turnY, turnX, x, y);
    // Everything reaches a little into its neighbors, so that no light shines through between them.
    const lap = Math.min(0.7 * dot, 0.2 * size);
    // Small squares are plain, larger ones get a lighter half and a dark triangle on top, and
    // large ones a smooth gradient and edges that shine.
    const roofed = smooth((size / dot - 8) / 6), sleek = smooth((size / dot - 26) / 14), shine = smooth((size / dot - 40) / 40);
    const squares = new Path2D(), roofs = new Path2D(), tops = new Path2D();
    for (let index = 0; index < corners.length; index += 2) {
      const x = corners[index] * turnX + corners[index + 1] * turnY, y = corners[index + 1] * turnX - corners[index] * turnY;
      squares.rect(x, y - size, size, size + lap);
      if (!roofed) continue;
      roofs.moveTo(x - lap, y - size + lap);
      roofs.lineTo(x + size * cos * cos, y - size - size * cos * sin - lap);
      roofs.lineTo(x + size + lap, y - size + lap);
      if (sleek < 1) tops.rect(x, y - size, size, 0.5 * size);
    }
    if (roofed) {
      const shift = Math.min(0.14 * size, 9 * dot);
      context.fillStyle = `rgb(0 0 0 / ${0.24 * roofed})`;
      for (const part of [1, 0.5]) {
        place(0.6 * shift * part, shift * part);
        context.fill(squares);
      }
      place(0, 0);
      context.globalAlpha = roofed;
      context.fillStyle = colors.layer(0.8 * tone, 0.42 * light);
      context.fill(roofs);
    }
    if (sleek < 1) {
      place(0, 0);
      context.globalAlpha = smooth((size / least - 1) / 0.8);
      context.fillStyle = colors.layer(tone + 0.05 - 0.02 * roofed, light * (0.9 - 0.15 * roofed));
      context.fill(squares);
      context.globalAlpha *= roofed;
      context.fillStyle = colors.layer(tone + 0.1, light);
      context.fill(tops);
    }
    if (sleek) {
      const bark = context.createLinearGradient(0, 0, 0, -size);
      // The trunk rises out of the dark.
      const start = size === trunk.size * unit ? 0.4 : 0.6;
      for (const part of [0, 0.25, 0.5, 0.75, 1]) bark.addColorStop(part, colors.layer(tone + 0.12 * part, light * (start + (1.1 - start) * part)));
      const paint = (left, bottom, right, top) => {
        for (let index = 0; index < corners.length; index += 2) {
          place(corners[index], corners[index + 1]);
          context.fillRect(left, -top, right - left, top - bottom);
        }
      };
      context.globalAlpha = sleek;
      context.fillStyle = bark;
      paint(0, -lap, size, size);
      context.fillStyle = colors.layer(tone + 0.3, light * 1.15);
      const line = 1.4 * dot, edges = [
        [0.8 * turnX + 0.6 * turnY, 0, size - line, size, size],
        [0.6 * turnX - 0.8 * turnY, 0, 0, line, size],
        [0.8 * turnY - 0.6 * turnX, size - line, 0, size, size],
      ];
      for (const [light, ...edge] of edges) {
        if (light <= 0 || !shine) continue;
        context.globalAlpha = shine * light;
        paint(...edge);
      }
    }
    context.globalAlpha = 1;
  }
  context.restore();
  addFalloff(frame);
  addGlow(frame, { strength: 0.25 });
}
