export const takagiCenter = [0.5, 1 / 3];
const generations = [new Float64Array(2)];

export function takagiVertices(terms) {
  for (let n = generations.length; n <= terms; n++) {
    const previous = generations[n - 1];
    const height = 2 ** -n;
    const next = new Float64Array(2 ** n + 1);
    for (let i = 0; i < previous.length - 1; i++) {
      next[2 * i] = previous[i];
      // The next triangular wave is zero at the old vertices and peaks halfway between them.
      next[2 * i + 1] = (previous[i] + previous[i + 1]) / 2 + height;
    }
    generations.push(next);
  }
  return generations[terms];
}

export function takagiAt(x, terms) {
  const vertices = takagiVertices(terms);
  const index = x * (vertices.length - 1);
  const left = Math.floor(index);
  return vertices[left] + (index - left) * (vertices[Math.ceil(index)] - vertices[left]);
}

const xTicks = [[0, '0'], [0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1, '1']];
const yTicks = [[1 / 3, '⅓'], [2 / 3, '⅔']];

export function drawTakagi(context, terms, originX, originY, scale, palette) {
  const { width, height } = context.canvas;
  const right = originX + scale;
  const top = originY - scale * 2 / 3;
  if (!Number.isFinite(originX + originY) || right < 0 || originX > width || originY < 0 || top > height) return;
  const leftEdge = Math.max(0, originX), rightEdge = Math.min(width, right);
  const topEdge = Math.max(0, top), bottomEdge = Math.min(height, originY);

  context.save();
  context.strokeStyle = palette[2];
  context.lineWidth = 1;
  context.globalAlpha = 0.24;
  context.beginPath();
  for (const [x] of xTicks) {
    const screenX = originX + x * scale;
    if (screenX < 0 || screenX > width) continue;
    context.moveTo(screenX, topEdge);
    context.lineTo(screenX, bottomEdge);
  }
  for (const [y] of yTicks) {
    const screenY = originY - y * scale;
    if (screenY < 0 || screenY > height) continue;
    context.moveTo(leftEdge, screenY);
    context.lineTo(rightEdge, screenY);
  }
  context.stroke();
  context.globalAlpha = 0.68;
  context.beginPath();
  if (originX >= 0) {
    context.moveTo(originX, topEdge);
    context.lineTo(originX, bottomEdge);
  }
  if (originY <= height) {
    context.moveTo(leftEdge, originY);
    context.lineTo(rightEdge, originY);
  }
  context.stroke();

  if (width >= 260 && scale >= 150) {
    const fontSize = Math.max(12, Math.round(Math.min(width, height) * 0.025));
    context.font = `${fontSize}px ui-monospace, monospace`;
    context.fillStyle = palette[2];
    if (originY < height) {
      context.textAlign = 'center';
      context.textBaseline = 'top';
      for (const [x, label] of xTicks) {
        const screenX = originX + x * scale;
        if (screenX >= 0 && screenX <= width) context.fillText(label, screenX, originY + fontSize / 3);
      }
    }
    if (originX >= 0) {
      context.textAlign = 'right';
      context.textBaseline = 'middle';
      for (const [y, label] of yTicks) {
        const screenY = originY - y * scale;
        if (screenY >= 0 && screenY <= height) context.fillText(label, originX - fontSize / 2, screenY);
      }
    }
  }

  // The omitted waves together are less than one backing-store pixel high.
  const visibleTerms = Math.min(terms, Math.max(1, Math.ceil(Math.log2(scale))));
  const vertices = takagiVertices(visibleTerms);
  const step = scale / (vertices.length - 1);
  const first = Math.max(0, Math.floor(-originX / step));
  const last = Math.min(vertices.length - 1, Math.ceil((width - originX) / step));
  context.globalAlpha = 1;
  context.strokeStyle = palette[1];
  context.lineWidth = Math.max(1.2, Math.min(width, height) / 350);
  context.beginPath();
  context.moveTo(originX + first * step, originY - vertices[first] * scale);
  for (let i = first + 1; i <= last; i++) context.lineTo(originX + i * step, originY - vertices[i] * scale);
  context.stroke();
  context.restore();
}
