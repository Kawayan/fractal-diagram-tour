import { viewUnit } from '../view/classic-view.js';
import { createEnamel } from './enamel.js';
import { kleinianGroup, traceLimitSet } from './kleinian.js';
import { shadesOf } from './shades.js';

// Draws the limit set of the chosen group as a string of pearls.
export function drawKleinian(frame) {
  const { context, view, dot, unit, width, height, moving, options, palette } = frame;
  const group = kleinianGroup(options);
  // The curves without round loops have several times as many arcs.
  const least = (group.round ? moving ? 6 : 2 : moving ? 9 : 2.8) * dot;
  const enamel = createEnamel(frame), shades = shadesOf(palette);
  const zoom = 2 ** Number(view.level) * Number(viewUnit), cx = Number(view.x) / zoom, cy = Number(view.y) / zoom;
  const spanX = width / 2 / unit, spanY = height / 2 / unit;
  const line = new Path2D(), body = new Path2D(), strung = [];
  const across = (x) => width / 2 + (x - cx) * unit, down = (y) => height / 2 - (y - cy) * unit;
  traceLimitSet(group, least / unit, {
    arc(x0, y0, x1, y1, x2, y2) {
      line.moveTo(across(x0), down(y0));
      line.lineTo(across(x1), down(y1));
      line.lineTo(across(x2), down(y2));
      if (group.round) return;
      body.lineTo(across(x1), down(y1));
      body.lineTo(across(x2), down(y2));
    },
    gap(x, y) {
      if (!group.round) body.lineTo(across(x), down(y));
    },
    pearl(k, X, Y, K, at) {
      const radius = unit / Math.abs(k), power = K - 2 * (X * cx + Y * cy) + k * (cx * cx + cy * cy);
      const x = X - k * cx, y = Y - k * cy;
      if (k < 0) {
        enamel.ground(-x, -y, radius, 0.16, 0.34, -power * unit / 2);
        return;
      }
      if (radius < 0.5 * least || Math.hypot(x, y) > 1 + Math.hypot(spanX, spanY) * k) return;
      const size = Math.min(1, Math.log2(1 + radius / dot / 3) / 6);
      strung.push([x, y, radius, 0.92 - 0.5 * size, Math.max(0, Math.min(1, 0.5 + 0.8 * Math.sin(4 * Math.PI * at))), power * unit / 2]);
    },
    // The points that are known of an arc can all lie at one end of a spiral. The rest was
    // never found farther away than four times their extent.
    hidden(left, bottom, right, top) {
      const margin = 4.5 * Math.max(right - left, top - bottom);
      return left - margin > cx + spanX || right + margin < cx - spanX || bottom - margin > cy + spanY || top + margin < cy - spanY;
    },
  });
  if (!group.round) {
    context.fillStyle = shades.rising(0.24);
    context.fill(body, 'evenodd');
  }
  for (const pearl of strung) enamel.disk(...pearl);
  context.lineWidth = 0.9 * dot;
  context.lineJoin = 'round';
  context.strokeStyle = shades.rising(0.9, 0.7);
  context.stroke(line);
  enamel.disks();
}
