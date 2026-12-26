import { figureColors } from '../rendering/figure-colors.js';
import { addFalloff, addGlow } from '../rendering/light.js';
import { smooth } from './smooth.js';
import { cantorSteps, findCells } from './self-similar.js';

// Draws the Cantor dust as points of light on stepped pyramids.
export function drawCantorDust(frame) {
  const { context, width, height, dot, palette } = frame;
  const colors = figureColors(palette), picture = Math.min(width, height);
  const { levels } = findCells(frame);
  const nearest = 1.2 * dot, farthest = 0.42 * picture;
  const partOf = (reach) => Math.max(0, Math.min(1, Math.log(farthest / reach) / Math.log(farthest / nearest)));
  const colorOf = (part, light = 1) => colors.layer(0.72 * part ** 1.6, (0.12 + 0.82 * part ** 0.8) * light);
  context.fillStyle = colorOf(0);
  context.fillRect(0, 0, width, height);
  for (const { side, steps } of levels) steps.forEach((step, index) => {
    const reach = cantorSteps[index] * side, part = partOf(reach);
    if (part === 0 || reach < 0.8 * dot) return;
    // Steps that are far from the dust or very narrow show no edges, so that none appears with a jump.
    const relief = smooth(8 * part), edge = Math.min(1.1 * dot, 0.08 * reach), shadow = Math.min(0.5 * reach, 24 * dot);
    context.save();
    if (reach > 4 * dot) {
      context.fillStyle = `rgb(0 0 0 / ${0.1 * relief * smooth((reach / dot - 4) / 4)})`;
      for (let count = 0; count < 5; count++) {
        context.translate(shadow / 5, shadow / 5);
        context.fill(step);
      }
      context.translate(-shadow, -shadow);
    }
    for (const [shift, light] of [[-edge, 1 + 1.1 * relief], [2 * edge, 1 - 0.5 * relief], [-edge, 1]]) {
      context.translate(shift, shift);
      context.fillStyle = colorOf(part, light);
      context.fill(step);
    }
    context.restore();
  });
  context.fillStyle = colors.rim;
  for (const { side, cells } of levels) {
    context.globalAlpha = 1 - smooth((side / dot - 3.6) / 4);
    if (context.globalAlpha > 0) context.fill(cells);
  }
  context.globalAlpha = 1;
  addFalloff(frame);
  addGlow(frame, { strength: 0.2 });
}
