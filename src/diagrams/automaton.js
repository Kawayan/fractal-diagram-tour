import { linearCycleRamp } from '../rendering/color-ramp.js';
import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { createAdder } from '../rendering/raster/shading.js';
import { smooth } from './smooth.js';

// Rules 90 and 150 add the neighbors of a cell (150 also the cell itself) modulo 2. Grown
// from one cell, the first 2^levels generations are the coefficients of (1/x + x)^n and
// (1/x + 1 + x)^n. Squaring such a polynomial modulo 2 only spreads its terms, so every cell
// follows from the binary digits of its generation and column, and 2^(levels + 1)
// generations drawn at half the size repeat the same figure with finer detail.
//
// The empty cells form triangles that hang from a row whose number is a multiple of a power
// of two. cellAt returns false for a filled cell. For an empty one it writes the triangle it
// belongs to into `gap`, in cells: its top row, its left column and its width, twice its height.
export function cellAt(rule, generation, column, levels, gap) {
  // The cells at the column and to the right of it, in the generation of the digits read so far.
  let here = 1, next = 0;
  for (let level = levels; ; level--) {
    const size = 2 ** level, row = generation >> level, left = column >> level;
    if (level < levels) {
      if (row & 1) {
        const sum = here ^ next;
        if (rule === 150) {
          if (left & 1) here = sum;
          else next = sum;
        } else {
          here = left & 1 ? sum : 0;
          next = left & 1 ? 0 : sum;
        }
      } else if (left & 1) here = 0;
      else next = 0;
    }
    const down = generation & (size - 1), right = column & (size - 1);
    // Filled cells spread by one column in each generation, so the gap closes from both sides.
    if ((!here || down < right) && (!next || down < size - right)) {
      gap.top = row * size;
      gap.left = (here ? left : left - 1) * size;
      gap.width = here && next ? size : 2 * size;
      return true;
    }
    if (level === 0) return false;
  }
}

// The triangle spans −2 ≤ x ≤ 2 below its tip at y = 1. The generations after it grow on
// from its lower corners, dimmed, until they have faded away.
const height = 2;

export function renderAutomaton(job, { left, top, step }, isCurrent) {
  const { rule } = job.options, { peak } = job.palette;
  const add = createAdder(linearCycleRamp(job.palette));
  // As many generations as leave the cells large enough to see. The next finer ones fade in.
  const wanted = Math.log2(height / (3 * Math.sqrt(job.dot ?? 1) * step));
  const levels = Math.max(3, Math.min(30, Math.floor(wanted)));
  const finer = levels < 30 ? smooth((wanted - levels) / 0.4) : 0;
  const gap = { top: 0, left: 0, width: 0 };

  function addCell(light, at, x, depth, count, amount) {
    const scale = 2 ** count / height, u = x * scale, v = depth * scale;
    const generation = Math.floor(v), column = Math.floor(u + 0.5);
    // Two more levels hold four times as many generations.
    const isFilled = !cellAt(rule, generation, column, depth < height ? count : count + 2, gap);
    if (isFilled) {
      add(light, at, peak, amount);
      return;
    }
    // The empty triangles are pits whose walls catch the light, most of all beside the cells.
    const half = gap.width / 2, fall = v - gap.top, across = u - gap.left;
    const rim = Math.max(0, Math.min((across - fall) * Math.SQRT1_2, (gap.width - across - fall) * Math.SQRT1_2, fall));
    const wall = (1 - rim / ((Math.SQRT2 - 1) * half)) ** 2;
    add(light, at, peak * (0.06 + 0.52 * wall + 0.24 * Math.exp(-rim / 2.5)), amount);
  }

  function evaluate(columns, rows, from, to, light) {
    light.fill(0, 3 * from, 3 * to);
    for (let index = from; index < to; index++) {
      const x = Math.abs(left + columns[index] * step), depth = 1 - top + rows[index] * step;
      const faded = 1 - smooth((depth - height) / 3.6), at = 3 * index;
      if (x > depth || faded === 0) {
        // The figure lights up the dark around it a little.
        const nearest = Math.max(0, (x + depth) / 2), distance = Math.hypot(x - nearest, depth - nearest);
        add(light, at, 1, 1);
        add(light, at, 0.25 * peak, 0.3 * faded * Math.exp(-3 * distance));
        continue;
      }
      // Later generations have up to two more binary digits, of the 31 there are.
      const strength = depth < height ? 1 : 0.42 * faded, limit = depth < height ? 31 : 28;
      add(light, at, 1, 1 - strength);
      addCell(light, at, x, depth, Math.min(levels, limit), strength * (1 - finer));
      if (finer) addCell(light, at, x, depth, Math.min(levels + 1, limit), strength * finer);
    }
  }

  return renderPixels(job, evaluate, isCurrent);
}
