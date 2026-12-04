import { timeSlicer } from './yield-task.js';

export function logisticOrbit(r, burnIn, samples, visit) {
  let x = 0.42;
  for (let i = 0; i < burnIn; i++) x = r * x * (1 - x);
  for (let i = 0; i < samples; i++) {
    x = r * x * (1 - x);
    visit(x);
  }
}

export async function renderLogisticBifurcation({ left, top, step }, width, height, preview, colors, isCurrent) {
  const background = colors.at(-1);
  const point = colors[Math.floor(colors.length * 0.30)];
  const densePoint = colors[Math.floor(colors.length * 0.49)];
  const pixels = new Uint32Array(width * height);
  pixels.fill(background);
  const burnIn = preview ? 384 : 2048;
  const samples = preview ? 80 : 448;
  const pause = timeSlicer(isCurrent, 4);

  for (let column = 0; column < width; column++) {
    const center = left + column * step;
    const plot = (x) => {
      const row = Math.round((top - x) / step);
      if (row < 0 || row >= height) return;
      const index = row * width + column;
      pixels[index] = pixels[index] === background ? point : densePoint;
    };
    // Sample throughout each pixel's interval so fine branches survive resampling.
    const parameters = preview ? [center] : [center - step / 4, center + step / 4];
    for (const r of parameters) {
      if (r >= 0 && r <= 4) logisticOrbit(r, burnIn, samples, plot);
    }
    if (column % 32 === 31 && !await pause()) return;
  }
  return isCurrent() ? pixels.buffer : undefined;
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

export function drawLogisticAxes(context, { left, top, step }, width, height) {
  const font = Math.max(3, height / 45);
  const margin = Math.round(font * 0.7);
  context.save();
  context.font = `${font}px system-ui, sans-serif`;
  context.fillStyle = '#e3e7f2';
  context.strokeStyle = '#e3e7f24d';
  context.lineWidth = Math.max(1, font / 12);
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
