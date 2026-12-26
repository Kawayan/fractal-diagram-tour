import { decodeTable, lightRamp, rampSize } from '../rendering/color-ramp.js';
import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { logisticArrivals, logisticColumn, logisticRows, logisticShare } from './logistic-density.js';
import { logisticExposure } from './logistic-exposure.js';

const steepest = 4000; // the slope up to which a branch is drawn without gaps

// A column is divided into cells of this many rows. Where the tone varies smoothly over a
// cell, it is interpolated, and elsewhere the cell is divided again.
const cellRows = 32;

// The columns of the latest picture, which the bands of rows share.
let latest = { key: '', columns: [] };

export function renderLogisticBifurcation(job, { left, top, step }, isCurrent) {
  const { palette, pass, dot, width, height } = job;
  const ramp = lightRamp(palette), bytes = new Uint8Array(ramp.buffer, ramp.byteOffset, 4 * rampSize);
  const samples = pass === 0 ? 8000 : 48000;
  const key = `${left} ${top} ${step} ${width} ${height} ${pass === 0}`;
  if (latest.key !== key) latest = { key, columns: [] };
  const { columns: known } = latest;
  const line = 0.75 * dot, glow = 9 * dot;

  function pointsInSight(cycle) {
    const points = [];
    const margin = 60 * glow * step;
    for (let i = 0; i < cycle.length; i += 4) {
      if (cycle[i] < top + margin && cycle[i] > top - height * step - margin) points.push(...cycle.subarray(i, i + 4));
    }
    return { count: cycle.length / 4, points: Float64Array.from(points) };
  }

  // The rows from which to which a column has a visible image of the turning point, where the
  // density peaks. An image moves by `slope` as r changes, which blurs it within the column.
  function peaksInSight(r) {
    const spans = [];
    let x = 0.5, slope = 0, stretch = 1;
    for (let i = 0; i < 40; i++) {
      slope = r * (1 - 2 * x) * slope + x * (1 - x);
      if (i) stretch *= Math.abs(r * (1 - 2 * x));
      x = r * x * (1 - x);
      const row = (top - x) / step, reach = 2 + Math.abs(slope) / 2;
      const strength = 1 / Math.sqrt(stretch * step * Math.max(1, Math.abs(slope)));
      if (strength > 0.1 && row > -reach && row < height + reach) spans.push(row - reach, row + reach);
    }
    return spans;
  }

  function columnAt(index) {
    const r = left + index * step;
    if (r <= 0 || r > 4 + step / 2) return undefined;
    let column = known[index + 1];
    if (!column) {
      column = known[index + 1] = logisticColumn(Math.min(4, r), step / 2, samples);
      if (column.cycle) column.cycle = pointsInSight(column.cycle);
      else column.rows = logisticRows(Math.min(4, r), step / 2, 12 * samples, top, step, height + 1);
      column.peaks = peaksInSight(Math.min(4, r));
      column.tones = new Float32Array(height + cellRows).fill(-1);
    }
    return column;
  }

  const stepsBack = step > 8e-4 ? 4 : step > 5e-4 ? 6 : 7;
  function densityAt(column, r, x) {
    if (!column.rows) return logisticShare(column, r, step / 2, x - step / 2, step, column.fades ? 5 : stepsBack) / step;
    const row = Math.max(0, Math.min(height, (top - x) / step)), above = Math.floor(row);
    return column.rows[above] + (row - above) * (column.rows[Math.ceil(row)] - column.rows[above]);
  }

  const exposed = logisticExposure((job.viewHeight ?? height) * step);

  // A cycle as thin lines, brighter the fewer they are, in a faint halo.
  function cycleTone({ count, points }, x, offset) {
    let core = 0, halo = 0;
    for (let i = 0; i < points.length; i += 4) {
      if (points[i + 2] < points[i + 3]) {
        const outside = Math.max(0, points[i + 2] - x, x - points[i + 3]) / step;
        core = Math.max(core, line + 0.5 - outside);
        halo += 0.5 * Math.exp(-outside / glow);
        continue;
      }
      const slope = Math.abs(points[i + 1]), distance = Math.abs(x - points[i] - offset * points[i + 1]) / step;
      if (distance > 60 * glow) continue;
      core = Math.max(core, line + 0.5 - distance / Math.hypot(1, Math.min(steepest, slope)));
      halo += Math.exp(-distance / glow / Math.hypot(1, Math.min(1, slope)));
    }
    return Math.min(1, 0.16 * Math.min(1.6, halo * count ** -1.2) + 0.82 * Math.max(0, Math.min(1, core)) * count ** -0.16);
  }

  // Close views lie deep inside the veil, where it would be a flat fog.
  const veil = 0.05 + 0.15 * Math.max(0, Math.min(1, (Math.log2(step) + 14) / 4));

  // The density of the orbits that stay, or the faint veil of those still on their way.
  function densityTone(column, r, x, center) {
    let tone = 0;
    if (column.shares) {
      const density = Math.max(0, densityAt(column, r, x)) * exposed(r, x);
      tone = 1 - 1 / (1 + 0.45 * density ** 1.4);
      if (tone > 0.2) return tone;
    }
    column.arrivals ??= logisticArrivals(center);
    return Math.max(tone, veil * (1 - Math.exp(-0.5 * Math.max(0, densityAt(column.arrivals, r, x) - 1))));
  }

  // The same at a row in the middle of a column.
  function centerTone(column, r, row) {
    const { tones } = column;
    if (tones[row] < 0) fillCell(column, r, row - row % cellRows, cellRows);
    return tones[row];
  }

  function fillCell(column, r, first, rows) {
    const { tones, peaks } = column, middle = first + rows / 2, last = first + rows;
    const exact = (row) => {
      if (tones[row] < 0) tones[row] = densityTone(column, r, top - row * step, r);
      return tones[row];
    };
    const a = exact(first), b = exact(middle), c = exact(last);
    if (rows === 2) return;
    let smooth = Math.abs(a + c - 2 * b) < 0.02;
    for (let i = 0; i < peaks.length; i += 2) if (peaks[i] < last && peaks[i + 1] > first) smooth = false;
    if (!smooth) {
      fillCell(column, r, first, rows / 2);
      fillCell(column, r, middle, rows / 2);
      return;
    }
    for (let row = first + 1; row < last; row++) {
      const t = (row - middle) / (rows / 2);
      tones[row] = b + t * (c - a) / 2 + t * t * (a + c - 2 * b) / 2;
    }
  }

  function evaluate(columns, rows, start, end, light) {
    for (let index = start; index < end; index++) {
      const at = 3 * index, nearest = Math.round(columns[index]), row = rows[index];
      const offset = (columns[index] - nearest) * step, column = columnAt(nearest), x = top - row * step;
      let tone = 0;
      if (column && x > -step && x < 1 + step) {
        const center = Math.min(4, left + nearest * step);
        if (offset === 0 && Number.isInteger(row) && row >= 0 && row < height) tone = centerTone(column, center, row);
        else tone = densityTone(column, Math.min(4, center + offset), x, center);
        if (column.cycle) tone = Math.max(tone, cycleTone(column.cycle, x, offset));
      }
      const entry = 4 * Math.round(Math.max(0, Math.min(1, tone)) * (rampSize - 1));
      light[at] = decodeTable[bytes[entry]];
      light[at + 1] = decodeTable[bytes[entry + 1]];
      light[at + 2] = decodeTable[bytes[entry + 2]];
    }
  }

  return renderPixels(job, evaluate, isCurrent);
}

function axisTicks(start, end, count, min, max, draw) {
  if (end <= start) return;
  const target = (end - start) / count;
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].find((value) => value * unit >= target) * unit;
  const digits = Math.max(0, Math.ceil(-Math.log10(step)));
  const first = Math.ceil(Math.max(start, min) / step);
  const last = Math.floor(Math.min(end, max) / step);
  for (let i = first; i <= last; i++) draw(i * step, (i * step).toFixed(digits));
}

export function drawLogisticAxes(context, { left, top, step }, width, height, light) {
  const font = Math.max(10, Math.min(width, height) / 60);
  const margin = Math.round(font * 0.7);
  context.save();
  context.font = `${font}px system-ui, sans-serif`;
  context.fillStyle = `${light}b3`;
  context.strokeStyle = `${light}4d`;
  context.lineWidth = Math.max(1, font / 14);
  context.beginPath();
  context.textAlign = 'center';
  context.textBaseline = 'bottom';
  axisTicks(left + 4 * font * step, left + (width - 2 * font) * step, 5, 0, 4, (r, label) => {
    const x = (r - left) / step;
    context.moveTo(x, height - 2 * font);
    context.lineTo(x, height - 1.6 * font);
    context.fillText(label, x, height - margin / 2);
  });
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  axisTicks(top - (height - 2.4 * font) * step, top - 2.4 * font * step, 4, 0, 1, (value, label) => {
    const y = (top - value) / step;
    context.moveTo(0, y);
    context.lineTo(margin / 2, y);
    context.fillText(label, margin, y);
  });
  context.stroke();
  context.fillText('x ↑', margin, font);
  context.textBaseline = 'bottom';
  context.fillText('r →', margin, height - margin / 2);
  context.restore();
}
